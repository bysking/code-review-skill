# code-review-skill

业务代码红线评审。采集变更 → 读索引 → **逐批评审**（每批产出 findings）→ 汇总报告。

## 评审范围（三条硬约束）

| 约束 | 含义 |
|------|------|
| **只评审变更代码** | 只判 diff 的 `+` 新增行。上下文行仅供理解，不判不报；文件内未变更的代码一律不评审、不读取 |
| **跳过样式表** | `.css` / `.scss` / `.sass` / `.less` / `.styl` / `.pcss` 不评审（纯样式没有红线可判）。组件文件内的 `<style>` 段仍随 `.vue`/`.tsx` 评审（TCR-8 在那里判） |
| **不做类型层校验** | 不运行 `tsc`，类型安全类红线 **RCR-12**（`any` / `as` / `!` 非空断言）本次不判、机械预筛也不产出命中。运行时入参校验（BCR-1）不受影响 |

**其余排除**：依赖清单、锁文件、构建产物在采集阶段就被排除；**文档类变更（`.md` / `.txt` / `README` / `CHANGELOG` …）不评审，只作规划参考**（给出路径 + 章节大纲）。主打极致效率——不做清单之外的事。

### 约束落在哪里（不靠模型自觉）

| 约束 | 采集期 | 评审期 | 汇总期（机械校验） |
|------|-------|-------|------------------|
| 只评审变更代码 | 批次包只含 `+` 行 | 索引与批次开头都写明 | finding 的 `line` 不在新增行 → **剔除并告警** |
| 跳过样式表 | `isStyleFile` 直接剔进 `excluded[]` | 索引写明 | — |
| 不做类型层校验 | `excluded_rules: ["RCR-12"]` 剔除规则 + 屏蔽机械命中 | 索引/批次写「本次不判 RCR-12」 | 报出 RCR-12 → **剔除并告警** |
| 文档不评审 | 分流到 `docs[]`，不进 diff 预算 | 索引 `## 文档参考` 写明不产出 finding | — |

## 快速使用

| 场景 | claude | codex |
|------|--------|-------|
| 分支差异 | `/red-line-check master feat/x` | `$red-line-check master feat/x` |
| 指定 commit | `/red-line-check a1b2c3d` | `$red-line-check a1b2c3d` |
| 暂存区 | `/red-line-check --staged` | `$red-line-check --staged` |
| 当前工作区 | `/red-line-check` | `$red-line-check` |

> claude 也可用命名空间全名 `/code-review-skill:red-line-check`（与 spec-skill 的 commands 组织方式一致）。

## 为什么它快

| 环节 | 优化前 | 优化后 |
|------|-------|--------|
| 规则加载 | react 栈 4 个文件共 **1144 行 / 12k tokens** | 规则正文随**索引**下发（本栈 44 条，一次到位） |
| 变更喂给模型 | `changes.json` 6 千行，或按文件逐个 `node -e` 提取（N 次往返） | 索引 + **分批包**：每批 ≤16k tokens，一次读一批 |
| 单次上下文规模 | 一个包 20 文件 / 4000 行 → 2.2 万 token 一次性读完 | 每批 ~8 文件 / ~16k tokens，**峰值上下文只等于一批** |
| 找命中点 | 模型自己逐条比对 60 条红线 | 机械预筛已把 **39 条可机械判定**的红线标在行上（带 `file:line` + 复核指引） |
| 判技术栈 | 要读 `package.json` 依赖（且与"禁读"纪律矛盾） | 采集器用 `files[].language` **零读取**判定 |
| 写报告 | 模型回读全部文件手写 | `summarize-findings.mjs` 机械聚合（**零 token**） |
| 文档类变更 | 混在评审里，挤占预算还产生无意义 finding | 采集期分流为「规划参考」，**不进 diff 预算、不评审** |
| 样式表变更 | 混在批次里，只能产出美学意见 | 采集期直接剔除（**纯样式无红线可判**） |
| 类型层问题 | 要读类型定义、跑 tsc 才能确认，且极易误判 | 直接不判（`excluded_rules: ["RCR-12"]`），规则与命中都不下发 |
| 评审范围 | 可能顺手报未变更代码里的老问题 | 汇总期机械校验行号，**不在新增行上的 finding 直接剔除** |
| max_files 截断 | 字母序 → 留下 `.github/` `README`，丢掉 `src/` | 业务价值排序 → `src/**` 优先 + 新增行降序 |

