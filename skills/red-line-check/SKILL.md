---
name: red-line-check
description: 业务代码红线评审。采集变更 → 读索引 → 逐批评审并追加 findings → 汇总报告。只评审变更新增行，跳过文档/CSS/依赖，不做 TS 类型层校验。不读 node_modules（除非确认类型定义且经用户同意），不做变更之外的任何事。
---

完整流程见技能根目录的 `SKILL.md`（本文件仅作子技能入口，内容不重复维护，避免两份定义漂移）。

## 触发

`/red-line-check`（claude）/ `$red-line-check`（codex），或自然语言「红线检查」「评审下这两个分支」。

## 三条硬约束

1. **只评审变更代码**：只判 `+` 新增行；上下文行不判不报；未变更代码不评审、不读取
2. **跳过样式表**：`.css`/`.scss`/`.sass`/`.less`/`.styl`/`.pcss` 不评审（采集器已剔除）
3. **不做类型层校验**：不跑 `tsc`，不判 RCR-12（`any` / `as` / `!`）

文档类（`.md` / `.txt` / `README` / `CHANGELOG`）只作规划参考，不评审。

## 五步

1. **采集** `node <技能目录>/scripts/collect-changes.mjs <参数> --review-packet`
   退出码 `3` 无变更终止 ｜ `4` 有变更但无业务代码终止 ｜ `2` 报原因终止 ｜ `0` 继续
   采集器已过滤非业务代码、跳过样式表、把文档分流为规划参考。

2. **读索引** `.code-review/review-packet.md`（约 100~150 行：技术栈 + 本次规则 + 需人工判定清单 + 预筛命中一览 + **评审批次表** + **本次评审约束** + 文档参考 + 报告头字段）

3. **逐批评审** 一次读一个 `.code-review/packets/batch-NN.md`，评完再把 findings 追加到 `.code-review/findings.jsonl`
   - **绝不一次性读完所有批次**
   - `line` 必须是本批新增行号（汇总时机械校验，落在上下文行会被剔除）
   - 复核机械预筛命中点（命中数≠违规数，超限已折叠）+ 按「需人工判定的红线」清单扫本批新增行
   - 误报不写；本批无问题写 `{"batch":N,"done":true}`

4. **汇总** `node <技能目录>/scripts/summarize-findings.mjs` —— 机械聚合写 `report.md`，不要手写

5. **输出** 控制台打印汇总摘要（结论 + 合并建议 + 红线清单）

## findings 行格式

```json
{"file":"src/api/order.ts","line":88,"rule":"CR-12","verdict":"CONFIRMED","severity":"red-line","summary":"空 catch 吞掉异常","fix":"补上报后重抛"}
```

`verdict`：`CONFIRMED`（能写出复现路径）｜`PLAUSIBLE`（疑似但读不到上下文，写明「未验证：需读取 X」）｜无依据则丢弃不写。
`severity`：`red-line` / `suggestion` / `optimization` / `nit`。

合并建议：有 CONFIRMED 红线 → 不建议合并；仅 PLAUSIBLE → 修复后合并；无命中 → 可合并。

## CR-29

唯一需要看 `changes.json` 的红线。索引首部已给结论（`依赖变更：xxx → lock 已/未同步`），只看文件名不看内容。

## 可调开关

`--exclude-rules <ids>` 额外不判的规则 ｜ `--include-style-files` 放行样式表 ｜ `--context-lines` 包内保留上下文行 ｜ `--no-packet-split` 不分批。
