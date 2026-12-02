#!/usr/bin/env node
/**
 * collect-changes.mjs — code-review-skill 变更采集器
 *
 * 职责：把「用户想评审什么」翻译成一份结构化的变更清单（JSON），作为评审的输入参数。
 * 评审规则、维度、结论判定都不在这里，由 SKILL.md / skills/ 决定。
 *
 * 支持 5 种变更来源（--mode 可显式指定，默认自动判定）：
 *   commit   单个 commit            --commit <sha>
 *   commits  多个 commit（区间）     --commits <sha1,sha2,...>
 *   compare  两个分支/commit 比较    --base <ref> --head <ref>（默认三点 A...B）
 *   staged   暂存区                 --staged
 *   worktree 工作区 vs HEAD          （无参数时 fallback）
 *
 * 输出：<cwd>/.code-review/changes.json，并打印控制台摘要。
 *
 * 退出码：0 成功 / 2 参数或环境错误 / 3 无变更
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.resolve(SCRIPT_DIR, '..');

const EXIT_OK = 0;
const EXIT_ERROR = 2;
const EXIT_NO_CHANGES = 3;
/** 有变更，但没有任何可评审的业务代码（全被过滤 / 全被跳过）。不等于"无变更"。 */
const EXIT_NO_REVIEWABLE = 4;

// 扩展名 -> 语言。同时也是「可评审文件」白名单的来源：
// 不在这张表里的扩展名（.mp3/.zip/.png/.exe…）一律跳过，不需要逐个写排除规则。
const LANG_BY_EXT = {
  // JS/TS 生态
  '.ts': 'typescript', '.tsx': 'typescript', '.mts': 'typescript', '.cts': 'typescript',
  '.js': 'javascript', '.jsx': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
  '.vue': 'vue', '.svelte': 'svelte', '.astro': 'astro', '.mdx': 'markdown',
  // 样式与模板
  '.css': 'css', '.scss': 'scss', '.sass': 'scss', '.less': 'less', '.styl': 'stylus',
  '.html': 'html', '.htm': 'html', '.ejs': 'html', '.hbs': 'handlebars', '.pug': 'pug',
  // 配置 / 数据描述
  '.json': 'json', '.jsonc': 'json', '.json5': 'json', '.md': 'markdown', '.markdown': 'markdown',
  '.yaml': 'yaml', '.yml': 'yaml', '.toml': 'toml', '.xml': 'xml', '.ini': 'ini',
  '.conf': 'config', '.cfg': 'config', '.properties': 'properties', '.env': 'dotenv',
  '.graphql': 'graphql', '.gql': 'graphql', '.proto': 'protobuf', '.prisma': 'prisma',
  // 后端语言
  '.py': 'python', '.go': 'go', '.rs': 'rust', '.java': 'java', '.kt': 'kotlin', '.kts': 'kotlin',
  '.scala': 'scala', '.groovy': 'groovy', '.gradle': 'gradle', '.cs': 'csharp', '.fs': 'fsharp',
  '.vb': 'vbnet', '.php': 'php', '.rb': 'ruby', '.lua': 'lua', '.pl': 'perl',
  '.ex': 'elixir', '.exs': 'elixir', '.erl': 'erlang', '.clj': 'clojure', '.cljs': 'clojure',
  '.hs': 'haskell', '.ml': 'ocaml', '.jl': 'julia', '.dart': 'dart', '.swift': 'swift',
  '.zig': 'zig', '.nim': 'nim', '.sol': 'solidity',
  // 系统 / 原生
  '.c': 'c', '.h': 'c', '.cpp': 'cpp', '.cc': 'cpp', '.cxx': 'cpp', '.hpp': 'cpp', '.hxx': 'cpp',
  '.m': 'objective-c', '.mm': 'objective-c', '.s': 'assembly', '.asm': 'assembly',
  // 脚本 / 基础设施
  '.sh': 'shell', '.bash': 'shell', '.zsh': 'shell', '.fish': 'shell',
  '.bat': 'batch', '.cmd': 'batch', '.ps1': 'powershell', '.psm1': 'powershell',
  '.sql': 'sql', '.tf': 'terraform', '.tfvars': 'terraform', '.hcl': 'hcl', '.nix': 'nix',
};

// 无扩展名的常见代码/配置文件（path.extname 对它们返回空串）
const CODE_FILENAMES = [
  'Dockerfile', 'Containerfile', 'Makefile', 'makefile', 'GNUmakefile', 'Rakefile',
  'Gemfile', 'Vagrantfile', 'Procfile', 'Jenkinsfile', 'Brewfile',
  '.gitignore', '.gitattributes', '.gitmodules', '.npmrc', '.nvmrc', '.yarnrc',
  '.dockerignore', '.editorconfig', '.eslintrc', '.prettierrc', '.babelrc',
  '.eslintignore', '.prettierignore', '.env.example', 'LICENSE',
];

const DEFAULT_CODE_EXTENSIONS = Object.keys(LANG_BY_EXT);

// 硬编码兜底：配置文件缺失时也能跑
const FALLBACK_CONFIG = {
  exclude: [
    '**/node_modules/**', '**/dist/**', '**/build/**', '**/.next/**', '**/.nuxt/**',
    '**/coverage/**', '**/__test__/**', '**/__tests__/**', '**/test/**', '**/tests/**',
    '**/__mocks__/**', '**/__snapshots__/**',
    '*.spec.*', '*.test.*', '*.e2e-spec.*', '*.min.js', '*.min.css', '*.map',
    'package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'go.sum',
    '.git/**', '.code-review/**',
  ],
  include_extensions: DEFAULT_CODE_EXTENSIONS,
  include_filenames: CODE_FILENAMES,
  max_files: 50,
  max_file_size_kb: 256,
  max_diff_lines_per_file: 800,
  max_total_diff_lines: 4000,
  diff_context: 5,
};

// ─── CLI 解析 ────────────────────────────────────────────────────────

function parseArgs(argv) {
  const opts = {
    mode: null,
    commit: null,
    commits: null,
    base: null,
    head: null,
    range: null,
    staged: false,
    twoDot: false,
    firstParent: false,
    cwd: process.cwd(),
    exclude: [],
    include: [],
    maxFiles: null,
    maxFileSizeKb: null,
    maxDiffLinesPerFile: null,
    maxTotalDiffLines: null,
    context: null,
    out: null,
    format: 'json',
    listFiles: false,
    printDiff: false,
    statOnly: false,
    quiet: false,
    allFiles: false,
    reviewPacket: false,
    noReviewPacket: false,
    packetStack: null,
    packetBudgetTokens: null,
    help: false,
  };

  const valueFlags = {
    '--commit': 'commit',
    '--commits': 'commits',
    '--base': 'base',
    '--head': 'head',
    '--range': 'range',
    '--cwd': 'cwd',
    '--max-files': 'maxFiles',
    '--max-file-size-kb': 'maxFileSizeKb',
    '--max-diff-lines': 'maxDiffLinesPerFile',
    '--max-total-diff-lines': 'maxTotalDiffLines',
    '--context': 'context',
    '-U': 'context',
    '--out': 'out',
    '--format': 'format',
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const name = eq > -1 ? arg.slice(0, eq) : arg;
    const inlineValue = eq > -1 ? arg.slice(eq + 1) : null;

    if (name === '--help' || name === '-h') { opts.help = true; continue; }
    if (name === '--staged' || name === '--cached') { opts.staged = true; continue; }
    if (name === '--two-dot') { opts.twoDot = true; continue; }
    if (name === '--three-dot') { opts.twoDot = false; continue; }
    if (name === '--first-parent') { opts.firstParent = true; continue; }
    if (name === '--list-files') { opts.listFiles = true; continue; }
    if (name === '--print-diff') { opts.printDiff = true; continue; }
    if (name === '--review-packet') { opts.reviewPacket = true; continue; }
    if (name === '--no-review-packet') { opts.noReviewPacket = true; continue; }
    if (name === '--stat-only' || name === '--stat') { opts.statOnly = true; continue; }
    if (name === '--all-files') { opts.allFiles = true; continue; }
    if (name === '--quiet' || name === '-q') { opts.quiet = true; continue; }
    if (name === '--stack') {
      const v = inlineValue !== null ? inlineValue : argv[++i];
      if (v) opts.packetStack = v;
      continue;
    }
    if (name === '--packet-budget-tokens') {
      const v = inlineValue !== null ? inlineValue : argv[++i];
      if (v) opts.packetBudgetTokens = Number(v);
      continue;
    }
    if (name === '--exclude') {
      const v = inlineValue !== null ? inlineValue : argv[++i];
      if (v) opts.exclude.push(v);
      continue;
    }
    if (name === '--include') {
      const v = inlineValue !== null ? inlineValue : argv[++i];
      if (v) opts.include.push(v);
      continue;
    }
    if (name === '--mode') {
      const v = inlineValue !== null ? inlineValue : argv[++i];
      if (v) opts.mode = v;
      continue;
    }
    if (valueFlags[name]) {
      const key = valueFlags[name];
      const v = inlineValue !== null ? inlineValue : argv[++i];
      if (v === undefined) fail(`参数 ${name} 缺少取值`);
      opts[key] = v;
      continue;
    }
    if (arg.startsWith('-')) fail(`未知参数: ${arg}（--help 查看用法）`);
    // 位置参数：当作 range / base
    if (!opts.range && !opts.base) opts.range = arg;
    else fail(`多余的位置参数: ${arg}`);
  }

  for (const key of ['maxFiles', 'maxFileSizeKb', 'maxDiffLinesPerFile', 'maxTotalDiffLines', 'context']) {
    if (opts[key] !== null) {
      const n = Number(opts[key]);
      if (!Number.isFinite(n) || n < 0) fail(`--${key} 需为非负数字`);
      opts[key] = n;
    }
  }
  if (!['json', 'md', 'console'].includes(opts.format)) fail('--format 仅支持 json | md | console');
  return opts;
}