### 一次大 PR 的 token 账（实测 60 文件 / 1.2 万行新增，ant-design-pro）

| 项 | 优化前 | 优化后 |
|----|-------|--------|
| 一次性读评审包 | 932KB ≈ **19 万 token** / 8350 行（须分 5 块读） | 索引 123 行 / **0.8 万 token** |
| 单批上下文 | — | 10 批 × ~50KB ≈ **每批 1.4 万 token** |
| stdout 重复打印整包 | +19 万 token | 只打摘要（`--print-packet` 才打正文） |
| 为填报告头读 `changes.json` | +11 万 token | 0（索引与汇总脚本都已给） |
| 再读 `rule-index.md` | +1.5 万 token（整文件 268 行） | 0（索引已给本栈条目） |
| 手写报告需回读批次 | +10 万 token | 0（汇总脚本聚合） |

**三个已修的根因**：① 旧 `CR-1` 正则漏掉引号前导，把 `'app.pwa.xxx.ok'`、i18n key 当深链取值——实测 ant-design-pro 18k 行命中 957 次（5.24%，占全部机械命中 94%），修复后 2 次（0.01%）；② 命中区**没有上限**，单条误报规则就能把包撑到 1MB（现在单规则 ≤40 处、单文件 ≤30 处）；③ 旧版一次性喂整包，上下文规模随 PR 线性膨胀（现在按文件分批，峰值恒定）。

## 执行流程

严格五步，做完即停：

```
1. 采集变更  →  2. 读索引  →  3. 逐批评审(写 findings)  →  4. 汇总报告  →  5. 控制台输出
```

### 1. 采集变更

```bash
node <技能目录>/scripts/collect-changes.mjs --base master --head feat/x --review-packet
```

采集器在采集阶段完成过滤，**非业务代码不进上下文**：

| 排除内容 | `excluded[].reason` |
|---------|---------------------|
| `package.json` / `pnpm-lock.yaml` / `yarn.lock` 等依赖清单 | `依赖清单/锁文件` |
| `node_modules` / `dist` / `build` / `coverage` | `第三方依赖` / `构建产物` |
| `.css` / `.scss` / `.less` / `.styl` 等样式表 | `样式表（不评审）` |
| 图片、音视频、PDF、字体 | `媒体/二进制资源` |
| `tsconfig` / `.eslintrc` / `.gitignore` | `工程配置` |

**文档类**（`.md` / `.markdown` / `.txt` / `.rst` / `.adoc`，以及 `README` / `CHANGELOG` / `LICENSE`）
不落进 `excluded[]`，而是分流到 `docs[]`：不进 `files[]`、不进批次、不占 diff 预算，
只抽最多 12 条章节标题供理解意图。`.mdx` **不算文档**（可能含真实 JSX 逻辑，照代码评审）。

**退出码必须区分清楚**（旧版把依赖-only 的 PR 当成"无变更"直接终止，导致 CR-29 永远扫不到）：

| 退出码 | 含义 | 下一步 |
|-------|------|--------|
| `0` | 有可评审内容 | 读评审包 |
| `0` + 「检测到依赖变更」 | 本次只有依赖文件变更 | 判 CR-29 后写报告 |
| `3` | 真的没有任何差异 | 终止 |
| `4` | 有变更但全是非业务代码 | 终止 |
| `2` | 参数/环境错误 | 报原因终止 |

### 2. 读索引

`.code-review/review-packet.md` 现在**只是索引**（约 100~150 行），包含：

- **技术栈**（零读取判定）+ 本栈规则文件清单
- **本次规则**：本栈全部 🔴 条目正文，已分组为「需人工判定 N 条」与「机械预筛已覆盖 N 条」
- **机械预筛命中一览**：规则 × 命中数 × 说明
- **评审批次表**：分了几批、每批文件数/新增行/命中、批次文件路径
- **文档参考**：文档类变更的路径 + 章节大纲（**不评审**，只看意图）
- **报告头字段** + **依赖变更结论**（CR-29 唯一数据来源）

### 3. 逐批评审（核心变更）

`.code-review/packets/batch-NN.md` 才是真正的评审内容，**一次只读一批**：

```
索引（123 行）
  ├─ packets/batch-01.md   3 文件 / 1410 行新增 / 命中 2 处   ← 读完 → 判 → 写 findings
  ├─ packets/batch-02.md   4 文件 / 1700 行新增 / 命中 8 处   ← 再读这一批
  ├─ ...
  └─ packets/batch-10.md
```

