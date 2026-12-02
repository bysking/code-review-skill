---
name: code-review-skill
description: 业务代码红线评审。采集变更 → 读评审包 → 只复核机械预筛 + 需判条目 → 输出报告。不读 node_modules（除非确认类型定义且经用户同意），不分析锁文件，不做变更之外的任何事。
---

## 触发

`/red-line-check`（claude）/ `$red-line-check`（codex），或自然语言「红线检查」「评审下这两个分支」「review 一下」。

> 路径解析：`~/.agents/skills/code-review-skill/` 优先，回退 `$(pwd)/.claude/skills/code-review-skill/`。
> 目标目录：当前 `pwd`，报告落盘 `<pwd>/.code-review/report.md`。

## 执行

严格按这五步走，**做完即停**：

1. **采集** `node <技能目录>/scripts/collect-changes.mjs <参数> --review-packet`
   - 两个分支 → `--base <目标> --head <源>`
   - commit → `--commit <sha>`；多个 commit → `--commits <a>,<b>`；暂存区 → `--staged`
   - **采集器已过滤非业务代码**（依赖清单/锁文件/构建产物/媒体/工程配置），不要自己再筛
   - 退出码见下表，**务必先判退出码再决定下一步**

   | 退出码 | 含义 | 下一步 |
   |-------|------|--------|
   | `0` | 有可评审内容 | 读评审包继续 |
   | `0` + 「检测到依赖变更」提示 | 本次**只有依赖清单/锁文件**变更 | 无业务代码可评审，**只看 `dependency_change` 判 CR-29**，然后直接写报告 |
   | `3` | 真的没有任何文件差异 | 告知用户「无变更」并终止 |
   | `4` | 有变更，但全是非业务代码（且未动依赖） | 告知用户「无可评审业务代码」并终止 |
   | `2` | 参数/环境错误 | 报原因终止 |

   > ⚠ **不要把 `4` 当成 `3`。** 只改依赖的 PR 返回 `0` 而不是 `3`，就是为了让 CR-29 有机会判定。

2. **读评审包**（不是读 `changes.json`）
   - `.code-review/review-packet.md` 已含：技术栈（零读取判定）、规则文件清单、**机械预筛命中点**（带 `file:line` + 复核指引 + 命中代码）、**逐文件新增行**（带真实行号）
   - 一次 `read_file` 读完；超过 2000 行时按 `offset` 分 2~3 块读，**不要按文件逐个提取**
   - `changes.json` 只在需要 `excluded[]` / `overflow[]` 细节时才看，且用 `node -e` 提取，不要整份读
   - **行号锚点**：评审包中每行新增代码已带 `+<行号>|` 前缀，finding 的 `line` 必须取这个号

3. **加载规则**：读 `config/rule-index.md` 中对应技术栈的唯一章节
   - 评审包首行已给出 `技术栈：xxx`，直接用，**不要再判一次**
   - 规则来源 = `config/rule-index.md` 的该技术栈章节（**一行一条 🔴，约 44 行**）
   - 只有当某条规则的判定需要看完整措辞或示例时，才按需打开 `review-rules/<file>.md` 的对应条目
   - **不加载** `anti-patterns.md`（其唯一红线 APR-8 已迁为 CR-30）、不加载 🟡 条目
   - spec-skill 存在则叠加其 🔴 条目

4. **评审**——两类红线，两种处理方式
   - **A. 机械预筛已标出的命中点**：逐条复核「是否真命中」，命中就带 `CONFIRMED`/`PLAUSIBLE`，误报直接丢弃
   - **B. 需读懂上下文才判的红线**（竞态、鉴权、事务边界、受控一致性、性能等）：扫过评审包里的新增行自行判断
   - 只评审增删行所在的变更，**不整文件读、不遍历目录、不读变更外的文件**
   - **不读锁文件内容、不读 `package.json` 依赖字段、不跑 `git log`**
   - **`node_modules` 默认不碰**；确需确认第三方 API 签名时，**先问用户**「需要读 `node_modules/<pkg>` 的 `.d.ts` 确认 XXX，是否允许？」，同意后只读那一段签名
   - 额外读取上限 `max_extra_reads`(10) 次 / 单次 `extra_read_lines`(200) 行

5. **输出** 按 `templates/report.md` 写 `report.md`
   - **只填** `report-header` / `conclusion` / `summary` / `problems` / `action-plan`
   - 跳过 overview / positives / learning / file-analysis / dimensions / appendix
   - 控制台打印：结论 + 合并建议 + 命中清单

## 明确不做的事

- ❌ 探索项目结构、评价架构、建议重构
- ❌ 评审依赖清单 / 锁文件 / 构建产物 / 配置文件的差异（**CR-29 例外**：只看文件名同步，不看内容）
- ❌ 读取 `node_modules`（未获用户同意时）
- ❌ 报告写完后追加额外分析

## 判定

| 情况               | verdict                                 |
| ------------------ | --------------------------------------- |
| 能写出具体复现路径 | `CONFIRMED`                             |
| 疑似但读不到上下文 | `PLAUSIBLE`（写明「未验证：需读取 X」） |
| 无依据             | **丢弃，不报**                          |

合并建议：有 CONFIRMED 红线 → 不建议合并；仅 PLAUSIBLE → 修复后合并；无命中 → 可合并。

### CR-29 专项（唯一需要看 `changes.json` 的红线）

依赖变更是否同步 lock，**只看文件名，不读内容**。评审包首部已给出结论：

- `依赖变更：package.json → lock 已同步（pnpm-lock.yaml）` → CR-29 通过
- `依赖变更：package.json → lock **未同步**，CR-29 命中` → 报 CONFIRMED 红线
- 没有「依赖变更」这一行 → 本次未动依赖，**CR-29 不参与判定，不报**

## 控制台输出

```
红线评审：master...feat/x｜12 个文件（已排除 5 个非业务文件）
技术栈：react｜规则：red-line + frontend + react + team-conventions
评审包：11 个文件 / 2378 行新增 / 机械预筛命中 19 处 / 4 个文件因预算折叠

一句话结论：发现 1 条确认红线，必须修复
合并建议：不建议合并　·　总评：⭐⭐

🔴 [CR-12] src/api/order.ts:88 - 空 catch 吞掉异常
🟡 [CR-18] src/db/query.ts:19 - catch-all 吞掉所有错误（PLAUSIBLE，未验证错误类型）

报告已落盘：.code-review/report.md
```
