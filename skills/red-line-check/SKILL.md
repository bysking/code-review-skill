---
name: red-line-check
description: 业务代码红线评审。采集变更 → 读评审包 → 复核预筛命中 + 判需上下文条目 → 输出报告。不读 node_modules（除非确认类型定义且经用户同意），不分析锁文件，不做变更之外的任何事。
---

完整流程见技能根目录的 `SKILL.md`（本文件仅作子技能入口，内容不重复维护，避免两份定义漂移）。

## 触发

`/red-line-check`（claude）/ `$red-line-check`（codex），或自然语言「红线检查」「评审下这两个分支」。

## 五步

1. **采集** `node <技能目录>/scripts/collect-changes.mjs <参数> --review-packet`
   退出码 `3` 无变更终止 ｜ `4` 有变更但无业务代码终止 ｜ `2` 报原因终止 ｜ `0` 继续

2. **读评审包** `.code-review/review-packet.md`（已含技术栈 + 预筛命中 + 带行号的新增行）

3. **加载规则** `config/rule-index.md` 的对应技术栈章节（一行一条 🔴）

4. **评审** 复核机械预筛命中点 + 自行判需上下文类红线

5. **输出** 按 `templates/report.md` 写 `.code-review/report.md`，只填 5 个标记块

## 判定

| 情况 | verdict |
|------|---------|
| 能写出具体复现路径 | `CONFIRMED` |
| 疑似但读不到上下文 | `PLAUSIBLE`（写明「未验证：需读取 X」） |
| 无依据 | **丢弃，不报** |

合并建议：有 CONFIRMED 红线 → 不建议合并；仅 PLAUSIBLE → 修复后合并；无命中 → 可合并。

## CR-29

唯一需要看 `changes.json` 的红线。评审包首部已给结论（`依赖变更：xxx → lock 已/未同步`），只看文件名不问内容。
