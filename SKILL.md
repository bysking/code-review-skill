---
name: code-review-skill
description: 业务代码红线评审。采集变更 → 读索引 → 逐批评审（每批产出 findings）→ 汇总报告。只评审变更新增行，跳过文档/CSS/依赖/锁文件，不做 TS 类型层校验。不读 node_modules（除非确认类型定义且经用户同意），不做变更之外的任何事。
---

## 触发

`/red-line-check`（claude）/ `$red-line-check`（codex），或自然语言「红线检查」「评审下这两个分支」「review 一下」。

> 路径解析：`~/.agents/skills/code-review-skill/` 优先，回退 `$(pwd)/.claude/skills/code-review-skill/`。
> 目标目录：当前 `pwd`，产物落盘 `<pwd>/.code-review/`。

## 评审范围（三条硬约束）

| 约束 | 含义 |
|------|------|
| **只评审变更代码** | 只判 diff 的 `+` 新增行。上下文行**仅供理解**，不判、不报；文件内未变更的代码一律不评审、不读取 |
| **跳过样式表** | `.css` / `.scss` / `.sass` / `.less` / `.styl` / `.pcss` 不是评审对象（纯样式没有红线可判）。组件文件内的 `<style>` 段仍随 `.vue`/`.tsx` 评审（TCR-8 在那里判） |
| **不做类型层校验** | 不运行 `tsc` / 任何类型检查；类型安全类红线 **RCR-12**（`any` / `as` / `!` 非空断言）本次**不判**、机械预筛也不产出命中。运行时入参校验（BCR-1）不受影响 |

> 文档类（`.md` / `.txt` / `README` / `CHANGELOG`）只作规划参考，不评审（见采集器分流）。
> 这三条约束已写在索引与每个批次文件开头的 `**本次评审约束**` 段里，无需自己推导。

## 执行

严格按这五步走，**做完即停**：

1. **采集** `node <技能目录>/scripts/collect-changes.mjs <参数> --review-packet`
   - 两个分支 → `--base <目标> --head <源>`
   - commit → `--commit <sha>`；多个 commit → `--commits <a>,<b>`；暂存区 → `--staged`
   - **采集器已过滤非业务代码、跳过样式表、把文档分流为「规划参考」**，不要自己再筛
   - 退出码见下表，**务必先判退出码再决定下一步**

   | 退出码 | 含义 | 下一步 |
   |-------|------|--------|
   | `0` | 有可评审内容 | 读索引继续 |
   | `0` + 「检测到依赖变更」提示 | 本次**只有依赖清单/锁文件**变更 | 无业务代码可评审，**只看 `dependency_change` 判 CR-29**，然后直接写报告 |
   | `3` | 真的没有任何文件差异 | 告知用户「无变更」并终止 |
   | `4` | 有变更，但全是非业务代码/样式/文档（且未动依赖） | 告知用户「无可评审业务代码」并终止 |
   | `2` | 参数/环境错误 | 报原因终止 |

   > ⚠ **不要把 `4` 当成 `3`。** 只改依赖的 PR 返回 `0` 而不是 `3`，就是为了让 CR-29 有机会判定。

2. **读索引** `.code-review/review-packet.md`（不是读 `changes.json`，也不是读 `rule-index.md`）
   - 索引已自给自足：技术栈（零读取判定）、本次规则正文 + 需人工判定清单、机械预筛命中一览、
     **评审批次表**、文档参考、报告头字段、依赖变更结论（CR-29）、**本次评审约束**
   - 索引很小（约 100~150 行）。它只告诉你**分了几批、每批是哪个文件**
   - `changes.json` 正常流程**不需要读**；只有包被截断/折叠需要补细节时才用 `node -e` 提取子字段
   - **行号锚点**：批次内每行新增代码已带 `+<行号>|` 前缀，finding 的 `line` 必须取这个号

