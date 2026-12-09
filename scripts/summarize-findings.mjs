#!/usr/bin/env node
/**
 * summarize-findings.mjs — 分批评审的汇总器
 *
 * 职责：把逐批次产出的 findings（`.code-review/findings.jsonl`）合并成最终的
 * `.code-review/report.md`（按 templates/report.md 的标记块）。
 *
 * 为什么要有这一步：评审改为「逐批次读包 → 逐批出 finding」后，模型不再一次性
 * 持有全量上下文，因此**汇总必须在模型之外做**（纯机械聚合，零 token）。
 * 否则模型为了写报告得重读所有批次，等于把分批评审白做了。
 *
 * 输入：
 *   .code-review/findings.jsonl   每行一个 JSON（模型逐批追加）
 *   .code-review/changes.json     采集器产物（报告头字段 / 文档参考 / 依赖结论）
 *   .code-review/review-packet.md 若存在则从中解析报告头字段（changes.json 缺失时兜底）
 *
 * 输出：
 *   .code-review/report.md        只用 5 个标记块：report-header / conclusion /
 *                                summary / problems / action-plan
 *   控制台                         结论 + 合并建议 + 命中清单
 *
 * findings 每行支持两种形态：
 *   finding  {"file":"src/a.ts","line":88,"rule":"CR-12","verdict":"CONFIRMED",
 *             "severity":"red-line","summary":"空 catch 吞异常","fix":"补上报+重抛"}
 *   批次完成 {"batch":2,"done":true}          （可选，仅用于校验批次是否漏评）
 *
 * 退出码：0 已生成报告 / 2 参数或环境错误 / 3 无 findings（仍会生成「可合并」报告）
 */

import fs from 'node:fs';
import path from 'node:path';

const EXIT_OK = 0;
const EXIT_ERROR = 2;
const EXIT_EMPTY = 3;

// 与 config/conclusion-rules.yaml 保持一致（宪章：判定规则不重复实现，此处只做最小映射）
const TIER_LABEL = {
  'red-line': '🔴 红线',
  suggestion: '🟡 建议',
  optimization: '💡 优化',
  nit: '🟢 nit',
};

const TIER_ORDER = ['red-line', 'suggestion', 'optimization', 'nit'];

function fail(msg) {
  process.stderr.write(`[summarize-findings] ${msg}\n`);
  process.exit(EXIT_ERROR);
}

function parseArgs(argv) {
  const opts = {
    cwd: process.cwd(),
    findings: null,
    changes: null,
    out: null,
    // 非严格模式：findings 里发现非法行只告警不失败（模型手写 JSON 容易出错）
    strict: false,
    quiet: false,
    requireAllBatches: false,
    keepOutOfScope: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const name = eq > -1 ? arg.slice(0, eq) : arg;
    const inline = eq > -1 ? arg.slice(eq + 1) : null;
    const take = () => (inline !== null ? inline : argv[++i]);
    if (name === '--help' || name === '-h') { opts.help = true; continue; }
    if (name === '--strict') { opts.strict = true; continue; }
    if (name === '--quiet' || name === '-q') { opts.quiet = true; continue; }
    if (name === '--require-all-batches') { opts.requireAllBatches = true; continue; }
    if (name === '--keep-out-of-scope') { opts.keepOutOfScope = true; continue; }
    if (name === '--cwd') { opts.cwd = take(); continue; }
    if (name === '--findings') { opts.findings = take(); continue; }
    if (name === '--changes') { opts.changes = take(); continue; }
    if (name === '--out') { opts.out = take(); continue; }
    if (arg.startsWith('-')) fail(`未知参数: ${arg}（--help 查看用法）`);
  }
  return opts;
}