每批读完后**立即**把 findings 追加到 `.code-review/findings.jsonl`：

```json
{"file":"src/api/order.ts","line":88,"rule":"CR-12","verdict":"CONFIRMED","severity":"red-line","summary":"空 catch 吞掉异常","fix":"补上报后重抛"}
```

- `verdict`：`CONFIRMED`（能写出复现路径）/ `PLAUSIBLE`（疑似但读不到上下文）
- `severity`：`red-line` / `suggestion` / `optimization` / `nit`
- 误报**不写**；本批无问题也写一行 `{"batch":N,"done":true}`（汇总时校验是否漏评）

**两类红线，两种处理**：

- **A. 机械预筛已标出的命中点** — 逐条复核是否真命中，误报丢弃
- **B. 需上下文才判的红线**（21 条：竞态、鉴权、事务、受控一致性…）— 扫过本批新增行自行判断

批次切分由 `packet_batch_tokens`(16000) / `packet_batch_files`(8) 控制：单个超大文件独占一批（行号锚点不跨批），其余按「命中优先 + 业务价值」装箱。

### 4. 汇总

```bash
node <技能目录>/scripts/summarize-findings.mjs
```

机械聚合（**零 token**）：读 `findings.jsonl` + `changes.json` → 按 `templates/report.md` 的**五个标记块**写 `report.md`：

`report-header` / `conclusion` / `summary` / `problems` / `action-plan`（其余块跳过）。

> **不要手写 report.md**。逐批评审后模型不再持有全量上下文，手写必然要重读所有批次，等于把分批评审白做了。

汇总会做四项处理：

1. findings 去重（同 `file:line:rule`）
2. **行号校验**：finding 的 `line` 必须落在该文件的 `+` 新增行上（依据 `changes.json` 的 `diff_hunks`）。
   落在上下文行/未变更行 → **剔除并告警**（这条约束靠机械校验，不靠模型自觉）；`--keep-out-of-scope` 可降级为 nit 保留
3. **已排除规则校验**：报出 `excluded_rules` 里的规则（如 RCR-12）→ 剔除并告警
4. 批次完整性校验（缺 `{"batch":N,"done":true}`）+ 按 `config/conclusion-rules.yaml` 判合并建议

### 5. 控制台输出

打印汇总脚本的摘要：结论 + 合并建议 + 红线清单。**报告写完即结束。**

#### 合并建议判定（`config/conclusion-rules.yaml`）

| 条件 | 合并建议 |
|------|---------|
| 存在 CONFIRMED 红线 | 不建议合并 |
| 仅 PLAUSIBLE 红线 / 一般问题 | 修复后合并 |
| 无命中 | 可合并 |

## 明确不做的事

- ❌ 一次性读完所有批次文件（分批评审就是为避免这个）
- ❌ 手写 `report.md`（用汇总脚本，否则白做分批评审）
- ❌ **评审未变更的代码**（上下文行、同文件里的老问题）
- ❌ **评审样式表**（.css/.scss/.less…）、**文档类**（.md/.txt/README）、**类型层问题**（any/as/!）
- ❌ 探索项目结构、评价架构、建议重构
- ❌ 评审依赖清单 / 锁文件 / 构建产物 / 配置文件的差异（CR-29 例外：只看文件名同步）
- ❌ 未获用户同意时读 `node_modules`
- ❌ 报告写完后追加额外分析

## 采集器

也可脱离 AI 单独使用：

```bash
S=~/.agents/skills/code-review-skill/scripts/collect-changes.mjs

node $S --commit a1b2c3d                        # 单个 commit
node $S --commits a1b2c3d,def4567               # 多个 commit
node $S --base master --head feat/x             # 分支比较（默认三点）
node $S --range master...feat/x                 # 直接传 range
node $S --staged                                # 暂存区
node $S                                         # 工作区 vs HEAD

node $S --base master --head feat/x --review-packet    # 索引 + 分批包（推荐，默认已开）
node $S --base master --head feat/x --print-packet     # 同上 + 把索引正文打到 stdout
node $S --base master --head feat/x --no-packet-split  # 不分批，一个包读完（小 PR 才用）
node $S --base master --head feat/x --include-style-files   # 放行样式表（默认跳过）
node $S --base master --head feat/x --context-lines   # 包内保留上下文行（默认只给新增行）
node $S --base master --head feat/x --exclude-rules CR-30,RCR-12   # 本次额外不判的规则
node $S --base master --head feat/x --list-files       # 只看文件路径
node $S --base master --head feat/x --print-diff       # 完整 unified diff
node $S --base master --head feat/x --no-review-packet # 只产 changes.json
```