const HELP = `collect-changes.mjs — code-review-skill 变更采集器

用法:
  node collect-changes.mjs --commit <sha>                # 单个 commit
  node collect-changes.mjs --commits <a,b>               # 多个 commit
  node collect-changes.mjs --base main --head feat/x      # 分支/commit 比较（默认三点 merge-base）
  node collect-changes.mjs main...feat/x                 # 位置参数等价写法
  node collect-changes.mjs --staged                      # 暂存区
  node collect-changes.mjs                               # 工作区 vs HEAD

选项:
  --mode <commit|commits|compare|staged|worktree>  显式指定模式（默认自动判定）
  --range <A...B|A..B|A^!>                         直接传 git range
  --two-dot                    比较模式改用两点 A..B（默认三点 A...B，更适合合并评审）
  --first-parent               只看主干侧提交（--commit / --commits 时跟随第一父提交）
  --exclude <glob>             追加排除规则（可重复）
  --include <glob>             路径白名单过滤，仅保留命中项（可重复）
  --all-files                  关闭「仅代码文件」过滤，连 .mp3/.zip 等非代码文件一起采集
  --max-files <n>              最多采集文件数（超出部分记入 overflow）
  --max-file-size-kb <n>       单文件大小上限
  --max-diff-lines <n>         单文件 diff 行数上限（超出截断并标记）
  --max-total-diff-lines <n>   全部文件 diff 行数总预算
  --context <n> / -U<n>        diff 上下文行数（默认 5）
  --format <json|md|console>   控制台输出格式（默认 json；文件始终落盘 JSON）
  --out <path>                 JSON 落盘路径（默认 <cwd>/.code-review/changes.json）
  --list-files                 仅输出变更文件路径，每行一个
  --print-diff                 输出 unified diff（带 @@ 行号），供评审直接消费
  --review-packet              ⭐ 输出快速评审包：只含新增行（带真实行号）+ 机械预筛命中，
                                并零读取判定技术栈。落盘 .code-review/review-packet.md
                                （默认配置已开启，此项用于显式确认）
  --no-review-packet           关闭评审包（只产 changes.json）
  --stack <react|vue|frontend|backend|fullstack|unknown>
                               配合 --review-packet 覆盖自动技术栈判定
  --packet-budget-tokens <n>   评审包 token 预算（默认 24000，超出时按文件价值截断）
  --stat-only                  仅输出 JSON 统计摘要
  --cwd <dir>                  目标仓库目录（默认当前目录）
  -q, --quiet                  不打印控制台摘要
  -h, --help                   显示帮助

退出码:
  0 成功
  2 参数或环境错误
  3 无变更（真的没有任何文件差异）
  4 有变更，但无可评审业务代码（全被过滤或全被跳过）——注意与 3 区分：
    只改依赖清单/锁文件的 PR 会返回 0 并让评审继续走 CR-29，不要当成无变更。
`;

function fail(msg) {
  process.stderr.write(`[collect-changes] ${msg}\n`);
  process.exit(EXIT_ERROR);
}

// ─── git 封装 ────────────────────────────────────────────────────────

let GIT_CWD = process.cwd();

function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: GIT_CWD,
      encoding: 'utf8',
      maxBuffer: 128 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (allowFail) return null;
    const stderr = (err.stderr || '').toString().trim();
    throw new Error(`git ${args.join(' ')} 失败: ${stderr || err.message}`);
  }
}

// -z 输出按 NUL 切分；结尾的 NUL 会产生一个空串，需要丢弃
function splitNul(out) {
  const parts = out.split('\0');
  if (parts.length && parts[parts.length - 1] === '') parts.pop();
  return parts;
}