const HELP = `summarize-findings.mjs — 分批评审的结果汇总器

用法:
  node summarize-findings.mjs                 # 读 .code-review/findings.jsonl → 写 report.md
  node summarize-findings.mjs --strict        # findings 有非法行时直接失败（默认只告警）
  node summarize-findings.mjs --require-all-batches   # 校验每个批次都写了完成标记

选项:
  --cwd <dir>         目标仓库目录（默认当前目录）
  --findings <path>   findings 路径（默认 .code-review/findings.jsonl）
  --changes <path>    changes.json 路径（默认 .code-review/changes.json）
  --out <path>        报告路径（默认 .code-review/report.md）
  --strict            findings 出现无法解析的行时退出码 2（默认告警后跳过）
  --require-all-batches  批次数与「done 标记」数不一致时告警为错误
  --keep-out-of-scope 保留行号不在变更范围内的 finding（默认剔除并告警）
  -q, --quiet         不打印控制台摘要
  -h, --help          显示帮助

「只评审变更代码」校验：
  finding 的 line 必须落在 changes.json 里该文件的**新增行**上。
  落在未变更行/上下文行 → 默认剔除并在控制台告警（--keep-out-of-scope 可保留）。

退出码: 0 已生成报告 / 2 参数或环境错误 / 3 无 findings（仍生成「可合并」报告）
`;

// ─── 读取 ────────────────────────────────────────────────────────────

/** 读 findings.jsonl：容忍空行、BOM、行尾逗号、整行数组（模型常写成 JSON 数组） */
function readFindings(filePath, strict) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').trim();
  const warnings = [];
  if (!raw) return { findings: [], completedBatches: [], warnings };

  // 容错：整份文件是一个 JSON 数组
  if (raw.startsWith('[')) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return normalize(arr, warnings, strict);
    } catch {
      /* 落到逐行解析 */
    }
  }

  const items = [];
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    try {
      items.push(JSON.parse(t.replace(/,\s*$/, '')));
    } catch {
      const msg = `findings 第 ${line.length > 120 ? '?' : ''}行无法解析，已跳过: ${t.slice(0, 120)}`;
      if (strict) fail(msg);
      warnings.push(msg);
    }
  }
  return normalize(items, warnings, strict);
}