> `--review-packet` 现在**只落盘 + 打摘要**，正文需 `--print-packet` 才输出——避免同一份内容进上下文两次。

产物：

| 文件 | 用途 | 典型体积（60 文件 / 1.2 万新增行） |
|------|------|--------------------------------|
| `.code-review/review-packet.md` | **模型读这个**（索引 + 批次表） | 123 行 / 0.8 万 token |
| `.code-review/packets/batch-NN.md` | **逐批读这个**（每批独立评审单元） | 10 批，每批 100~1750 行 |
| `.code-review/findings.jsonl` | 模型逐批追加的评审结果 | 每行一个 JSON |
| `.code-review/report.md` | 汇总脚本产出（5 个标记块） | — |
| `.code-review/changes.json` | 结构化原始数据（CR-29、`excluded[]`、`overflow[]`、`docs[]`） | 563KB（**不读**） |

**文档类变更**（`.md` / `.markdown` / `.txt` / `.rst` / `.adoc`，以及 `README` / `CHANGELOG` / `LICENSE` 等）
不进 `files[]`、不进分批包、不占 diff 预算，只落在 `changes.json.docs[]` 与索引的 `## 文档参考` 段（路径 + 最多 12 条章节标题）。`.mdx` **不算文档**（可能含真实 JSX 逻辑，照代码评审）。

**三点 vs 两点**：`A...B`（默认）以 merge-base 为基准，只反映 B 侧真实新增；`A..B` 是两点全量差异。加 `--two-dot` 强制两点。

## 红线来源

| 文件 | 覆盖内容 | 是否加载 |
|------|---------|---------|
| `red-line.md` | 通用红线基线（CR-1~30）+ TS-JS 陷阱 + 架构配置 | 所有项目 |
| `frontend.md` | 前端专项（FCR-1~14，a11y / 工程卫生 / 前端安全） | 前端项目 |
| `backend.md` | 后端专项（BCR-1~13，事务/资源/并发/取消） | 后端项目 |
| `react.md` / `vue.md` | 框架专项（RCR-1~27 / VCR-1~12） | 二选一 |
| `team-conventions.md` / `backend-team-conventions.md` | 团队规范（TCR-1~11 / BTCR-1~7） | 按栈 |
| `anti-patterns.md` | 通用质量反模式（**全为 🟡**） | **不加载** |

共 **60 条 🔴**，其中 **39 条可机械预筛**、**21 条需上下文判断**（`node scripts/verify-coverage.mjs` 可随时校验覆盖率）。

## 脚本

| 脚本 | 用途 |
|------|------|
| `collect-changes.mjs` | 变更采集 + 非业务代码/文档过滤 + 分批评审包（索引 + `packets/`） |
| `summarize-findings.mjs` | 逐批 findings 汇总成 `report.md`（机械聚合，零 token） |
| `build-rule-index.mjs` | 从 `review-rules/*.md` 生成 `config/rule-index.{json,md}` |
| `verify-coverage.mjs` | 校验 60 条红线是否全部被（机械预筛 ∪ 需上下文清单）覆盖 |

规则文件改动后需要重跑：

```bash
node scripts/build-rule-index.mjs   # 重建索引
node scripts/build-rule-index.mjs --check   # 校验索引是否过期（CI 用，过期退出码 3）
node scripts/verify-coverage.mjs    # 校验覆盖率
```

汇总脚本也可单独用：

```bash
S=~/.agents/skills/code-review-skill/scripts/summarize-findings.mjs

node $S                                # 读 .code-review/findings.jsonl → 写 report.md
node $S --strict                       # findings 有非法 JSON 行时直接失败（默认告警跳过）
node $S --require-all-batches          # 批次缺 done 标记时视为错误（CI 用）
node $S --keep-out-of-scope            # 保留行号不在变更范围的 finding（降为 nit）
node $S --quiet                        # 不打印控制台摘要
```

## spec-skill 红线复用

运行时探测已安装的 `spec-skill`，命中则叠加（只读）：

- `constraints/red-lines.md` 中 `分级：🔴 红线` 的条目
- `constraints/team-rules/index.yaml` 中 `priority: red-line` 的规则

**未安装时本技能完全可用**，仅用自带 `review-rules/`。

