#!/usr/bin/env node
/**
 * build-rule-index.mjs — 把 review-rules/*.md 压成「一行一条 🔴」的紧凑索引
 *
 * 为什么要有这个脚本：
 *   React 栈完整加载 4 个规则文件 = 1144 行 / 37.8KB ≈ 12k tokens，
 *   但真正参与扫描的只有 42 条 🔴。示例代码与关键字列表对「判定是否命中」
 *   没有增量信息——判定靠的是「触发模式 + 判定要点」。
 *
 * 产物：config/rule-index.json + config/rule-index.md
 *   rule-index.json  { files: { <rule-file>: [ {id,title,trigger,essence} ] }, stats }
 *   rule-index.md    技术栈分组的紧凑清单（可直接读，约 45 行）
 *
 * 用法：
 *   node build-rule-index.mjs            # 重新生成（规则文件改动后跑）
 *   node build-rule-index.mjs --check    # 只校验索引与规则文件是否同步（CI 用）
 *   node build-rule-index.mjs --print react   # 打印某技术栈的紧凑规则清单
 *
 * 退出码：0 成功 / 2 参数或环境错误 / 3 --check 发现不同步
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.resolve(SCRIPT_DIR, '..');
const RULES_DIR = path.join(SKILL_DIR, 'review-rules');
const OUT_JSON = path.join(SKILL_DIR, 'config', 'rule-index.json');
const OUT_MD = path.join(SKILL_DIR, 'config', 'rule-index.md');

const EXIT_OK = 0;
const EXIT_ERROR = 2;
const EXIT_STALE = 3;

/** 规则文件 -> 所属技术栈（与 review-dimensions.yaml 的 stack_rules 对齐） */
const RULE_FILE_ORDER = [
  'red-line.md',
  'frontend.md',
  'react.md',
  'vue.md',
  'backend.md',
  'team-conventions.md',
  'backend-team-conventions.md',
];

/** review-dimensions.yaml 里 stack_rules 的等价映射（脚本不引 yaml 解析器，硬编码保持同步） */
const STACK_RULES = {
  react: ['red-line.md', 'frontend.md', 'react.md', 'team-conventions.md'],
  vue: ['red-line.md', 'frontend.md', 'vue.md', 'team-conventions.md'],
  frontend: ['red-line.md', 'frontend.md', 'team-conventions.md'],
  backend: ['red-line.md', 'backend.md', 'backend-team-conventions.md'],
  fullstack: [
    'red-line.md', 'frontend.md', 'backend.md',
    'team-conventions.md', 'backend-team-conventions.md',
  ],
  unknown: ['red-line.md'],
};

const ID_RE = /^### ((?:CR|FCR|RCR|VCR|BCR|BTCR|TCR|APR)-[0-9]+) · (.+)$/;

/**
 * 解析单个规则文件为条目数组。
 * 只保留 🔴，其余（🟡 建议 / 已迁出）丢弃。
 */