function normalize(items, warnings, strict) {
  const findings = [];
  const completedBatches = [];
  const seen = new Set();

  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    if (it.done || it.batch !== undefined && !it.file) {
      if (it.batch !== undefined) completedBatches.push(Number(it.batch));
      continue;
    }
    if (!it.file || it.line === undefined) {
      const msg = `finding 缺少 file/line，已跳过: ${JSON.stringify(it).slice(0, 120)}`;
      if (strict) fail(msg);
      warnings.push(msg);
      continue;
    }
    const verdict = String(it.verdict || 'CONFIRMED').toUpperCase();
    if (!['CONFIRMED', 'PLAUSIBLE'].includes(verdict)) {
      const msg = `finding verdict 非法（${it.verdict}），已跳过: ${it.file}:${it.line}`;
      if (strict) fail(msg);
      warnings.push(msg);
      continue;
    }
    const severity = TIER_LABEL[it.severity] ? it.severity : 'red-line';
    // 去重：同一 file:line:rule 只保留一条（分批重复复核时会重复追加）
    const key = `${it.file}:${it.line}:${it.rule || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push({
      file: String(it.file),
      line: Number(it.line),
      rule: it.rule ? String(it.rule) : '—',
      verdict,
      severity,
      summary: String(it.summary || '（未填写问题描述）'),
      fix: it.fix ? String(it.fix) : '',
    });
  }
  return { findings, completedBatches, warnings };
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    fail(`${filePath} 解析失败: ${err.message}`);
  }
}

/**
 * 「只评审变更代码」的机械校验：finding 的行号必须落在 diff 的 **新增行** 上。
 *
 * 为什么必须在这里校验：模型在批次文件里看到的只有新增行（+ 少量上下文），但跨批
 * 汇总时它可能凭「文件整体印象」写出未变更行号（例如顺手报了文件里另一处老问题）。
 * 这类 finding 违反「只评审变更代码」约束，且 reviewer 无法在当前 PR 里定位到它。
 *
 * 判定依据来自 changes.json 的 files[].diff_hunks（含 new_start / 行类型），零额外读取。
 * 落在删除行或未变更行 → 标 out_of_scope，默认告警并从报告中剔除；
 * --keep-out-of-scope 可把它们保留为 nit 让评审人自行判断。
 */
function buildNewLineMap(payload) {
  if (!payload?.files) return null;
  const map = new Map(); // path -> { added:Set<number>, context:Set<number> }
  for (const f of payload.files) {
    if (!f.path || !f.diff_hunks?.length) continue;
    const added = new Set();
    const context = new Set();
    for (const hunk of f.diff_hunks) {
      let curr = hunk.new_start;
      for (const line of hunk.lines) {
        if (line.startsWith('+')) {
          added.add(curr);
          curr++;
        } else if (line.startsWith('-')) {
          // 删除行不占新文件行号
        } else if (line.startsWith('...')) {
          // 截断标记
        } else {
          context.add(curr);
          curr++;
        }
      }
    }
    map.set(f.path, { added, context });
  }
  return map;
}

/**
 * 校验 findings 的行号归属。返回 { kept, outOfScope }。
 *
 * 注意：文件不在 map 里（例如被 max_files 挤出、或 finding 报在被过滤文件上）时，
 * 不做剔除（没有证据就不判），只在告警里提示，避免误伤。
 */
function filterByChangedLines(findings, lineMap, warnings) {
  if (!lineMap || !lineMap.size) return { kept: findings, outOfScope: [] };
  const kept = [];
  const outOfScope = [];
  for (const f of findings) {
    const entry = lineMap.get(f.file);
    if (!entry) {
      warnings.push(`finding ${f.file}:${f.line} 的文件不在本次评审范围内（可能被 max_files/过滤跳过），未校验行号`);
      kept.push(f);
      continue;
    }
    if (entry.added.has(f.line)) {
      kept.push(f);
      continue;
    }
    const where = entry.context.has(f.line) ? '未变更的上下文行' : '不是本次新增的行';
    outOfScope.push({ ...f, reason: where });
  }
  return { kept, outOfScope };
}

// ─── 判定（与 config/conclusion-rules.yaml 对齐）──────────────────────

function decide(findings) {
  const confirmedRed = findings.filter((f) => f.severity === 'red-line' && f.verdict === 'CONFIRMED');
  const plausibleRed = findings.filter((f) => f.severity === 'red-line' && f.verdict === 'PLAUSIBLE');
  const problems = findings.filter((f) => f.severity !== 'red-line');

  if (confirmedRed.length) {
    return {
      id: 'block',
      merge_suggestion: '不建议合并',
      one_line: `发现 ${confirmedRed.length} 条确认红线问题，必须修复后重新评审`,
      action: '必须修复全部 CONFIRMED 红线问题后重新评审',
      rating: confirmedRed.length >= 3 ? '⭐ 不合格' : '⭐⭐ 需改进',
    };
  }
  if (plausibleRed.length || problems.length) {
    const n = plausibleRed.length + problems.length;
    return {
      id: 'fix-before-merge',
      merge_suggestion: '修复后合并',
      one_line: `无确认红线，存在 ${n} 条待修复问题，修复后可合并`,
      action: '修复疑似红线与一般问题后可合并',
      rating: '⭐⭐⭐ 合格',
    };
  }
  return {
    id: 'merge',
    merge_suggestion: '可合并',
    one_line: '本次变更未发现红线问题',
    action: '无阻断项，可合并',
    rating: '⭐⭐⭐⭐ 良好',
  };
}

// ─── 报告渲染（只填 5 个标记块）───────────────────────────────────────

function renderReport(ctx) {
  const { fields, findings, decision, batches, warnings } = ctx;
  const out = [];
  const push = (s = '') => out.push(s);

  const count = (sev, verdict) => findings.filter(
    (f) => f.severity === sev && (!verdict || f.verdict === verdict),
  ).length;

  // 1) report-header
  push('<!-- @code-review-skill:section begin id="report-header" version="0.3.1" -->');
  push('# 代码评审报告');
  push('');
  push(`- **时间：** ${fields.generated_at}`);
  push(`- **评审类型：** ${fields.review_type}`);
  push(`- **范围：** ${fields.scope}（${fields.file_count} 个文件${batches ? ` / ${batches} 个评审批次` : ''}）`);
  push('- **维度：** red-line');
  push('- **项目类型：** 业务代码');
  push('- **技能版本：** code-review-skill');
  push('');
  push('### 变更来源');
  push('');
  push('| 项目 | 内容 |');
  push('|------|------|');
  push(`| 采集模式 | ${fields.change_mode} |`);
  push(`| 评审范围 | ${fields.change_range} |`);
  push(`| 基准 | ${fields.base_ref} |`);
  push(`| 对比 | ${fields.head_ref} |`);
  push(`| merge-base | ${fields.merge_base} |`);
  push(`| MR 编号 | — |`);
  push(`| 源分支 | ${fields.source_branch} |`);
  push(`| 目标分支 | ${fields.target_branch} |`);
  push(`| 作者 | ${fields.author} |`);
  push(`| 评审人 | code-review-skill |`);
  push(`| 提交数量 | ${fields.commit_count} |`);
  push(`| 文件变更 | ${fields.file_changes} |`);
  push(`| 增删行数 | +${fields.total_additions} / -${fields.total_deletions} |`);
  push('<!-- @code-review-skill:section end id="report-header" -->');
  push('');

  // 2) conclusion
  push('<!-- @code-review-skill:section begin id="conclusion" -->');
  push('## 评审结论');
  push('');
  push(`> **一句话结论：** ${decision.one_line}`);
  push('>');
  push(`> **合并建议：** ${decision.merge_suggestion}　·　**总评：** ${decision.rating}`);
  push('>');
  push(`> ${decision.action}`);
  push('<!-- @code-review-skill:section end id="conclusion" -->');
  push('');

  // 3) summary
  push('<!-- @code-review-skill:section begin id="summary" -->');
  push('## 总结');
  push('');
  push('| 分级 | 数量 |');
  push('|------|------|');
  for (const tier of TIER_ORDER) push(`| ${TIER_LABEL[tier]} | ${count(tier)} |`);
  push('| 📚 learning | 0 |');
  push('| 🎉 praise | 0 |');
  push(`| **findings 总计** | ${findings.length} |`);
  push('');
  push(`- 红线问题：${count('red-line')} 条（CONFIRMED ${count('red-line', 'CONFIRMED')} / PLAUSIBLE ${count('red-line', 'PLAUSIBLE')}）`);
  push(`- verdict：CONFIRMED ${findings.filter((f) => f.verdict === 'CONFIRMED').length} | PLAUSIBLE ${findings.filter((f) => f.verdict === 'PLAUSIBLE').length}`);
  push('<!-- @code-review-skill:section end id="summary" -->');
  push('');

  // 4) problems（按 tier 分桶，每组用标题 + 位置 + 问题 + 建议 + fix）
  push('<!-- @code-review-skill:section begin id="problems" -->');
  push('## 问题与建议');
  push('');
  const groups = [
    ['red-line', '### 🔴 严重问题（必须修复）'],
    ['suggestion', '### 🟡 一般问题（建议修复）'],
    ['optimization', '### 💡 优化建议（可选）'],
    ['nit', '### 🟢 nit（非阻塞小改）'],
  ];
  for (const [tier, heading] of groups) {
    push(heading);
    push('');
    const list = findings.filter((f) => f.severity === tier);
    if (!list.length) {
      push('暂无 ✅');
      push('');
      continue;
    }
    list.forEach((f, i) => {
      const tag = f.verdict === 'PLAUSIBLE' ? '（PLAUSIBLE，未完全验证）' : '';
      push(`#### ${i + 1}. ${f.rule} ${f.summary}${tag}`);
      push(`- **位置：** \`${f.file}:${f.line}\``);
      push(`- **问题：** ${f.summary}`);
      push(`- **verdict：** ${f.verdict}`);
      if (f.fix) {
        push('- **建议：**');
        push('');
        push('```diff');
        push(f.fix);
        push('```');
      }
      push('');
    });
  }
  push('<!-- @code-review-skill:section end id="problems" -->');
  push('');

  // 5) action-plan
  push('<!-- @code-review-skill:section begin id="action-plan" -->');
  push('## 行动计划');
  push('');
  push('### 立即执行（合并前）');
  push('');
  const immediate = findings.filter((f) => f.severity === 'red-line' || f.severity === 'suggestion');
  if (!immediate.length) push('- [ ] 无阻断项');
  for (const f of immediate) push(`- [ ] 修复 \`${f.file}:${f.line}\` — ${f.rule} ${f.summary}`);
  push('');
  push('### 短期计划（合并后 1 周内）');
  push('');
  const shortTerm = findings.filter((f) => f.severity === 'optimization');
  if (!shortTerm.length) push('- [ ] 无');
  for (const f of shortTerm) push(`- [ ] ${f.file}:${f.line} — ${f.summary}`);
  push('');
  push('### 长期计划（后续迭代）');
  push('');
  const longTerm = findings.filter((f) => f.severity === 'nit');
  if (!longTerm.length) push('- [ ] 无');
  for (const f of longTerm) push(`- [ ] \`${f.file}:${f.line}\` — ${f.summary}`);
  push('<!-- @code-review-skill:section end id="action-plan" -->');
  push('');

  if (warnings.length) {
    push('<!-- 汇总告警（非报告内容，供排查） -->');
    for (const w of warnings) push(`<!-- ⚠ ${w} -->`);
    push('');
  }
  return `${out.join('\n')}\n`;
}

