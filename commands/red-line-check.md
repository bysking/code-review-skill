---
description: 业务代码红线评审 —— 采集两个分支/commit 的变更，只评审业务代码，输出红线报告
---

调用 code-review-skill 技能，按 `SKILL.md` 五步执行，**做完即停**。

> 路径解析：`~/.agents/skills/code-review-skill/` 优先，回退 `$(pwd)/.claude/skills/code-review-skill/`。
> spec-skill 探测：`~/.agents/skills/spec-skill/` 或 `$(pwd)/.claude/skills/spec-skill/`。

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
   - **采集器已过滤非业务代码**，不要自己再筛
   - 退出码：`0` 继续 ｜ `3` 无变更终止 ｜ `4` 有变更但无业务代码终止 ｜ `2` 报原因终止
   - 退出码 `0` 但提示「检测到依赖变更」：本次只有依赖文件变更，直接判 CR-29 后写报告

2. **读评审包**：`.code-review/review-packet.md`（不是 `changes.json`）
   - 已含技术栈、机械预筛命中点、逐文件新增行（带真实行号）
   - 一次读完；超 2000 行按 `offset` 分块

3. **加载规则**：读 `config/rule-index.md` 的对应技术栈章节（一行一条 🔴，约 44 行）
   - 技术栈直接用评审包给的，不再重判
   - 不加载 `anti-patterns.md`、不加载 🟡 条目

4. **评审**：A. 复核机械预筛命中点；B. 自行判需上下文类红线
   - 不整文件读、不遍历目录、不读变更外的文件
   - 不读锁文件内容、不读 `package.json` 依赖字段、不跑 `git log`
   - **`node_modules` 默认不碰**；确需确认第三方 API 签名时**先问用户**，同意后只读那一段 `.d.ts`
   - 额外读取上限 `max_extra_reads`(10) / `extra_read_lines`(200)

5. **输出**：按 `templates/report.md` 写 `report.md`，**只填** `report-header` / `conclusion` / `summary` / `problems` / `action-plan`。
   跳过 overview / positives / learning / file-analysis / dimensions / appendix。
   控制台打印结论 + 合并建议 + 命中清单。

## 不做

探索项目结构 / 评价架构 / 建议重构 / 评审依赖与锁文件内容 / 未经同意读 `node_modules` / 报告后追加分析。