function resolveRepo() {
  const root = git(['rev-parse', '--show-toplevel'], { allowFail: true });
  if (!root || !root.trim()) return null;
  const headSha = (git(['rev-parse', '--verify', 'HEAD'], { allowFail: true }) || '').trim() || null;
  const branch = (git(['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true }) || '').trim() || null;
  return { root: root.trim(), head_sha: headSha, branch: branch === 'HEAD' ? null : branch };
}

/** 解析 ref：先试原值，再试 origin/<ref>；返回 { input, ref, sha, resolved_from } */
function resolveRef(input) {
  const direct = git(['rev-parse', '--verify', `${input}^{commit}`], { allowFail: true });
  if (direct && direct.trim()) {
    return { input, ref: input, sha: direct.trim(), resolved_from: 'local' };
  }
  const remote = git(['rev-parse', '--verify', `origin/${input}^{commit}`], { allowFail: true });
  if (remote && remote.trim()) {
    return { input, ref: `origin/${input}`, sha: remote.trim(), resolved_from: 'origin' };
  }
  fail(`无法解析 ref: ${input}（本地与 origin/ 均不存在）`);
}

// ─── glob 匹配 ──────────────────────────────────────────────────────

function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else { re += '.*'; }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else if ('\\^$.|+()[]{}'.includes(c)) {
      re += `\\${c}`;
    } else {
      re += c;
    }
  }
  return new RegExp(`^${re}$`);
}

function makeMatcher(globs) {
  const entries = globs.filter(Boolean).map((g) => ({
    raw: g,
    re: globToRegExp(g.replace(/^\.\//, '')),
    basenameOnly: !g.includes('/'),
  }));
  return (filePath) => {
    const base = filePath.split('/').pop();
    for (const e of entries) {
      if (e.re.test(filePath)) return e.raw;
      if (e.basenameOnly && e.re.test(base)) return e.raw;
    }
    return null;
  };
}

/**
 * 非业务代码过滤器：只评审业务代码变更。
 *
 * 依赖清单、锁文件、生成产物、配置文件等不承载业务逻辑，对代码评审没有价值，
 * 在采集阶段就排除（不进 diff、不进上下文），而不是让模型读进来再自行忽略。
 *
 * 返回 null 表示放行（业务代码），否则返回跳过原因。
 */
const NON_BUSINESS_PATTERNS = [
  // 依赖清单 / 锁文件：只关心「有没有变」，不关心内容；且 CR-29 靠 excluded[] 判断
  { re: /^(.*\/)?(package\.json|package-lock\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|npm-shrinkwrap\.json|\.npmrc|\.yarnrc|\.nvmrc|lerna\.json|\.pnpmfile\.cjs)$/, reason: '依赖清单/锁文件' },
  { re: /^(.*\/)?(go\.sum|go\.mod|Cargo\.lock|Cargo\.toml|poetry\.lock|Pipfile\.lock|Gemfile\.lock|composer\.lock|packages\.lock\.json)$/, reason: '依赖清单/锁文件' },
  // 生成产物 / 第三方代码：非人工编写，评审无意义
  { re: /(^|\/)(node_modules|bower_components|jspm_packages)\//, reason: '第三方依赖' },
  { re: /(^|\/)(dist|build|out|output|coverage|\.next|\.nuxt|\.svelte-kit|\.turbo|\.cache|\.parcel-cache|storybook-static)\//, reason: '构建产物' },
  { re: /\.(min\.js|min\.css|map|d\.ts|bundle\.js|chunk\.js)$/, reason: '生成产物' },
  // 二进制 / 媒体资源
  { re: /\.(png|jpe?g|gif|webp|svg|ico|bmp|avif|mp[34]|wav|ogg|webm|pdf|zip|tar|gz|rar|7z|woff2?|eot|ttf|otf)$/i, reason: '媒体/二进制资源' },
  // 工程配置：除非变更本身涉及安全（如 CI 注入、环境变量），否则不评审
  { re: /^(.*\/)?(tsconfig.*\.json|jsconfig\.json|\.eslintrc.*|\.prettierrc.*|\.editorconfig|\.gitignore|\.gitattributes|\.dockerignore|\.babelrc.*|babel\.config\..*|jest\.config\..*|vitest\.config\..*|tailwind\.config\..*|postcss\.config\..*)$/, reason: '工程配置' },
  // 编辑器 / 系统杂项
  { re: /(^|\/)\.(vscode|idea|DS_Store)\b/, reason: '编辑器/系统文件' },
  { re: /\.DS_Store$/, reason: '编辑器/系统文件' },
];

function makeBusinessFilter() {
  return (filePath) => {
    for (const { re, reason } of NON_BUSINESS_PATTERNS) {
      if (re.test(filePath)) return reason;
    }
    return null;
  };
}

// 业务代码目录：命中越靠前分数越高
const BUSINESS_DIR_PATTERNS = [
  { re: /(^|\/)(src|app|apps|lib|packages|server|services|api|pages|views|components|hooks|store|stores|router|routes|domain|usecases|core)\//, score: 100 },
  { re: /(^|\/)(mock|mocks|fixtures|examples|demo|docs|scripts|config|configs|\.github|\.vscode)\//, score: -60 },
  { re: /(^|\/)(test|tests|__tests__|__mocks__|e2e)\//, score: -80 },
];

/**
 * 给文件打分，用于 max_files 截断时保留「更值得评审」的文件。
 * 分数构成：目录性质（主）+ 新增行数（次）+ 代码语言（微调）。
 * 目的不是精确排序，而是确保 src/ 里的业务代码不会因为字母序被配置/文档挤掉。
 */
function businessScore(filePath, numstat) {
  if (!filePath) return 0;
  const normalized = filePath.replace(/\\/g, '/');
  let score = 0;

  for (const { re, score: s } of BUSINESS_DIR_PATTERNS) {
    if (re.test(normalized)) { score += s; break; }
  }

  // 根目录文件（无子目录）通常是 README / package.json 一类，降权
  if (!normalized.includes('/')) score -= 30;

  const ns = numstat.get(filePath) || {};
  const additions = typeof ns.additions === 'number' ? ns.additions : 0;
  const deletions = typeof ns.deletions === 'number' ? ns.deletions : 0;
  // 新增行权重高于删除行：新增代码更可能引入新缺陷
  score += Math.min(additions, 500) * 0.4 + Math.min(deletions, 500) * 0.1;

  // 文档 / 数据描述类降权（评审价值低于可执行代码）
  if (/\.(md|markdown|json|jsonc|json5|yaml|yml|toml|xml|ini|conf|cfg|properties|env|txt)$/i.test(normalized)) {
    score -= 40;
  }
  return score;
}

/**
 * 可评审文件白名单：只放行代码和配置文件。
 * 返回 null 表示放行，否则返回跳过原因（供 excluded[].reason 展示）。
 */
function makeCodeFilter(config) {
  const exts = Array.isArray(config.include_extensions) && config.include_extensions.length
    ? new Set(config.include_extensions.map((e) => String(e).toLowerCase()))
    : null; // 显式关闭白名单（允许所有扩展名）
  const names = new Set(
    (Array.isArray(config.include_filenames) ? config.include_filenames : []).map((n) => String(n).toLowerCase()),
  );
  return (filePath) => {
    if (!exts) return null; // 白名单关闭（--all-files 或 include_extensions 为空）
    const base = filePath.split('/').pop();
    const lowerBase = base.toLowerCase();
    if (names.has(lowerBase)) return null;
    // 逐级判定：整名 -> 首段名 -> 末尾扩展名 -> dotfile 首段
    // 兼容 Dockerfile.dev / Makefile.am / .env.local / .eslintrc.js 这类多段命名
    const parts = lowerBase.split('.').filter(Boolean);
    if (parts.length > 1 && names.has(parts[0])) return null;
    const lastExt = `.${parts[parts.length - 1]}`;
    if (exts.has(lastExt)) return null;
    // dotfile 的 path.extname 返回空串，首段才是语义上的「扩展名」(.env / .nvmrc)
    if (lowerBase.startsWith('.') && exts.has(`.${parts[0]}`)) return null;
    return parts.length > 1 ? `非代码文件 (${lastExt})` : '非代码文件 (无扩展名)';
  };
}

// ─── 配置合并 ────────────────────────────────────────────────────────

function loadConfig(repoRoot, opts) {
  const config = { ...FALLBACK_CONFIG, exclude: [...FALLBACK_CONFIG.exclude] };
  const skillConfigPath = path.join(SKILL_DIR, 'config', 'code-review-default.json');
  const layers = [skillConfigPath];
  if (repoRoot) layers.push(path.join(repoRoot, 'code-review.json'), path.join(GIT_CWD, 'code-review.json'));

  for (const p of layers) {
    if (!fs.existsSync(p)) continue;
    try {
      const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (Array.isArray(raw.exclude)) {
        // 项目级配置替换默认排除项，避免默认规则误伤业务目录
        config.exclude = p === skillConfigPath ? [...new Set([...config.exclude, ...raw.exclude])] : [...raw.exclude];
      }
      for (const k of Object.keys(raw)) {
        if (k !== 'exclude') config[k] = raw[k];
      }
    } catch (err) {
      process.stderr.write(`[collect-changes] 忽略无法解析的配置 ${p}: ${err.message}\n`);
    }
  }
  // CLI 覆盖
  const overrides = {
    max_files: opts.maxFiles,
    max_file_size_kb: opts.maxFileSizeKb,
    max_diff_lines_per_file: opts.maxDiffLinesPerFile,
    max_total_diff_lines: opts.maxTotalDiffLines,
    diff_context: opts.context,
  };
  for (const [k, v] of Object.entries(overrides)) if (v !== null && v !== undefined) config[k] = v;
  // --all-files：清空扩展名白名单，但仍保留 include_filenames / exclude 规则
  if (opts.allFiles) config.include_extensions = [];
  return config;
}

// ─── 变更清单采集 ────────────────────────────────────────────────────

/** 从 numstat -z 建立 { path -> {additions,deletions,binary} } */
function parseNumstat(out) {
  const map = new Map();
  const tokens = splitNul(out);
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token) continue;
    const parts = token.split('\t');
    if (parts.length < 3) continue;
    const additions = parts[0] === '-' ? null : Number(parts[0]);
    const deletions = parts[1] === '-' ? null : Number(parts[1]);
    let filePath = parts.slice(2).join('\t');
    if (filePath === '') {
      // 重命名/复制：后两个 NUL 字段分别是旧路径与新路径
      const oldPath = tokens[++i];
      const newPath = tokens[++i];
      filePath = newPath;
      map.set(filePath, { additions, deletions, binary: additions === null, old_path: oldPath });
    } else {
      map.set(filePath, { additions, deletions, binary: additions === null });
    }
  }
  return map;
}

/** 从 name-status -z 建立 [{status, path, old_path}] */
function parseNameStatus(out) {
  const tokens = splitNul(out);
  const list = [];
  for (let i = 0; i < tokens.length; i++) {
    const code = tokens[i];
    if (!code) continue;
    const letter = code[0];
    if (letter === 'R' || letter === 'C') {
      const oldPath = tokens[++i];
      const newPath = tokens[++i];
      list.push({
        status: letter === 'R' ? 'renamed' : 'copied',
        path: newPath,
        old_path: oldPath,
        score: code.slice(1),
      });
    } else {
      const p = tokens[++i];
      const statusMap = {
        A: 'added', M: 'modified', D: 'deleted', T: 'type-changed',
        U: 'unmerged', X: 'unknown', B: 'broken',
      };
      list.push({ status: statusMap[letter] || 'modified', path: p, old_path: null });
    }
  }
  return list;
}

/** 解析单文件 unified diff 为 hunks */
function parseFileDiff(diffText) {
  const hunks = [];
  let current = null;
  let additions = 0;
  let deletions = 0;
  let binary = false;

  const rawLines = diffText.split('\n');
  if (rawLines.length && rawLines[rawLines.length - 1] === '') rawLines.pop();

  for (const line of rawLines) {
    if (line.startsWith('@@')) {
      const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
      current = {
        header: line.trim(),
        old_start: m ? Number(m[1]) : 0,
        old_lines: m && m[2] !== undefined ? Number(m[2]) : 1,
        new_start: m ? Number(m[3]) : 0,
        new_lines: m && m[4] !== undefined ? Number(m[4]) : 1,
        lines: [],
      };
      hunks.push(current);
      continue;
    }
    if (line.startsWith('Binary files') || line.startsWith('GIT binary patch')) { binary = true; continue; }
    if (!current) continue; // ---/+++/index/diff 头，跳过
    if (line.startsWith('+')) additions++;
    else if (line.startsWith('-')) deletions++;
    current.lines.push(line);
  }
  return { hunks, additions, deletions, binary };
}

function detectLanguage(filePath) {
  return LANG_BY_EXT[path.extname(filePath).toLowerCase()] || 'other';
}

/**
 * 判断文件在「评审侧」的大小（KB）。
 * - staged：读索引（:path）
 * - worktree：读磁盘
 * - commit/commits/compare：读 head 提交
 * 删除的文件返回 0。
 */
function fileSizeKb(mode, ref, filePath) {
  if (mode === 'worktree') {
    try {
      const stat = fs.statSync(path.resolve(GIT_CWD, filePath));
      return Math.round((stat.size / 1024) * 10) / 10;
    } catch {
      return 0;
    }
  }
  const spec = mode === 'staged' ? `:${filePath}` : `${ref}:${filePath}`;
  const out = git(['cat-file', '-s', spec], { allowFail: true });
  if (!out || !out.trim()) return 0;
  const bytes = Number(out.trim());
  return Number.isFinite(bytes) ? Math.round((bytes / 1024) * 10) / 10 : 0;
}

// ─── 主流程 ──────────────────────────────────────────────────────────

/** 空树对象 ID：根提交没有父提交时用它做 diff 基准（跨 git 版本可靠） */
function emptyTree() {
  const out = git(['hash-object', '-t', 'tree', '/dev/null'], { allowFail: true });
  return out && out.trim() ? out.trim() : '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
}

/**
 * 把显式给出的多个 commit 按祖先关系排序（旧 -> 新）。
 * 不用 rev-list 全量遍历（会牵扯整条历史），改用 --is-ancestor 两两比较；N 较大时退化为按提交时间排序。
 */
function sortCommitsTopologically(commits) {
  if (commits.length <= 1) return commits;

  if (commits.length > 100) {
    const withTime = commits.map((c, idx) => {
      const ct = git(['show', '-s', '--format=%ct', c.sha], { allowFail: true });
      return { c, idx, ct: Number((ct || '0').trim()) || 0 };
    });
    return withTime.sort((a, b) => a.ct - b.ct || a.idx - b.idx).map((x) => x.c);
  }

  const ancestorCache = new Map();
  const isAncestor = (a, b) => {
    const key = `${a}\x00${b}`;
    if (ancestorCache.has(key)) return ancestorCache.get(key);
    const out = git(['merge-base', '--is-ancestor', a, b], { allowFail: true });
    // --is-ancestor 命中时退出码 0 但无输出；allowFail 返回 null 表示非零退出
    const result = out !== null;
    ancestorCache.set(key, result);
    return result;
  };

  return [...commits].sort((x, y) => {
    if (isAncestor(x.sha, y.sha)) return -1;
    if (isAncestor(y.sha, x.sha)) return 1;
    return 0; // 无祖先关系（不同分支）：保持输入顺序
  });
}

function detectMode(opts) {
  if (opts.mode) return opts.mode;
  if (opts.staged) return 'staged';
  if (opts.commit) return 'commit';
  if (opts.commits) return 'commits';
  if (opts.base || opts.head || opts.range) return 'compare';
  return 'worktree';
}

/** 归一化成 { diffArgs, logArgs, rangeLabel, compare } */
function buildScope(opts, mode) {
  // 新建仓库尚无提交时 HEAD 不存在，用空树代表「无基准」
  const headInfo = () => {
    const sha = git(['rev-parse', '--verify', 'HEAD'], { allowFail: true });
    return sha && sha.trim() ? { ref: 'HEAD', sha: sha.trim() } : { ref: 'EMPTY', sha: emptyTree() };
  };

  if (mode === 'staged') {
    return {
      mode,
      diffBase: ['--cached'],
      logRange: null,
      rangeLabel: 'staged',
      compare: { base: headInfo(), head: { ref: 'INDEX (staged)' }, merge_base: null },
    };
  }

  if (mode === 'worktree') {
    const info = headInfo();
    // 尚无提交时 HEAD 不存在，`git diff HEAD` 会失败，改与空树比较
    return {
      mode,
      diffBase: [info.ref === 'EMPTY' ? info.sha : 'HEAD'],
      logRange: null,
      rangeLabel: info.ref === 'EMPTY' ? 'workspace vs empty' : 'workspace vs HEAD',
      compare: { base: info, head: { ref: 'WORKTREE' }, merge_base: null },
    };
  }

  if (mode === 'commit') {
    const target = resolveRef(opts.commit);
    // 根 commit 没有父提交，用空树做基准（`<sha>^!` 在 git 2.38 下对根提交返回空 diff，不可靠）
    const hasParent = git(['rev-parse', '--verify', '--quiet', `${target.sha}^`], { allowFail: true });
    const diffBase = hasParent && hasParent.trim()
      ? [`${target.sha}^${opts.firstParent ? '1' : ''}..${target.sha}`]
      : [`${emptyTree()}..${target.sha}`];
    return {
      mode,
      diffBase,
      logRange: diffBase[0],
      rangeLabel: `commit ${target.sha.slice(0, 8)}`,
      compare: {
        base: hasParent && hasParent.trim() ? { ref: `${target.sha.slice(0, 8)}^`, sha: hasParent.trim() } : null,
        head: { ref: target.ref, sha: target.sha },
        merge_base: null,
      },
    };
  }

  if (mode === 'commits') {
    const shas = opts.commits.split(',').map((s) => s.trim()).filter(Boolean).map(resolveRef);
    if (!shas.length) fail('--commits 未提供有效 commit');
    const ordered = sortCommitsTopologically(shas);
    const first = ordered[0];
    const last = ordered[ordered.length - 1];
    const hasParent = git(['rev-parse', '--verify', '--quiet', `${first.sha}^`], { allowFail: true });
    const range = hasParent && hasParent.trim() ? `${first.sha}^..${last.sha}` : `${emptyTree()}..${last.sha}`;
    return {
      mode,
      diffBase: [range],
      logRange: range,
      rangeLabel: `commits ${ordered.length} 个`,
      compare: {
        base: hasParent && hasParent.trim() ? { ref: `${first.sha.slice(0, 8)}^`, sha: hasParent.trim() } : null,
        head: { ref: `${last.sha.slice(0, 8)}`, sha: last.sha },
        merge_base: null,
      },
    };
  }

  // compare
  let raw = opts.range;
  if (!raw && (opts.base || opts.head)) {
    const sep = opts.twoDot ? '..' : '...';
    raw = `${opts.base || 'HEAD'}${sep}${opts.head || 'HEAD'}`;
  }
  if (!raw) fail('比较模式需要 --base/--head 或 --range');

  let sep = '...';
  if (raw.includes('...')) sep = '...';
  else if (raw.includes('..')) sep = '..';

  let [left, right] = raw.split(sep);
  if (!left) left = 'HEAD';
  if (!right) right = 'HEAD';

  if (opts.twoDot && sep === '...') {
    raw = `${left}..${right}`;
    sep = '..';
  }

  const base = resolveRef(left);
  const head = resolveRef(right);
  const mergeBase = git(['merge-base', base.sha, head.sha], { allowFail: true });
  const mergeBaseSha = mergeBase && mergeBase.trim() ? mergeBase.trim() : null;

  return {
    mode,
    diffBase: [sep === '...' ? `${base.sha}...${head.sha}` : `${base.sha}..${head.sha}`],
    logRange: sep === '...' ? `${base.sha}...${head.sha}` : `${base.sha}..${head.sha}`,
    rangeLabel: `${base.ref}${sep}${head.ref}`,
    compare: {
      base: { ...base, directional: sep === '..' },
      head,
      merge_base: mergeBaseSha,
      separator: sep,
      merged_view: sep === '...' || (mergeBaseSha !== null && mergeBaseSha === base.sha),
    },
  };
}

function collectCommits(logRange, depth) {
  if (!logRange) return [];
  const out = git([
    'log', '--format=%H\x1f%h\x1f%an\x1f%aI\x1f%s', '-n', String(depth), logRange,
  ], { allowFail: true });
  if (!out) return [];
  return out.trim().split('\n').filter(Boolean).map((line) => {
    const [sha, short, author, date, subject] = line.split('\x1f');
    return { sha, short, author, date, subject };
  });
}

// ─── review-packet：机械预筛 ──────────────────────────────────────────

/**
 * 机械可判的 🔴 触发模式。
 *
 * 为什么要有这张表：43 条红线里有一部分是「一眼 grep 就能确认」的（空 catch、==、
 * console.log、dangerouslySetInnerHTML、localStorage.clear...）。让模型逐条比对全部
 * 红线是浪费——先用正则把可能的命中点标出来，模型只需复核被标出的行 + 人工判那
 * 些「必须理解上下文」的条目（竞态、鉴权、事务边界）。
 *
 * 表结构：{ id, name, re, langs?, hint, suppressIf? }
 *   re          对「新增行」逐行匹配（不含注释的粗筛，宁多勿漏）
 *   hint        命中后给模型的一句话复核指引
 *   suppressIf  同一行命中该模式则表示「已有保护」，丢弃本次命中（降低误报）
 *
 * 每条红线都有对应处理：本表覆盖「可机械判」的，其余归入 need_context 清单，
 * 保证 60 条红线 ∈ (机械预筛 ∪ 需上下文) 无遗漏。
 */
const MECHANICAL_CRULES = [
  // 错误处理
  { id: 'CR-12', name: '吞异常', re: /catch\s*(?:\([^)]*\))?\s*\{\s*\}\s*(?:$|;|,|\)|\/\/|\/\*)/, hint: '空 catch 块：异常被静默吞掉，需降级/上报/重抛' },
  { id: 'CR-12', name: '吞异常(仅日志)', re: /catch\s*(?:\([^)]*\))?\s*\{[^}]*console\.(log|debug)\s*\(/, hint: 'catch 里只有 console.log/debug，等同吞掉' },
  { id: 'CR-18', name: '过宽 catch', re: /\bcatch\s*\(\s*(?:e|err|error|ex|exception|Exception|Throwable|_)\s*\)\s*\{/, hint: 'catch-all 变量名 e/err：确认是否需按错误类型分支（有上报+重抛可放行）' },
  { id: 'CR-19', name: '异常链丢失', re: /throw\s+new\s+(Error|Exception|TypeError)\s*\([^)]*\)\s*(?!\s*[,;]?\s*(?:cause\s*:|from\s+))/ , hint: '重新抛 Error 但未带 cause：原始堆栈丢失' },
  // TS/JS 陷阱
  { id: 'CR-22', name: '宽松相等', re: /(?:^|[=(,!:&\s])(?:[A-Za-z_$][\w$.\[\]'"]*)\s(?:==|!=)\s(?![=])/, hint: '== / != 宽松相等：改 === / !==（注意 !x== 这类极端写法）' },
  { id: 'CR-24', name: '迭代中 mutation', re: /\.(forEach|map|filter|reduce|some|every)\s*\([\s\S]*\.(splice|push|pop|shift|unshift|sort|reverse)\s*\(/ , hint: '迭代回调内对同数组增删：会跳过/重复元素' },
  { id: 'CR-7', name: 'JSON.parse 无保护', re: /(?:^|[^s\w.])JSON\.parse\s*\(/, suppressIf: /\btry\s*\{|\bcatch\b|\btryLOG\b/, hint: 'JSON.parse 是否包 try-catch？同一行已有 try 的可放行（跨行的需人工看）' },
  { id: 'CR-1', name: '深链取值', re: /(?<![?\w$.])[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*){3,}/, hint: '四层以上链式取值：确认中间层不会 undefined（含 ?. 的可选链放行）' },
  { id: 'CR-2', name: '循环边界', re: /for\s*\(\s*(?:let|var|const)?\s*[A-Za-z_$][\w$]*\s*=\s*0\s*;\s*[A-Za-z_$][\w$]*\s*<=\s*[A-Za-z_$][\w$]*\.length/, hint: '<= .length 越界：应为 <' },
  // 注入与危险 API
  { id: 'CR-4', name: 'eval', re: /(?:^|\s)(eval|new\s+Function|setTimeout\s*\(\s*'|setInterval\s*\(\s*')\s*/, hint: 'eval / new Function 处理不可信输入 = 代码注入' },
  { id: 'CR-4', name: '动态 SQL', re: /(?:execute|query|raw|prepare|exec)\s*\(\s*(?:`|'"?\s*\+|[A-Za-z_$][\w$]*\s*\+)/i, hint: 'SQL 拼接：须参数化（占位符 + 绑定变量）' },
  { id: 'CR-4', name: 'shell 拼接', re: /(?:exec|execSync|spawn|spawnSync|execFile)\s*\(\s*(?:`|'"?\s*\+|[A-Za-z_$][\w$]*\s*\+)/, hint: 'shell 命令拼接用户输入 = 命令注入' },
  { id: 'RCR-17', name: 'dangerouslySetInnerHTML', re: /dangerouslySetInnerHTML/, hint: 'dangerouslySetInnerHTML：内容须转义/DOMPurify' },
  { id: 'FCR-11', name: 'innerHTML / document.write', re: /(?:\.innerHTML\s*=|document\.write\s*\(|\.outerHTML\s*=)/, hint: 'innerHTML 赋值：不可信内容须 sanitize' },
  { id: 'VCR-4', name: 'v-html', re: /v-html\s*=/, hint: 'v-html：来源须可信或转义' },
  { id: 'FCR-10', name: 'URL 直渲染', re: /(?:href|src)\s*=\s*[{(]?\s*(?:[A-Za-z_$][\w$.]*|params\.\w+|.*\.get\(')/, hint: 'href/src 接变量：须协议白名单（防 javascript:/data:）' },
  { id: 'FCR-8', name: 'open redirect', re: /(?:location\.href|window\.location|location\.assign|location\.replace)\s*=\s*[A-Za-z_$][\w$.()'"[\]-]*/, hint: '跳转目标接变量：须同源/白名单校验' },
  // 敏感数据
  { id: 'CR-6', name: '疑似硬编码密钥', re: /(?:api[_-]?key|apikey|secret|password|passwd|token|access[_-]?key|private[_-]?key)\s*[:=]\s*['"][A-Za-z0-9_\-+/=.]{12,}['"]/i, hint: '疑似硬编码凭证：须走环境变量/配置中心' },
  { id: 'FCR-5', name: '环境变量无前缀', re: /process\.env\.(\w+)/, hint: 'process.env 变量须框架前缀（VITE_/NEXT_PUBLIC_），否则不会注入前端' },
  { id: 'FCR-7', name: '敏感信息入 localStorage', re: /(?:localStorage|sessionStorage)\.setItem\s*\(\s*['"`](?![^'"`]*(?:theme|lang|locale|i18n|sidebar|collapsed|fontSize|debug))/i, hint: 'localStorage 存东西：确认不是 token/密钥/PII' },
  { id: 'CR-6', name: '日志含敏感字段', re: /(?:console\.|logger\.|log\.)(?:log|info|debug|error|warn)[^\n]*(?:password|passwd|token|secret|idCard|id_card|phone|mobile|email)/i, hint: '日志打印敏感字段：须脱敏' },
  // 存储清理
  { id: 'CR-28', name: '全量清空本地存储', re: /(?:localStorage|sessionStorage)\.clear\s*\(|indexedDB\.deleteDatabase/, hint: 'localStorage.clear() 全量清空：确认不会误删主题/草稿等应保留数据' },
  // 前端卫生
  { id: 'FCR-4', name: '调试残留', re: /(?:console\.log\s*\(|debugger(?:;|\s*$)|\/\/\s*console\.log)/, hint: '调试残留：提交前清除（console.error/warn 可保留）' },
  { id: 'FCR-1', name: 'div 充当按钮', re: /<(?:div|span|li|a)\s[^>]*onClick\s*=/, hint: '非 button 元素绑 onClick：键盘不可达，需 button 或 role+tabIndex+onKeyDown' },
  // React
  { id: 'RCR-19', name: 'Hooks 在条件/循环中', re: /(?:if\s*\([^)]*\)\s*(?:return\s*)?|\bfor\s*\(|\?\s*)\s*(?:React\.)?(?:useState|useEffect|useMemo|useCallback|useRef|useContext|useReducer|useLayoutEffect)\s*\(/, hint: 'Hooks 出现在 if/循环/三元内：违反 Rules of Hooks' },
  { id: 'RCR-20', name: '组件嵌套定义', re: /function\s+(?:[A-Z][\w$]*)\s*\([^)]*\)\s*\{[\s\S]*?function\s+(?:[A-Z][\w$]*)\s*\(/, hint: '函数体内定义组件：每次渲染重挂载、状态丢失' },
  { id: 'RCR-14', name: 'Context value 未 memo', re: /<\w+\.Provider\s+value\s*=\s*\{\s*\{/, hint: 'Context value 直接给对象字面量：每次渲染新引用，consumer 全量重渲染' },
  { id: 'RCR-5', name: '派生状态存 state', re: /useState\s*\([^)]*\)[\s\S]{0,400}?useEffect\s*\(\s*\(\s*\)\s*=>\s*\w*set\w+\s*\(/, hint: 'useState + useEffect 同步：派生状态应直接算或 useMemo' },
  { id: 'RCR-4', name: 'state 直接 mutation', re: /(?:state|this\.state|prevState)\.\w+\s*(?:\.push|\.splice|\.pop|\.shift|=)\s*/ , hint: '直接改 state：须返回新引用 / 函数式更新' },
  { id: 'RCR-22', name: 'useActionState 内 setState', re: /useActionState[\s\S]{0,600}?set[A-Z][\w$]*\s*\(/, hint: 'useActionState 的 action 里 setState：须 return 新 state' },
  { id: 'RCR-24', name: 'useOptimistic 用于关键操作', re: /useOptimistic[\s\S]{0,600}?(?:pay|payment|支付|delete|remove|扣款|下单|refund)/i, hint: 'useOptimistic 用于支付/删除等不可逆操作：需服务端确认' },
  // Vue
  { id: 'VCR-1', name: 'reactive 解构', re: /(?:const|let)\s*\{[^}]*\}\s*=\s*(?:reactive|props|toRefs)\s*\(/, hint: 'reactive 解构丢响应式：需 toRefs' },
  { id: 'VCR-8', name: 'computed 有副作用', re: /computed\s*\(\s*\(\s*\)\s*=>\s*\{[\s\S]{0,300}?(?:await|setItem|fetch|axios|\.value\s*=|state\.\w+\s*=)/, hint: 'computed 内副作用：须移到 watch' },
  { id: 'VCR-7', name: 'async watch 无 onCleanup', re: /watch\s*\(\s*[^,]+,\s*async\s*\([^)]*\)\s*=>\s*\{[\s\S]{0,400}?(?:fetch|axios|await)[\s\S]{0,200}?(?![onCleanup])/, hint: 'async watch 未用 onCleanup：后发先至会覆盖最新状态' },
  { id: 'VCR-2', name: 'watch 副作用未清理', re: /(?:watch|watchEffect)\s*\(\s*[\s\S]{0,300}?set(?:Interval|Timeout)\s*\(/ , hint: 'watch 内起定时器：须在 onUnmounted 清理' },
  // 团队规范
  { id: 'TCR-8', name: 'Vue style 缺 scoped', re: /<style(?![^>]*scoped)[^>]*>/, hint: 'Vue <style> 缺 scoped：会污染全局样式' },
  { id: 'TCR-11', name: '提交按钮无防抖', re: /<(?:button|Button|HcnButton)\b[^>]*on(?:Click|Submit)(?:Capture)?\s*=[^>]{0,200}?(?:submit|save|create|delete|pay|confirm|publish|handleSubmit)/i, hint: '提交类按钮裸 onClick：双击会重复提交，需 HcnLoadingButton / loading 禁用' },
  // 后端
  { id: 'BCR-3', name: '资源未关闭', re: /(?:createReadStream|createWriteStream|getConnection|acquire|new\s+FileInputStream|new\s+Socket|await\s+open)\s*\(/, suppressIf: /finally|\bclose\s*\(|\.destroy\s*\(|\bwith\s+|\bdefer\b/, hint: '打开了资源：确认有 close/destroy/with/defer/finally' },
  { id: 'BCR-1', name: '入参未校验', re: /(?:req\.body|req\.query|req\.params|request\.json\(\)|ctx\.request\.body)[\s\S]{0,120}?(?:(?:as|:)\s*(?:any|unknown)|\.\w+\s*\(\))/, hint: '外部入参直接用：须校验类型/长度/范围' },
  { id: 'BCR-8', name: 'async 中阻塞', re: /async\s*(?:function|\([^)]*\)\s*=>|\w+\s*\()[\s\S]{0,400}?(?:readFileSync|writeFileSync|execSync|time\.sleep|requests\.get)/, hint: 'async 函数内同步阻塞调用：会卡死事件循环' },
  { id: 'BCR-13', name: '嵌套锁', re: /(?:synchronized|\.lock\s*\(|Lock\(\)|mutex)[\s\S]{0,300}?(?:synchronized|\.lock\s*\(|Lock\(\))/, hint: '疑似嵌套/双锁：确认锁顺序一致，防死锁' },
  { id: 'CR-30', name: 'TOCTOU', re: /(?:existsSync|fileExists|os\.path\.exists|Path\.exists|\.exists\s*\(|accessSync)[\s\S]{0,200}?(?:writeFile|unlink|mkdir|rm|rename|open)/, hint: '先查后改：并发下不安全，改 try-catch（EEXIST/ENOENT）' },
  // 依赖
  { id: 'CR-29', name: '依赖未同步 lock', re: null, hint: '由 dependency_change 块判定（见 payload）' },
];

/**
 * 需要「读懂上下文才能判定」的红线 —— 不参与机械预筛，必须靠模型判断。
 * 这份清单由 build-rule-index 生成的全量清单减去机械表得出（脚本运行时会自检覆盖率）。
 */
const CONTEXT_ONLY_HINT =
  '需人工判断（无法机械预筛）：竞态/鉴权/事务边界/受控一致性/性能预算等，见下方 need_context 清单';

/** 对一行代码跑全部机械规则，返回命中的 rule id 列表（可多命中） */
function matchMechanicalRules(line, lang) {
  const hits = [];
  for (const rule of MECHANICAL_CRULES) {
    if (!rule.re) continue;
    // 注释行不参与（已注释掉的 console.log 不该报 FCR-4 的红线，但 //console.log 要报）
    const isCommentOnly = /^\s*(?:\/\/|#|\*|<!--)/.test(line) && !/\/\/\s*console/.test(line);
    if (isCommentOnly && rule.id !== 'FCR-4') continue;
    if (!rule.re.test(line)) continue;
    // 同一行已体现保护机制（如行内 try-catch）时丢弃，避免假阳性
    if (rule.suppressIf && rule.suppressIf.test(line)) continue;
    hits.push(rule);
  }
  return hits;
}

// ─── 依赖变更判定（CR-29 的数据来源）────────────────────────────────

/**
 * 依赖清单与其「应同步提交」的 lock 文件对应关系。
 * 只看文件名存在性，绝不读文件内容（锁文件是机器生成的哈希树，无判定价值）。
 */
const MANIFEST_LOCK_PAIRS = [
  { manifest: 'package.json', locks: ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'npm-shrinkwrap.json'] },
  { manifest: 'pnpm-workspace.yaml', locks: ['pnpm-lock.yaml'] },
  { manifest: 'go.mod', locks: ['go.sum'] },
  { manifest: 'Cargo.toml', locks: ['Cargo.lock'] },
  { manifest: 'Gemfile', locks: ['Gemfile.lock'] },
  { manifest: 'composer.json', locks: ['composer.lock'] },
  { manifest: 'pyproject.toml', locks: ['poetry.lock', 'uv.lock'] },
  { manifest: 'Pipfile', locks: ['Pipfile.lock'] },
];

/**
 * 判定本次变更是否动了依赖清单、以及 lock 是否同步提交。
 *
 * 关键点：依赖清单/锁文件都被 businessFilter 排进 excluded[]，不在 files[] 里。
 * 所以这里要用「变更全集」= files + excluded + overflow 来判，而不是只看 files。
 * 这正是旧版退出码 bug 的根因：只改 package.json 时 files 为空 -> exit 3 -> 直接终止，
 * CR-29 永远等不到判定机会。
 */
function detectDependencyChange(entries, excluded) {
  // 变更全集路径（去重）
  const changedPaths = new Set();
  for (const e of entries) {
    if (e.path) changedPaths.add(e.path);
    if (e.old_path) changedPaths.add(e.old_path);
  }
  for (const e of excluded) if (e.path) changedPaths.add(e.path);

  const baseName = (p) => p.split('/').pop();

  const manifests = [];
  const locks = [];
  for (const p of changedPaths) {
    const base = baseName(p);
    if (MANIFEST_LOCK_PAIRS.some((pair) => pair.manifest === base)) manifests.push(p);
    if (MANIFEST_LOCK_PAIRS.some((pair) => pair.locks.includes(base))) locks.push(p);
    // 其他未登记的 lock 文件名也收进 locks，便于报告展示
    if (/^(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|npm-shrinkwrap\.json|go\.sum|Cargo\.lock|Gemfile\.lock|composer\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|Packages\.lock\.json)$/.test(base)
      && !locks.includes(p)) locks.push(p);
  }

  // 按 lock 匹配：某个 manifest 的需求是否被某个 lock 覆盖
  const requiredLocks = new Set();
  for (const m of manifests) {
    const base = baseName(m);
    const pair = MANIFEST_LOCK_PAIRS.find((x) => x.manifest === base);
    if (pair) pair.locks.forEach((l) => requiredLocks.add(l));
  }
  const presentLockNames = new Set(locks.map(baseName));
  const satisfied = [...requiredLocks].some((l) => presentLockNames.has(l));

  return {
    has_manifest: manifests.length > 0,
    manifests: manifests.sort(),
    locks: locks.sort(),
    required_locks: [...requiredLocks].sort(),
    lock_synced: manifests.length === 0 ? null : satisfied, // null = 未动依赖，CR-29 不参与判定
    verdict: manifests.length === 0 ? 'not_applicable' : satisfied ? 'pass' : 'violation',
  };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(HELP); process.exit(EXIT_OK); }

  if (opts.cwd) {
    const resolved = path.resolve(opts.cwd);
    if (!fs.existsSync(resolved)) fail(`--cwd 目录不存在: ${resolved}`);
    GIT_CWD = resolved;
  }

  const repo = resolveRepo();
  if (!repo) fail(`当前目录不是 git 仓库: ${GIT_CWD}（本脚本依赖 git 获取变更）`);
  GIT_CWD = repo.root;

  // 提交模式之外，staged/worktree/compare 都可能需要 HEAD
  const mode = detectMode(opts);
  if (!['staged', 'worktree', 'commit', 'commits', 'compare'].includes(mode)) {
    fail(`未知模式: ${mode}（支持 commit|commits|compare|staged|worktree）`);
  }
  if (mode === 'compare' && !opts.range && !opts.base && !opts.head) {
    fail('compare 模式需要 --base/--head 或 --range');
  }

  const config = loadConfig(repo.root, opts);
  const excludeMatch = makeMatcher(config.exclude);
  const codeFilter = makeCodeFilter(config);
  // --all-files 同时关闭「非业务代码」过滤（用户显式要求看全部变更时）
  const businessFilter = opts.allFiles ? () => null : makeBusinessFilter();
  const includeMatch = opts.include.length ? makeMatcher(opts.include) : null;

  const scope = buildScope(opts, mode);
  const rangeArgs = [...scope.diffBase];

  // 1) 变更摘要：name-status（含重命名）+ numstat（行数）
  const nameStatusOut = git(['diff', '--name-status', '-z', '-M', '--no-color', ...rangeArgs]);
  const numstatOut = git(['diff', '--numstat', '-z', '-M', '--no-color', ...rangeArgs]);
  const entries = parseNameStatus(nameStatusOut);
  const numstat = parseNumstat(numstatOut);

  // 2) 过滤：exclude / 非业务代码 / 代码文件白名单 / include
  const excluded = [];
  const included = [];
  for (const entry of entries) {
    const targetPath = entry.path || entry.old_path;
    const hitExclude = excludeMatch(targetPath);
    if (hitExclude) { excluded.push({ path: targetPath, reason: `exclude: ${hitExclude}` }); continue; }
    const nonBusiness = businessFilter(targetPath);
    if (nonBusiness) { excluded.push({ path: targetPath, reason: nonBusiness }); continue; }
    const notCode = codeFilter(targetPath);
    if (notCode) { excluded.push({ path: targetPath, reason: notCode }); continue; }
    if (includeMatch && !includeMatch(targetPath)) {
      excluded.push({ path: targetPath, reason: 'not in --include' });
      continue;
    }
    included.push(entry);
  }

  // 3) 排序 + 数量截断
  //
  // 排序理由：git diff --name-status 输出是近似字母序，直接截断会「留下 .github/ 与
  // 根目录 README，丢掉 src/ 下所有业务组件」（实测 ant-design-pro 203 文件时，
  // 前 50 全是配置/文档/mock，54 个业务 .tsx 全部 overflow）。评审价值排序：
  //   ① 业务代码目录（src/app/pages/components/...）优先
  //   ② 同层内按新增行数降序（改动越大越值得看）
  //   ③ 测试/mock/文档/CI 靠后
  const maxFiles = config.max_files ?? 50;
  const sorted = [...included].sort((a, b) => {
    const sa = businessScore(a.path || a.old_path, numstat);
    const sb = businessScore(b.path || b.old_path, numstat);
    return sb - sa;
  });
  const overflow = sorted.length > maxFiles ? sorted.slice(maxFiles) : [];
  const selected = sorted.slice(0, maxFiles);
  const truncatedByMaxFiles = overflow.length > 0;

  // 4) 逐文件拉取 diff hunk（单独调用，避免多文件 unified diff 的路径引号解析）
  const maxTotal = config.max_total_diff_lines ?? 4000;
  let remaining = maxTotal;
  const contextLines = String(config.diff_context ?? 5);
  const files = [];
  const warnings = [];

  for (const entry of selected) {
    const targetPath = entry.path || entry.old_path;
    const ns = numstat.get(entry.path) || numstat.get(entry.old_path) || {};
    const sizeKb = entry.status === 'deleted' ? 0 : fileSizeKb(scope.mode, scope.compare.head.sha || 'HEAD', targetPath);
    const maxSizeKb = config.max_file_size_kb ?? 256;

    const record = {
      path: entry.path,
      old_path: entry.old_path,
      status: entry.status,
      language: detectLanguage(targetPath),
      additions: ns.additions ?? 0,
      deletions: ns.deletions ?? 0,
      binary: Boolean(ns.binary),
      size_kb: sizeKb,
      skipped: null,
      truncated: false,
      diff_hunks: [],
    };

    if (record.binary) {
      record.skipped = 'binary';
      files.push(record);
      continue;
    }
    if (sizeKb > maxSizeKb) {
      record.skipped = `size ${sizeKb}KB > ${maxSizeKb}KB`;
      files.push(record);
      continue;
    }
    if (remaining <= 0) {
      record.skipped = 'diff budget exhausted';
      files.push(record);
      continue;
    }

    const perFileLimit = Math.min(config.max_diff_lines_per_file ?? 800, remaining);
    // 重命名文件必须同时传旧/新路径，否则 git 会把目标侧当成新增文件
    const pathspec = entry.old_path ? [entry.old_path, entry.path] : [targetPath];
    let diffText;
    try {
      diffText = git(['diff', `-U${contextLines}`, '-M', '--no-color', '--no-ext-diff', ...rangeArgs, '--', ...pathspec]);
    } catch {
      record.skipped = 'diff failed';
      files.push(record);
      continue;
    }

    const parsed = parseFileDiff(diffText);
    record.binary = record.binary || parsed.binary;
    if (record.binary) { record.skipped = 'binary'; files.push(record); continue; }

    let lineCount = 0;
    const keptHunks = [];
    for (const hunk of parsed.hunks) {
      if (lineCount >= perFileLimit) { record.truncated = true; break; }
      const room = perFileLimit - lineCount;
      if (hunk.lines.length <= room) {
        keptHunks.push(hunk);
        lineCount += hunk.lines.length;
      } else {
        keptHunks.push({
          ...hunk,
          lines: [...hunk.lines.slice(0, room), `... (截断 ${hunk.lines.length - room} 行)`],
        });
        lineCount = perFileLimit;
        record.truncated = true;
        break;
      }
    }
    if (record.truncated) {
      warnings.push(`${targetPath}: diff 截断至 ${lineCount} 行（上限 ${perFileLimit}）`);
    }
    record.diff_hunks = keptHunks;
    record.additions = parsed.additions || record.additions;
    record.deletions = parsed.deletions || record.deletions;
    remaining -= lineCount;
    files.push(record);
  }

  const budgetSkipped = files.filter((f) => f.skipped === 'diff budget exhausted');
  if (budgetSkipped.length) {
    warnings.push(
      `diff 行数预算（${maxTotal} 行）用尽，${budgetSkipped.length} 个文件未取 diff；可提高 --max-total-diff-lines 或缩小评审范围`,
    );
  }

  // 5) worktree/staged 场景补充未跟踪文件提示
  if (mode === 'worktree' || mode === 'staged') {
    const untracked = git(['ls-files', '--others', '--exclude-standard'], { allowFail: true });
    const untrackedList = untracked ? untracked.trim().split('\n').filter(Boolean) : [];
    if (untrackedList.length) {
      warnings.push(`有 ${untrackedList.length} 个未跟踪文件未纳入评审（需先 git add）: ${untrackedList.slice(0, 5).join(', ')}${untrackedList.length > 5 ? ' ...' : ''}`);
    }
  }
  if (overflow.length) {
    warnings.push(`变更文件 ${included.length} 个（按业务价值排序），超过 max_files=${maxFiles}，${overflow.length} 个未采集（见 overflow）`);
  }

  // 6) 提交列表
  const commitDepth = mode === 'commit' || mode === 'commits' ? Math.max(selected.length, 20) : 100;
  const commits = collectCommits(scope.logRange, commitDepth);

  const reviewable = files.filter((f) => !f.skipped && f.diff_hunks.length);
  const dependencyChange = detectDependencyChange(entries, excluded);
  const payload = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    mode: scope.mode,
    repo,
    compare: scope.compare,
    range: scope.rangeLabel,
    range_args: rangeArgs,
    stats: {
      files_total: entries.length,
      files_excluded: excluded.length,
      files_reviewable: reviewable.length,
      files_skipped: files.filter((f) => f.skipped).length,
      files_overflow: overflow.length,
      additions: reviewable.reduce((s, f) => s + (f.additions || 0), 0),
      deletions: reviewable.reduce((s, f) => s + (f.deletions || 0), 0),
      diff_lines: reviewable.reduce((s, f) => s + f.diff_hunks.reduce((a, h) => a + h.lines.length, 0), 0),
      commits: commits.length,
      truncated: files.some((f) => f.truncated),
      dependency_changed: dependencyChange.has_manifest,
    },
    commits,
    files,
    // 依赖变更与 lock 同步情况（CR-29 的唯一数据来源：纯文件名判断，不读内容）
    dependency_change: dependencyChange,
    overflow: overflow.map((e) => ({ path: e.path, status: e.status, old_path: e.old_path })),
    excluded,
    warnings,
  };

  // 7) 输出
  const outPath = path.resolve(GIT_CWD, opts.out || path.join('.code-review', 'changes.json'));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  // review-packet：模型直接消费的紧凑评审包（只含新增行 + 预筛命中）
  // 默认由 config.review_packet 开启（默认配置为 true），--review-packet 可显式开启，
  // --no-review-packet 或 config.review_packet=false 可关闭。
  let packetPath = null;
  let packet = null;
  const packetEnabled = opts.reviewPacket ? true : (opts.noReviewPacket ? false : Boolean(config.review_packet));
  if (packetEnabled) {
    if (opts.packetBudgetTokens === null && config.packet_budget_tokens) {
      opts.packetBudgetTokens = config.packet_budget_tokens;
    }
    packet = buildReviewPacket(payload, opts);
    packetPath = path.resolve(
      GIT_CWD,
      config.packet_path && !opts.out
        ? config.packet_path
        : opts.out
          ? opts.out.replace(/\.json$/, '.packet.md')
          : path.join('.code-review', 'review-packet.md'),
    );
    fs.mkdirSync(path.dirname(packetPath), { recursive: true });
    fs.writeFileSync(packetPath, renderReviewPacket(packet, packetPath), 'utf8');
  } else {
    // 明确关闭时移除旧包，避免模型读到上一轮的过期评审包
    const stale = path.resolve(GIT_CWD, config.packet_path || path.join('.code-review', 'review-packet.md'));
    if (fs.existsSync(stale)) {
      try { fs.unlinkSync(stale); } catch { /* 删不掉不影响主流程 */ }
    }
  }

  if (!opts.quiet) {
    if (opts.listFiles) {
      process.stdout.write(`${payload.files.map((f) => f.path).join('\n')}${payload.files.length ? '\n' : ''}`);
    } else if (opts.reviewPacket === true && packet) {
      // 显式 --review-packet 时直接打印包正文（模型一次读完，无需再读文件）
      process.stdout.write(renderReviewPacket(packet, packetPath));
    } else if (opts.printDiff) {
      // 直接输出 unified diff（带 @@ 行号），供评审直接消费
      process.stdout.write(renderDiffs(payload));
    } else if (opts.statOnly) {
      process.stdout.write(`${JSON.stringify(payload.stats, null, 2)}\n`);
    } else if (opts.format === 'md') {
      process.stdout.write(renderMarkdown(payload, outPath));
    } else {
      process.stdout.write(renderConsole(payload, outPath, packetPath));
    }
  }

  if (!payload.files.length) {
    // 关键区分：files 为空不等于「没变更」。
    //
    // 旧版直接 exit 3 的后果：只改 package.json / 锁文件的 PR（依赖升级场景）会被
    // 当成"无变更"终止，而 CR-29（依赖变更须同步提交 lock）恰恰只有这种 PR 才会命中
    // —— 红线永远等不到判定。所以这里按 excluded / dependency_change 再分一次：
    //   · 有变更但全被过滤，且动了依赖清单 -> 退出码 0，让评审继续走 CR-29
    //   · 有变更但全被过滤，未动依赖       -> 退出码 4（有变更但无业务代码可评审）
    //   · 连变更都没有                     -> 退出码 3（真·无变更）
    const totalChanged = payload.stats.files_total;
    if (totalChanged === 0) {
      process.stderr.write('[collect-changes] 未采集到变更（无文件差异）\n');
      process.exit(EXIT_NO_CHANGES);
    }

    if (payload.dependency_change.has_manifest) {
      process.stderr.write(
        `[collect-changes] 无可评审的业务代码，但检测到依赖变更（lock ${payload.dependency_change.lock_synced ? '已同步' : '未同步'}）`
        + '—— 采集完成，继续走 CR-29 判定\n',
      );
      process.exit(EXIT_OK);
    }

    process.stderr.write(
      `[collect-changes] 有 ${totalChanged} 个变更文件，但全部被过滤（无业务代码可评审）\n`,
    );
    process.exit(EXIT_NO_REVIEWABLE);
  }

  if (!payload.stats.files_reviewable) {
    // files 有内容但全部 skipped（体积超限 / 二进制 / diff 预算耗尽）
    process.stderr.write(
      `[collect-changes] ${payload.files.length} 个文件全部被跳过（体积/二进制/预算），无可评审内容\n`,
    );
    process.exit(EXIT_NO_REVIEWABLE);
  }

  process.exit(EXIT_OK);
}

// ─── review-packet：构建与渲染 ────────────────────────────────────────

/** 技术栈 -> 规则文件映射（与 config/review-dimensions.yaml 的 stack_rules 一致） */
const PACKET_STACK_RULES = {
  react: ['red-line.md', 'frontend.md', 'react.md', 'team-conventions.md'],
  vue: ['red-line.md', 'frontend.md', 'vue.md', 'team-conventions.md'],
  frontend: ['red-line.md', 'frontend.md', 'team-conventions.md'],
  backend: ['red-line.md', 'backend.md', 'backend-team-conventions.md'],
  fullstack: ['red-line.md', 'frontend.md', 'backend.md', 'team-conventions.md', 'backend-team-conventions.md'],
  unknown: ['red-line.md'],
};

/**
 * 零读取判栈：用 files[].language + 路径特征推技术栈。
 *
 * 这样就不必读 package.json（SKILL.md 原本既要求"看依赖判栈"又禁止"读 package.json
 * 依赖字段"，自相矛盾）。language 是采集器已经算好的，判定成本为零。
 */
function detectStack(files, opts) {
  if (opts.packetStack) return opts.packetStack;

  const langCount = {};
  for (const f of files) langCount[f.language] = (langCount[f.language] || 0) + (f.additions || 1);

  const has = (lang) => (langCount[lang] || 0) > 0;
  const backendSignals = ['java', 'go', 'python', 'rust', 'kotlin', 'php', 'ruby', 'csharp', 'scala'];
  const hasBackendLang = backendSignals.some(has);
  const hasFrontendLang = has('vue') || has('typescript') || has('javascript');

  if (hasBackendLang && hasFrontendLang) return 'fullstack';
  if (hasBackendLang) return 'backend';
  if (has('vue')) return 'vue';
  // .tsx/.jsx 是 React 强信号；纯 .ts/.js 分不出框架 -> frontend
  const hasTsx = files.some((f) => /\.(tsx|jsx)$/i.test(f.path) && !f.skipped);
  if (hasTsx) return 'react';
  if (hasFrontendLang) return 'frontend';
  if (has('sql') || has('shell')) return 'unknown';
  return 'unknown';
}

/**
 * 构建 review-packet：只保留「新增行 + 真实行号 + 机械预筛命中」。
 *
 * 为什么不再喂完整 diff：
 *   · 上下文行与删除行对「新增代码是否违规」几乎没有判定价值
 *   · 逐文件提取需要 N 次工具往返（40 个文件 = 40 次），一次 packet 落盘可 1~3 块读完
 *   · 预筛把「一眼可判」的红线标在行上，模型专注复核 + 判需上下文的条目
 *
 * 预算策略（宁可给命中点，不可整包爆掉上下文）：
 *   1. 命中区块永远全给（体积可控，是评审的主要线索）
 *   2. 逐文件新增行按业务价值排序加入，超 token 预算后剩余文件只登记路径不展开
 */
function buildReviewPacket(payload, opts) {
  const stack = detectStack(payload.files, opts);
  const ruleFiles = PACKET_STACK_RULES[stack] || PACKET_STACK_RULES.unknown;
  // 默认 24000 tokens ≈ 90K 字符（中文按 3.5 字符/token 保守估）
  const budgetChars = (opts.packetBudgetTokens || 24000) * 3.5;

  // 机械预筛：逐 hunk 提取新增行，标行号
  const fileSections = [];
  const hitStats = {};
  let addLineCount = 0;

  for (const file of payload.files) {
    if (file.skipped || !file.diff_hunks.length) continue;

    const hits = [];
    const addLines = [];
    for (const hunk of file.diff_hunks) {
      // 跨行抑制：整个 hunk 出现这些关键词时，相关规则可能是跨行已保护（如 try/finally 分开写）
      const hunkText = hunk.lines.join('\n');
      // new_start 是该 hunk 第一行在新文件里的行号；"-" 行不推进新文件行号
      let newLine = hunk.new_start;
      for (const line of hunk.lines) {
        if (line.startsWith('+')) {
          const code = line.slice(1);
          addLines.push({ line: newLine, code });
          const matched = matchMechanicalRules(code, file.language).filter((m) => {
            // 跨行已保护则丢弃（只在 hunk 窗口内判定，宁可漏报不误报）
            if (m.id === 'BCR-3' && /\bfinally\b|\.close\s*\(|\.destroy\s*\(/) return false;
            if (m.id === 'CR-7' && /\btry\s*\{|\.catch\s*\(/.test(hunkText) && /\}\s*catch\b/.test(hunkText)) return false;
            if (m.id === 'CR-18' && /\bthrow\b/.test(hunkText) && /\b(?:logger|log|console)\.\w+\s*\(/.test(hunkText)) return false;
            return true;
          });
          for (const m of matched) {
            hits.push({ line: newLine, rule: m.id, name: m.name, hint: m.hint, code: code.trim() });
            hitStats[m.id] = (hitStats[m.id] || 0) + 1;
          }
          newLine++;
        } else if (!line.startsWith('-')) {
          newLine++; // 上下文行推进新文件行号
        }
      }
    }
    addLineCount += addLines.length;
    if (addLines.length) {
      fileSections.push({
        path: file.path,
        language: file.language,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        truncated: file.truncated,
        score: businessScore(file.path, new Map([[file.path, {
          additions: file.additions, deletions: file.deletions,
        }]])),
        add_lines: addLines,
        hits,
        expanded: true,
      });
    }
  }

  // 预算取舍：命中区块先占位，剩余预算按业务价值分给各文件的新增行
  const hitBlockChars = fileSections.reduce(
    (sum, f) => sum + f.hits.reduce((s, h) => s + h.hint.length + Math.min(h.code.length, 160) + 24, 0),
    0,
  );
  let remaining = Math.max(budgetChars - hitBlockChars, budgetChars * 0.25);

  // 有命中的文件优先展开（命中点周边的新增行最可能需要复核）
  const ordered = [...fileSections].sort(
    (a, b) => (b.hits.length ? 1 : 0) - (a.hits.length ? 1 : 0) || b.score - a.score,
  );
  const collapsed = [];
  for (const f of ordered) {
    // 估算：每行 = 行号前缀(~8) + 代码长度(~平均)
    const cost = f.add_lines.reduce((s, l) => s + l.code.length + 9, 0);
    if (cost <= remaining) {
      remaining -= cost;
    } else {
      f.expanded = false;
      f.add_lines = [];
      collapsed.push(f);
    }
  }

  // 输出顺序仍按业务价值（展开的在前）
  fileSections.sort((a, b) => (b.expanded - a.expanded) || b.score - a.score);
  for (const f of fileSections) delete f.score;

  // 规则清单：机械表覆盖的 + 需人工判断的
  const mechanicalIds = [...new Set(MECHANICAL_CRULES.map((r) => r.id))];

  return {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    mode: payload.mode,
    range: payload.range,
    stack,
    rule_files: ruleFiles,
    stats: {
      files: fileSections.length,
      add_lines: addLineCount,
      add_lines_included: fileSections.reduce((s, f) => s + f.add_lines.length, 0),
      files_collapsed: collapsed.length,
      hits: Object.values(hitStats).reduce((a, b) => a + b, 0),
      hits_by_rule: hitStats,
      budget_tokens: opts.packetBudgetTokens || 24000,
      dependency_verdict: payload.dependency_change
        ? payload.dependency_change.verdict
        : 'not_applicable',
    },
    dependency_change: payload.dependency_change,
    warnings: payload.warnings,
    files: fileSections,
    mechanical_rule_ids: mechanicalIds,
    // 需要读懂上下文才能判的红线（机械表未覆盖的），由模型自行覆盖
    checklist_hint: CONTEXT_ONLY_HINT,
  };
}

/** 渲染 review-packet 为紧凑 markdown（模型直接读这个，不读 changes.json） */
function renderReviewPacket(packet, outPath) {
  const out = [];
  const push = (s = '') => out.push(s);
  const st = packet.stats;

  push(`# 红线评审包 · ${packet.range}`);
  push('');
  push(`- 模式：${packet.mode}　技术栈：**${packet.stack}**（零读取判定）`);
  push(`- 规则：${packet.rule_files.join(' + ')}`);
  push(
    `- 规模：${st.files} 个可评审文件 / ${st.add_lines} 行新增 / 机械预筛命中 ${st.hits} 处`
    + (st.files_collapsed ? ` / ${st.files_collapsed} 个文件因预算折叠` : ''),
  );
  if (st.files_collapsed) {
    push(`- 已展开 ${st.add_lines_included} 行新增（预算 ${st.budget_tokens} tokens）；折叠的文件见末尾「未展开」清单`);
  }
  if (packet.dependency_change && packet.dependency_change.has_manifest) {
    const dc = packet.dependency_change;
    push(
      `- **依赖变更**：${dc.manifests.join(', ')} → lock ${
        dc.lock_synced ? `已同步（${dc.locks.join(', ')}）` : `**未同步**，CR-29 命中`
      }`,
    );
  }
  push('');
  push('> 本文件只含**新增行**（带真实行号）+ 机械预筛命中的规则编号。');
  push('> 复核方式：逐条 hit 判断是否真命中；真命中 → CONFIRMED，需要上下文确认 → PLAUSIBLE。');
  push(`> ${packet.checklist_hint}`);
  push('');

  if (st.hits) {
    push('## 机械预筛命中一览（先复核这些）');
    push('');
    push('| 规则 | 命中数 | 说明 |');
    push('|------|-------|------|');
    const byRule = Object.entries(st.hits_by_rule).sort((a, b) => b[1] - a[1]);
    for (const [id, n] of byRule) {
      // 同一 id 可能有多条匹配模式（如 CR-12 两种吞异常、CR-4 三种注入），
      // 名称去重后拼接，避免只显示第一条造成误读（曾把 CR-4 显示成「eval」而实际命中是 SQL 拼接）
      const names = [...new Set(MECHANICAL_CRULES.filter((r) => r.id === id).map((r) => r.name))];
      push(`| **${id}** | ${n} | ${names.join(' / ')} |`);
    }
    push('');
  } else {
    push('## 机械预筛命中一览');
    push('');
    push('✅ 无机械预筛命中（仍需人工判需上下文类红线）');
    push('');
  }

  push('## 逐文件新增行');
  push('');
  for (const f of packet.files) {
    const notes = [];
    if (f.truncated) notes.push('diff 已截断，仅评审已采集部分');
    push(`### ${f.path}（${f.language}，+${f.additions} / -${f.deletions}）${notes.length ? `　⚠ ${notes.join('；')}` : ''}`);
    push('');
    if (f.hits.length) {
      push(`**预筛命中 ${f.hits.length} 处：**`);
      push('');
      for (const h of f.hits) {
        push(`- \`${f.path}:${h.line}\` **${h.rule}**（${h.name}）— ${h.hint}`);
        push(`  \`${h.code.length > 160 ? `${h.code.slice(0, 160)}…` : h.code}\``);
      }
      push('');
    }
    if (!f.expanded) {
      push('_（该文件新增行超出预算未展开，如需复核请按需读取该文件对应行）_');
      push('');
      continue;
    }
    push('```diff');
    for (const l of f.add_lines) {
      push(`+${String(l.line).padStart(5)}| ${l.code}`);
    }
    push('```');
    push('');
  }

  const collapsedFiles = packet.files.filter((f) => !f.expanded);
  if (collapsedFiles.length) {
    push('## 未展开的文件（超预算）');
    push('');
    push('以下文件有新增行但未展开，命中点仍在上方列出；若需细看，用 `--packet-budget-tokens` 调大或缩小评审范围。');
    push('');
    for (const f of collapsedFiles) push(`- \`${f.path}\`（+${f.additions} / -${f.deletions}）`);
    push('');
  }

  if (packet.warnings.length) {
    push('## 采集提示');
    push('');
    for (const w of packet.warnings) push(`- ⚠ ${w}`);
    push('');
  }

  push('---');
  push(`完整清单：\`.code-review/changes.json\`　·　评审包：\`${path.relative(GIT_CWD, outPath) || outPath}\``);
  return `${out.join('\n')}\n`;
}

// ─── 渲染 ────────────────────────────────────────────────────────────

const STATUS_LABEL = {
  added: '新增', modified: '修改', deleted: '删除', renamed: '重命名',
  copied: '复制', 'type-changed': '类型变更', unmerged: '冲突',
};

function renderConsole(p, outPath, packetPath = null) {
  const lines = [];
  const push = (s = '') => lines.push(s);
  const refLabel = (side) => {
    if (!side) return '—';
    return side.sha ? `${side.ref} (${side.sha.slice(0, 8)})` : side.ref;
  };
  push('变更采集完成');
  push('━'.repeat(50));
  push(`模式：${p.mode}　·　范围：${p.range}`);
  if (p.compare.base && p.compare.head) {
    push(`基准：${refLabel(p.compare.base)} -> ${refLabel(p.compare.head)}`);
    if (p.compare.merge_base) push(`merge-base：${p.compare.merge_base.slice(0, 8)}`);
  }
  push(`文件：可评审 ${p.stats.files_reviewable} / 变更 ${p.stats.files_total}　·　+${p.stats.additions} -${p.stats.deletions}　·　diff ${p.stats.diff_lines} 行　·　提交 ${p.stats.commits}`);
  push('');
  const width = Math.min(60, Math.max(...p.files.map((f) => f.path.length), 10));
  for (const f of p.files.slice(0, 30)) {
    const tag = (STATUS_LABEL[f.status] || f.status).padEnd(4, ' ');
    const note = f.skipped ? `  [跳过: ${f.skipped}]` : f.truncated ? '  [已截断]' : '';
    push(`  ${tag} ${f.path.padEnd(width)} +${f.additions} -${f.deletions}${note}`);
  }
  if (p.files.length > 30) push(`  ... 另有 ${p.files.length - 30} 个文件`);
  if (p.warnings.length) {
    push('');
    push('提示：');
    for (const w of p.warnings) push(`  ⚠ ${w}`);
  }
  push('');
  push(`清单已落盘：${path.relative(GIT_CWD, outPath) || outPath}`);
  if (packetPath) push(`评审包已落盘：${path.relative(GIT_CWD, packetPath) || packetPath}`);
  push('━'.repeat(50));
  return `${lines.join('\n')}\n`;
}

function renderDiffs(p) {
  const out = [];
  for (const f of p.files) {
    if (f.skipped) continue;
    const head = f.old_path
      ? `diff --git a/${f.old_path} b/${f.path}  [${f.status}]`
      : `diff --git a/${f.path} b/${f.path}  [${f.status}]`;
    out.push(head);
    if (f.truncated) out.push('# 注意：该文件 diff 已按上限截断');
    for (const hunk of f.diff_hunks) {
      out.push(hunk.header);
      out.push(...hunk.lines);
    }
    out.push('');
  }
  return out.length ? `${out.join('\n')}\n` : '';
}

function renderMarkdown(p, outPath) {
  const lines = [];
  lines.push('## 变更清单', '');
  lines.push(`- **模式：** ${p.mode}`);
  lines.push(`- **范围：** ${p.range}`);
  if (p.compare.base && p.compare.head) {
    lines.push(`- **基准：** \`${p.compare.base.ref}\`${p.compare.base.sha ? ` (${p.compare.base.sha.slice(0, 8)})` : ''} → \`${p.compare.head.ref}\`${p.compare.head.sha ? ` (${p.compare.head.sha.slice(0, 8)})` : ''}`);
  }
  lines.push(`- **统计：** ${p.stats.files_reviewable} 个可评审文件 / 共 ${p.stats.files_total} 个变更，+${p.stats.additions} −${p.stats.deletions}，diff ${p.stats.diff_lines} 行，${p.stats.commits} 个提交`);
  lines.push('', '| 文件 | 状态 | +/− | 备注 |', '|------|------|-----|------|');
  for (const f of p.files) {
    const note = f.skipped ? `跳过：${f.skipped}` : f.truncated ? '已截断' : (f.old_path ? `← \`${f.old_path}\`` : '');
    lines.push(`| \`${f.path}\` | ${STATUS_LABEL[f.status] || f.status} | +${f.additions}/−${f.deletions} | ${note} |`);
  }
  if (p.warnings.length) {
    lines.push('', '**提示：**');
    for (const w of p.warnings) lines.push(`- ⚠ ${w}`);
  }
  lines.push('', `完整清单：\`${path.relative(GIT_CWD, outPath) || outPath}\``);
  return `${lines.join('\n')}\n`;
}

try {
  main();
} catch (err) {
  process.stderr.write(`[collect-changes] ${err.message}\n`);
  process.exit(EXIT_ERROR);
}