function parseRuleFile(fileName) {
  const full = path.join(RULES_DIR, fileName);
  if (!fs.existsSync(full)) return null;
  const text = fs.readFileSync(full, 'utf8');
  // 按 ### 条目切分；第一个块是文件头（前言），忽略
  const blocks = text.split(/\n(?=### )/);
  const entries = [];

  for (const block of blocks) {
    const lines = block.split('\n');
    const head = lines[0].trim();
    const m = ID_RE.exec(head);
    if (!m) continue;
    const id = m[1];
    const title = m[2].replace(/`/g, '').trim();

    const body = lines.slice(1).join('\n');

    // 分级：只保留 🔴 红线（含「🔴 红线 → 已迁出」这种迁移标记的要排除）
    if (/已迁出/.test(body)) continue;
    if (!/分级：\*\* *🔴/.test(body)) continue;

    const trigger = pickField(body, '关键字');
    const rule = pickField(body, '规则');

    entries.push({
      id,
      title,
      // 关键字 = 机械 grep 的触发词，压成一行
      trigger: compact(trigger, 60) || compact(title, 60),
      // 规则首句 = 判定要点，压到 200 字符内
      essence: compact(firstSentence(rule), 200),
    });
  }
  return entries;
}

/** 取 `**字段：** xxx` 的值（可跨行，直到下一个字段或 ---） */
function pickField(body, name) {
  const re = new RegExp(`\\*\\*${name}：\\*\\*([\\s\\S]*?)(?=\\n\\*\\*|\\n---\\n|\\n> |$)`);
  const m = re.exec(body);
  return m ? m[1].trim() : '';
}

/** 规则正文取首句：到第一个「。」为止，够判定就行 */
function firstSentence(text) {
  if (!text) return '';
  const cleaned = text.replace(/\s+/g, ' ').replace(/^[：:]\s*/,'').trim();
  // 「1. xxx 2. yyy」这种分点多条的规则，压成一条
  const numbered = cleaned.replace(/^1\.\s*/, '').split(/\n?\s*\d\.\s+/)[0];
  const dot = numbered.indexOf('。');
  return dot > -1 ? numbered.slice(0, dot + 1) : numbered;
}

/** 压成单行、去 markdown 噪音，超长截断 */
function compact(text, max = 120) {
  if (!text) return '';
  const flat = text
    .replace(/\s+/g, ' ')
    .replace(/`/g, '')          // 反引号对扫描判断无用
    .replace(/（[^）]*）/g, (mm) => (mm.length > 24 ? '' : mm)) // 超长括注剔除
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function build() {
  const files = {};
  let totalParsed = 0;

  for (const name of RULE_FILE_ORDER) {
    const entries = parseRuleFile(name);
    if (entries === null) {
      process.stderr.write(`[build-rule-index] 规则文件不存在，跳过: ${name}\n`);
      continue;
    }
    files[name] = entries;
    totalParsed += entries.length;
  }

  const stackStats = {};
  for (const [stack, ruleFiles] of Object.entries(STACK_RULES)) {
    const ids = ruleFiles.flatMap((f) => (files[f] || []).map((e) => e.id));
    stackStats[stack] = {
      files: ruleFiles,
      count: ids.length,
      ids,
    };
  }

  const payload = {
    schema_version: 1,
    generated_at: new Date().toISOString(),
    source_files: RULE_FILE_ORDER.filter((f) => files[f]),
    stats: { rules_total: totalParsed, stacks: stackStats },
    files,
  };
  return payload;
}

function renderMarkdown(payload) {
  const lines = [];
  lines.push('# 红线规则紧凑索引（自动生成，勿手改）');
  lines.push('');
  lines.push('> 由 `scripts/build-rule-index.mjs` 从 `review-rules/*.md` 提取 🔴 条目生成。');
  lines.push('> 每条压成一行：`ID · 标题` | 触发模式 | 判定要点。**示例代码与完整措辞见源文件**。');
  lines.push('> 规则文件改动后重跑 `node scripts/build-rule-index.mjs`；`--check` 用于校验同步。');
  lines.push('');

  for (const [stack, st] of Object.entries(payload.stats.stacks)) {
    lines.push(`## ${stack}（${st.count} 条 🔴）`);
    lines.push('');
    for (const ruleFile of st.files) {
      const entries = payload.files[ruleFile] || [];
      if (!entries.length) continue;
      lines.push(`### ${ruleFile}`);
      lines.push('');
      for (const e of entries) {
        lines.push(`- **${e.id}** ${e.title} ｜ 触发：${e.trigger} ｜ ${e.essence}`);
      }
      lines.push('');
    }
  }
  return `${lines.join('\n')}\n`;
}

/** 从 payload 生成稳定指纹，用于 --check 判定索引是否过期 */
function fingerprint(payload) {
  return JSON.stringify({
    files: Object.fromEntries(
      Object.entries(payload.files).map(([k, v]) => [k, v.map((e) => [e.id, e.trigger, e.essence])]),
    ),
    stacks: Object.fromEntries(
      Object.entries(payload.stats.stacks).map(([k, v]) => [k, v.ids]),
    ),
  });
}

function main() {
  const argv = process.argv.slice(2);
  const check = argv.includes('--check');
  const printIdx = argv.indexOf('--print');
  const printStack = printIdx > -1 ? argv[printIdx + 1] : null;

  if (printIdx > -1 && !printStack) {
    process.stderr.write('[build-rule-index] --print 需要技术栈名（react|vue|frontend|backend|fullstack|unknown）\n');
    process.exit(EXIT_ERROR);
  }

  const payload = build();

  if (printStack) {
    const st = payload.stats.stacks[printStack];
    if (!st) {
      process.stderr.write(`[build-rule-index] 未知技术栈: ${printStack}\n`);
      process.exit(EXIT_ERROR);
    }
    const out = [];
    out.push(`# 技术栈 ${printStack}｜${st.count} 条 🔴红线｜规则文件: ${st.files.join(' + ')}`);
    for (const ruleFile of st.files) {
      for (const e of payload.files[ruleFile] || []) {
        out.push(`- **${e.id}** ${e.title} ｜ 触发：${e.trigger} ｜ ${e.essence}`);
      }
    }
    process.stdout.write(`${out.join('\n')}\n`);
    process.exit(EXIT_OK);
  }

  const md = renderMarkdown(payload);

  if (check) {
    const stale = [];
    if (!fs.existsSync(OUT_JSON)) stale.push(path.relative(SKILL_DIR, OUT_JSON));
    else {
      try {
        const old = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8'));
        if (fingerprint(old) !== fingerprint(payload)) stale.push(path.relative(SKILL_DIR, OUT_JSON));
      } catch {
        stale.push(`${path.relative(SKILL_DIR, OUT_JSON)}（无法解析）`);
      }
    }
    if (!fs.existsSync(OUT_MD)) stale.push(path.relative(SKILL_DIR, OUT_MD));
    else if (fs.readFileSync(OUT_MD, 'utf8') !== md) stale.push(path.relative(SKILL_DIR, OUT_MD));

    if (stale.length) {
      process.stderr.write(`[build-rule-index] 索引已过期，需重建: ${stale.join(', ')}\n`);
      process.exit(EXIT_STALE);
    }
    process.stdout.write(`[build-rule-index] 索引同步 ✓（${payload.stats.rules_total} 条 🔴）\n`);
    process.exit(EXIT_OK);
  }

  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.writeFileSync(OUT_MD, md, 'utf8');

  const stacks = Object.entries(payload.stats.stacks)
    .map(([k, v]) => `${k}=${v.count}`)
    .join(' ');
  process.stdout.write(
    `[build-rule-index] 生成 ${payload.stats.rules_total} 条 🔴红线（${stacks}）\n` +
    `  ${path.relative(SKILL_DIR, OUT_JSON)}\n  ${path.relative(SKILL_DIR, OUT_MD)}\n`,
  );
  process.exit(EXIT_OK);
}

try {
  main();
} catch (err) {
  process.stderr.write(`[build-rule-index] ${err.message}\n`);
  process.exit(EXIT_ERROR);
}
