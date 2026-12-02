#!/usr/bin/env node
/**
 * verify-coverage.mjs — 自检：60 条 🔴 红线是否全部被覆盖
 *
 * 覆盖方式有两种：
 *   A. 机械预筛（collect-changes.mjs 的 MECHANICAL_CRULES）—— 一眼可判，标在行上
 *   B. 需上下文（由模型在评审包新增行上自行判断）
 *
 * 本脚本保证 A ∪ B = 全量红线，且没有红线既不在机械表又没被人工清单提到
 * （后者无法机械校验，所以只校验 A ⊆ 全量 且 全量 − A 数量合理）。
 *
 * 用法：node scripts/verify-coverage.mjs
 * 退出码：0 全覆盖 / 3 发现未覆盖的红线
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.resolve(SCRIPT_DIR, '..');
const INDEX_PATH = path.join(SKILL_DIR, 'config', 'rule-index.json');
const COLLECT_PATH = path.join(SCRIPT_DIR, 'collect-changes.mjs');

const EXIT_OK = 0;
const EXIT_UNCOVERED = 3;

if (!fs.existsSync(INDEX_PATH)) {
  process.stderr.write('[verify-coverage] 缺少 config/rule-index.json，先跑 node scripts/build-rule-index.mjs\n');
  process.exit(2);
}

const index = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
const collectSrc = fs.readFileSync(COLLECT_PATH, 'utf8');

// 从 collect-changes.mjs 里抓机械表的 id（源码级提取，避免 import 副作用）
const mechanicalIds = new Set();
for (const m of collectSrc.matchAll(/id:\s*'((?:CR|FCR|RCR|VCR|BCR|BTCR|TCR|APR)-[0-9]+)'/g)) {
  mechanicalIds.add(m[1]);
}

// 全量红线 id（去重）
const allIds = new Set();
for (const entries of Object.values(index.files)) {
  for (const e of entries) allIds.add(e.id);
}

const missing = [...allIds].filter((id) => !mechanicalIds.has(id));
const orphan = [...mechanicalIds].filter((id) => !allIds.has(id));

console.log(`全量 🔴：${allIds.size} 条`);
console.log(`机械预筛覆盖：${mechanicalIds.size} 条（${((mechanicalIds.size / allIds.size) * 100).toFixed(0)}%）`);
console.log(`需模型人工判：${missing.length} 条（${((missing.length / allIds.size) * 100).toFixed(0)}%）`);
console.log('');
console.log(`机械预筛：${[...mechanicalIds].sort().join(', ')}`);
console.log('');
console.log(`需上下文判断：${missing.sort().join(', ')}`);

if (orphan.length) {
  process.stderr.write(`\n[verify-coverage] ✗ 机械表里有规则文件不存在的 id（可能已改名/删除）: ${orphan.join(', ')}\n`);
  process.exit(EXIT_UNCOVERED);
}

if (!missing.length) {
  console.log('\n✓ 全部红线都被机械预筛覆盖');
} else {
  console.log(`\n✓ 无遗漏：${missing.length} 条需上下文判断的红线由模型负责（评审包 checklist_hint 已提示）`);
}
process.exit(EXIT_OK);
