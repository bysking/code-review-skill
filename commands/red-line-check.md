---
description: 业务代码红线评审 —— 采集两个分支/commit 的变更，只评审变更新增行（跳过文档/CSS/依赖），分批评审后汇总报告
---

调用 code-review-skill 技能，按 `SKILL.md` 五步执行，**做完即停**。

> 路径解析：`~/.agents/skills/code-review-skill/` 优先，回退 `$(pwd)/.claude/skills/code-review-skill/`。
> spec-skill 探测：`~/.agents/skills/spec-skill/` 或 `$(pwd)/.claude/skills/spec-skill/`。

## 本次评审约束（三条硬约束）

1. **只评审变更代码**：只判 diff 的 `+` 新增行。上下文行仅供理解，不判不报；文件内未变更代码不评审。
2. **跳过样式表**：`.css`/`.scss`/`.sass`/`.less`/`.styl`/`.pcss` 不评审（采集器已剔除）。组件内 `<style>` 随 `.vue` 评审。
3. **不做类型层校验**：不跑 `tsc`，不判 **RCR-12**（`any` / `as` / `!` 非空断言）。

## 参数

| 用户传入 | 采集参数 |
|---------|---------|
| 两个分支（如 `master feat/x`、`master...feat/x`） | `--base <目标> --head <源>` |
| commit id | `--commit <sha>` |
| 多个 commit | `--commits <a>,<b>` |
| 暂存区 | `--staged` |
| 未指定 | 无参数（工作区 vs HEAD） |

> 「A 合并到 B」→ base 是目标分支 B，head 是源分支 A。

## 执行

1. **采集**：`node <技能目录>/scripts/collect-changes.mjs <参数> --review-packet`
   - **采集器已过滤非业务代码、跳过样式表、文档分流为「规划参考」**，不要自己再筛
   - 退出码：`0` 继续 ｜ `3` 无变更终止 ｜ `4` 有变更但无业务代码终止 ｜ `2` 报原因终止
   - 退出码 `0` 但提示「检测到依赖变更」：本次只有依赖文件变更，直接判 CR-29 后写报告

2. **读索引**：`.code-review/review-packet.md`（不是 `changes.json`）
   - 索引很小：技术栈、本次规则正文 + 需人工判定清单、机械预筛命中一览、**评审批次表**、**本次评审约束**、文档参考、报告头字段、依赖结论
   - `changes.json` 正常流程不需要读

3. **逐批评审**：按索引的批次表**一次读一个** `.code-review/packets/batch-NN.md`，评完再读下一批
   - **不要一次性读完所有批次**（分批评审就是为了避免这个）
   - 每批评完立即追加 findings 到 `.code-review/findings.jsonl`（每行一个 JSON，误报不写）：
     `{"file":"...","line":N,"rule":"CR-x","verdict":"CONFIRMED|PLAUSIBLE","severity":"red-line","summary":"...","fix":"..."}`
   - `line` 必须是本批出现的**新增行号**（汇总时机械校验，落在上下文行会被剔除）
   - 本批无问题也写一行 `{"batch":N,"done":true}`
   - A. 复核机械预筛命中点（命中数≠违规数，超限已折叠）；B. 按「需人工判定的红线」清单扫本批新增行
   - **只报本批新增行上的问题**；不报未变更代码、不评审 CSS/文档/类型层问题
   - 不整文件读、不遍历目录、不读变更外的文件
   - 不读锁文件内容、不读 `package.json` 依赖字段、不跑 `git log`
   - **`node_modules` 默认不碰**；确需确认第三方 API 签名时**先问用户**，同意后只读那一段 `.d.ts`
   - 额外读取上限 `max_extra_reads`(10) / `extra_read_lines`(200)

4. **汇总**：`node <技能目录>/scripts/summarize-findings.mjs`
   - 机械聚合（零 token），按 `templates/report.md` 的五个标记块写 `.code-review/report.md`
   - **不要手写 report.md**（手写必然要重读所有批次，等于白做分批评审）
   - 三项校验会告警：批次完整性、行号是否在变更范围内、是否用了已排除的规则

5. **输出**：控制台打印汇总脚本的摘要（结论 + 合并建议 + 红线清单）

## 不做

探索项目结构 / 评价架构 / 建议重构 / 评审未变更代码 / 评审样式表与文档 / 判类型层问题 / 评审依赖与锁文件内容 / 未经同意读 `node_modules` / 报告后追加分析。

## 可调开关

`--exclude-rules <ids>` 本次额外不判的规则 ｜ `--include-style-files` 放行样式表 ｜ `--context-lines` 包内保留上下文行 ｜ `--no-packet-split` 不分批。