// ─── 主流程 ──────────────────────────────────────────────────────────

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(HELP); process.exit(EXIT_OK); }

  const cwd = path.resolve(opts.cwd);
  if (!fs.existsSync(cwd)) fail(`--cwd 目录不存在: ${cwd}`);

  const findingsPath = path.resolve(cwd, opts.findings || '.code-review/findings.jsonl');
  const changesPath = path.resolve(cwd, opts.changes || '.code-review/changes.json');
  const outPath = path.resolve(cwd, opts.out || '.code-review/report.md');

  if (!fs.existsSync(findingsPath)) {
    fail(
      `findings 不存在: ${path.relative(cwd, findingsPath)}\n`
      + '  → 评审阶段应逐批追加 findings（见各批次文件开头的数据格式说明）',
    );
  }

  const { findings: rawFindings, completedBatches, warnings } = readFindings(findingsPath, opts.strict);
  const payload = readJson(changesPath);

  // 「只评审变更代码」：finding 的 line 必须落在该文件的新增行上。
  // 依据是 changes.json 的 diff_hunks（采集器已算好），零额外读取、零 token。
  const lineMap = buildNewLineMap(payload);
  const { kept: findings, outOfScope } = filterByChangedLines(rawFindings, lineMap, warnings);
  const excludedRuleIds = Array.isArray(payload?.stats?.excluded_rules) ? payload.stats.excluded_rules : [];
  // 本次不判的红线（如不做类型层校验时的 RCR-12）若仍被模型报出来，同样剔除
  const skippedRuleFindings = excludedRuleIds.length
    ? findings.filter((f) => excludedRuleIds.includes(f.rule))
    : [];
  if (skippedRuleFindings.length) {
    for (const f of skippedRuleFindings) {
      warnings.push(`${f.file}:${f.line} 用了本次已排除的规则 ${f.rule}（本次不判类型层问题），已剔除`);
    }
  }
  const keptFindings = excludedRuleIds.length
    ? findings.filter((f) => !excludedRuleIds.includes(f.rule))
    : findings;

  // 报告头字段：优先 changes.json（采集器算好的），缺失时用最小兜底，绝不因为缺数据而失败
  const fields = payload?.stats
    ? {
      generated_at: payload.generated_at || new Date().toISOString(),
      review_type: 'red-line',
      scope: payload.range || '—',
      file_count: payload.stats.files_reviewable ?? 0,
      change_mode: payload.mode || '—',
      change_range: payload.range || '—',
      base_ref: payload.compare?.base
        ? `${payload.compare.base.ref}${payload.compare.base.sha ? ` (${payload.compare.base.sha.slice(0, 8)})` : ''}`
        : '—',
      head_ref: payload.compare?.head
        ? `${payload.compare.head.ref}${payload.compare.head.sha ? ` (${payload.compare.head.sha.slice(0, 8)})` : ''}`
        : '—',
      merge_base: payload.compare?.merge_base ? payload.compare.merge_base.slice(0, 8) : '—',
      source_branch: payload.compare?.head?.ref || '—',
      target_branch: payload.compare?.base?.ref || '—',
      author: [...new Set((payload.commits || []).map((c) => c.author).filter(Boolean))].join(', ') || '—',
      commit_count: (payload.commits || []).length,
      file_changes: summarizeFileChanges(payload.files || []),
      total_additions: payload.stats.additions ?? 0,
      total_deletions: payload.stats.deletions ?? 0,
    }
    : fallbackFields();

  // 批次完整性校验：批次数取决于 changes.json 里 packet 生成的批次文件数
  const batchCount = countBatchFiles(cwd);
  if (batchCount && completedBatches.length) {
    const missing = [];
    for (let i = 1; i <= batchCount; i++) if (!completedBatches.includes(i)) missing.push(i);
    if (missing.length) {
      const msg = `批次 ${missing.join(', ')} 没有完成标记（可能漏评或漏写 done 行）`;
      if (opts.requireAllBatches) fail(msg);
      warnings.push(msg);
    }
  }

  // out-of-scope 的 finding：默认剔除（违反「只评审变更代码」），
  // --keep-out-of-scope 时降为 nit 保留，供评审人自行判断
  const outOfScopeKept = opts.keepOutOfScope
    ? outOfScope.map((f) => ({
      ...f,
      severity: 'nit',
      summary: `【变更范围外·${f.reason}】${f.summary}`,
    }))
    : [];
  if (outOfScope.length && !opts.keepOutOfScope) {
    warnings.push(
      `${outOfScope.length} 条 finding 的行号不在变更范围内，已剔除（只评审变更代码）：`
      + outOfScope.slice(0, 5).map((f) => `${f.file}:${f.line}`).join(', ')
      + (outOfScope.length > 5 ? ' ...' : ''),
    );
  }
  const finalFindings = [...keptFindings, ...outOfScopeKept];

  const decision = decide(finalFindings);
  const report = renderReport({ fields, findings: finalFindings, decision, batches: batchCount, warnings });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, report, 'utf8');

  if (!opts.quiet) {
    const out = [];
    out.push('评审汇总完成');
    out.push('━'.repeat(50));
    out.push(`findings：${finalFindings.length} 条${batchCount ? `（来自 ${completedBatches.length}/${batchCount} 个批次）` : ''}`);
    for (const tier of TIER_ORDER) out.push(`  ${TIER_LABEL[tier]}：${finalFindings.filter((f) => f.severity === tier).length}`);
    out.push('');
    out.push(`一句话结论：${decision.one_line}`);
    out.push(`合并建议：${decision.merge_suggestion}　·　总评：${decision.rating}`);
    const red = finalFindings.filter((f) => f.severity === 'red-line');
    if (red.length) {
      out.push('');
      for (const f of red) {
        out.push(`🔴 [${f.rule}] ${f.file}:${f.line} - ${f.summary}${f.verdict === 'PLAUSIBLE' ? '（PLAUSIBLE）' : ''}`);
      }
    }
    if (warnings.length) {
      out.push('');
      for (const w of warnings) out.push(`⚠ ${w}`);
    }
    out.push('');
    out.push(`报告已落盘：${path.relative(cwd, outPath)}`);
    out.push('━'.repeat(50));
    process.stdout.write(`${out.join('\n')}\n`);
  }

    if (!finalFindings.length) {
    // 没 findings 也算一次有效评审（可能是真的没问题），但要生成报告让流程有终点
    process.stderr.write('[summarize-findings] findings 为空：已生成「未发现问题」报告\n');
    process.exit(EXIT_EMPTY);
  }
  process.exit(EXIT_OK);
}