3. **逐批评审**（核心：**一次只读一批，读完评完再下一批**）
   - 按索引的批次表，**一次读一个** `.code-review/packets/batch-NN.md`（绝不并发读多批）
   - 每批评完**立即**把 findings 追加到 `.code-review/findings.jsonl`（每行一个 JSON）：
     ```json
     {"file":"src/api/order.ts","line":88,"rule":"CR-12","verdict":"CONFIRMED","severity":"red-line","summary":"空 catch 吞掉异常","fix":"补上报后重抛"}
     ```
     字段：`file` / `line` / `rule` / `verdict`(`CONFIRMED`\|`PLAUSIBLE`) / `severity`(`red-line`\|`suggestion`\|`optimization`\|`nit`) /
     `summary` / `fix`（可空）。**误报不写**。本批无问题时也写一行 `{"batch":N,"done":true}` 表示已评完。
   - 两类红线，两种处理：
     - **A. 机械预筛已标出的命中点** — 逐条复核「是否真命中」，命中就带 `CONFIRMED`/`PLAUSIBLE`，误报直接丢弃
       - 命中数**不等于**违规数。单条规则最多展示 40 处、单文件 30 处，超限已折叠；某规则数量异常多时按数量判优先级即可
     - **B. 「需人工判定的红线」清单**（竞态、鉴权、事务边界、受控一致性、性能等）— 扫过本批新增行自行判断
   - **`line` 必须是本批出现的新增行号**：汇总时机械校验，落在上下文行/未变更行的 finding 会被剔除
   - **不整文件读、不遍历目录、不读变更外的文件**；不报未变更代码里的老问题
   - **不读锁文件内容、不读 `package.json` 依赖字段、不跑 `git log`**
   - **`node_modules` 默认不碰**；确需确认第三方 API 签名时，**先问用户**「需要读 `node_modules/<pkg>` 的 `.d.ts` 确认 XXX，是否允许？」，同意后只读那一段签名
   - 额外读取上限 `max_extra_reads`(10) 次 / 单次 `extra_read_lines`(200) 行
   - 批次的文件数 / token 上限由 `packet_batch_files`(8) / `packet_batch_tokens`(16000) 控制；
     `--no-packet-split` 可退回「一个包一次读完」的老路径

4. **汇总** `node <技能目录>/scripts/summarize-findings.mjs`
   - 纯机械聚合（零 token）：读 `findings.jsonl` + `changes.json`，按 `templates/report.md` 的
     五个标记块（`report-header` / `conclusion` / `summary` / `problems` / `action-plan`）写 `.code-review/report.md`
   - 结论与合并建议按 `config/conclusion-rules.yaml` 判定（CONFIRMED 红线 → 不建议合并）
   - **不要自己手写 report.md**：逐批评审后模型不再持有全量上下文，手写必然要重读所有批次
   - 会做三项校验并告警：① 批次完整性（缺 `{"batch":N,"done":true}`）② 行号落在新增行（否则剔除）
     ③ 用到了本次已排除的规则（如 RCR-12 → 剔除）

5. **输出** 控制台打印 `summarize-findings.mjs` 的摘要（结论 + 合并建议 + 红线清单）
   - **报告写完即结束**，不追加额外分析

## 明确不做的事（这些都会让评审变慢）

- ❌ 重复读取：`changes.json`（索引已含报告头字段）、`config/rule-index.md`（索引已含规则）
- ❌ 一次性读完所有批次文件（分批评审就是为避免这个）
- ❌ 手写 `report.md`（用汇总脚本，别为了写报告重读批次）
- ❌ **评审未变更的代码**（上下文行、同文件里的老问题）
- ❌ **评审样式表**（.css/.scss/.less…）、**文档类**（.md/.txt/README）、**类型层问题**（any/as/!）
- ❌ 探索项目结构、评价架构、建议重构
- ❌ 评审依赖清单 / 锁文件 / 构建产物 / 配置文件的差异（**CR-29 例外**：只看文件名同步，不看内容）
- ❌ 读取 `node_modules`（未获用户同意时）

## 判定

| 情况               | verdict                                 |
| ------------------ | --------------------------------------- |
| 能写出具体复现路径 | `CONFIRMED`                             |
| 疑似但读不到上下文 | `PLAUSIBLE`（写明「未验证：需读取 X」） |
| 无依据             | **丢弃，不报**                          |

合并建议：有 CONFIRMED 红线 → 不建议合并；仅 PLAUSIBLE → 修复后合并；无命中 → 可合并。

### CR-29 专项（唯一需要看 `changes.json` 的红线）

依赖变更是否同步 lock，**只看文件名，不读内容**。索引首部已给出结论：

- `依赖变更：package.json → lock 已同步（pnpm-lock.yaml）` → CR-29 通过
- `依赖变更：package.json → lock **未同步**，CR-29 命中` → 报 CONFIRMED 红线
- 没有「依赖变更」这一行 → 本次未动依赖，**CR-29 不参与判定，不报**

## 控制台输出

```
变更采集完成
文件：可评审 12 / 变更 17（另有 5 个文档类仅供参考）· +2378 -50 · 提交 8
评审包已落盘：.code-review/review-packet.md（10 个批次见同目录 packets/）

评审汇总完成
findings：4 条（来自 10/10 个批次）
  🔴 红线：1　🟡 建议：3
一句话结论：发现 1 条确认红线问题，必须修复后重新评审
合并建议：不建议合并　·　总评：⭐⭐
🔴 [CR-12] src/api/order.ts:88 - 空 catch 吞掉异常
⚠ 1 条 finding 的行号不在变更范围内，已剔除（只评审变更代码）：src/api/order.ts:12
报告已落盘：.code-review/report.md
```