## 配置

默认配置在 `config/code-review-default.json`。项目根目录可创建 `code-review.json` 覆盖：

```json
{
  "exclude": ["**/node_modules/**", "**/dist/**", "vendor/**"],
  "max_files": 30,
  "max_total_diff_lines": 6000,
  "packet_batch_tokens": 16000,
  "packet_batch_files": 8,
  "packet_split": true,
  "packet_max_hits_per_rule": 40,
  "packet_max_hits_per_file": 30,
  "doc_outline_lines": 12,
  "skip_style_files": true,
  "skip_type_check": true,
  "excluded_rules": ["RCR-12"],
  "review_changed_lines_only": true,
  "max_extra_reads": 10,
  "extra_read_lines": 200,
  "report_path": ".code-review/report.md"
}
```

> `packet_batch_tokens` / `packet_batch_files` 控制分批粒度（越小批次越多、单批上下文越小、往返越多）。
> `packet_max_hits_per_rule` / `packet_max_hits_per_file` 控制命中展示上限，防止单条误报规则把批次撑爆。
> `packet_split: false` 等价于 `--no-packet-split`（整包一次读完，只适合小 PR）。
> `doc_outline_lines` 控制每个文档文件抽取的章节标题条数（文档不评审，只作意图参考）。
> `skip_style_files` / `skip_type_check` 是三条硬约束的开关；`excluded_rules` 是「本次不判的红线 id」，
> 采集器会同时剔除规则正文与机械命中，汇总脚本会剔除违规报出的 finding。
> `review_changed_lines_only` 为 true 时只评审新增行（上下文行仅保留在 `changes.json` 供行号校验用）。

> 项目级 `exclude` 是**替换**语义（不与默认合并）。

## 安装

原始技能文件存放在 `~/.agents/skills/code-review-skill/`（真 symlink，不要用 macOS Alias）：

```bash
ln -sfn ~/Desktop/bc-projects/code-review-skill ~/.agents/skills/code-review-skill
ln -sfn ~/Desktop/bc-projects/code-review-skill ~/.claude/skills/code-review-skill
ln -sfn ~/Desktop/bc-projects/code-review-skill ~/.codex/skills/code-review-skill
ln -sfn ~/Desktop/bc-projects/code-review-skill/commands ~/.claude/commands/code-review-skill
ln -sfn ~/Desktop/bc-projects/code-review-skill/commands/red-line-check.md ~/.claude/commands/red-line-check.md
```

> ⚠ **不要用 Finder 拖出来的 alias**。macOS Alias 是普通文件（900B），POSIX 路径穿不过去：
> `ls ~/.agents/skills/code-review-skill/` 会报 `Not a directory`，脚本第一步就挂，技能也不会被发现。

## 故障排查

- **技能没被发现**：`ls -l ~/.agents/skills/code-review-skill` 必须是 `lrwxr-xr-x`（symlink），不能是 `-rw-r--r--`（alias）
- **采集失败**：确认在 git 仓库内、ref 可解析
- **退出码 3**：真无变更，正常终止
- **退出码 4**：变更是纯配置/文档/样式，无业务代码可评审
- **批次太多/太少**：调 `packet_batch_tokens` 与 `packet_batch_files`（批次多 = 往返多，批次少 = 单批上下文大）
- **汇总报「findings 不存在」**：评审阶段没有写 `findings.jsonl`，或写到了别处（路径应固定为 `.code-review/findings.jsonl`）
- **汇总报「批次 N 没有完成标记」**：该批漏评或漏写 `{"batch":N,"done":true}`；加 `--require-all-batches` 可让 CI 直接失败
- **汇总报「行号不在变更范围内」**：finding 报到了未变更的行。确认是误报就丢弃；确实想保留该意见加 `--keep-out-of-scope`
- **汇总报「用了已排除的规则」**：本次配置了 `excluded_rules`（如 RCR-12 类型层），却仍报了该规则；规则已剔除，无需处理
- **需要评审 CSS/类型层问题**：`--include-style-files` 放行样式表；`--exclude-rules ""` 或改 `config.excluded_rules` 恢复规则
- **规则没生效**：确认 `review-rules/` 存在，且 `config/rule-index.md` 未过期（`--check` 退出码 3 表示过期）
- **评审包太大**：调小 `--packet-budget-tokens` / `--packet-batch-tokens`，或缩小评审范围
- **报告未生成**：确认 `.code-review/` 可写