function summarizeFileChanges(files) {
  const by = { added: 0, modified: 0, deleted: 0, renamed: 0 };
  for (const f of files) if (f.status in by) by[f.status]++;
  return `新增 ${by.added} / 修改 ${by.modified} / 删除 ${by.deleted} / 重命名 ${by.renamed}`;
}

function fallbackFields() {
  return {
    generated_at: new Date().toISOString(),
    review_type: 'red-line',
    scope: '（changes.json 缺失）',
    file_count: 0,
    change_mode: '—',
    change_range: '—',
    base_ref: '—',
    head_ref: '—',
    merge_base: '—',
    source_branch: '—',
    target_branch: '—',
    author: '—',
    commit_count: 0,
    file_changes: '—',
    total_additions: 0,
    total_deletions: 0,
  };
}

/** 从 .code-review/packets/ 数批次数（文件是唯一可靠来源） */
function countBatchFiles(cwd) {
  const dir = path.join(cwd, '.code-review', 'packets');
  if (!fs.existsSync(dir)) return 0;
  return fs.readdirSync(dir).filter((f) => /^batch-\d+\.md$/.test(f)).length;
}

try {
  main();
} catch (err) {
  process.stderr.write(`[summarize-findings] ${err.message}\n`);
  process.exit(EXIT_ERROR);
}
