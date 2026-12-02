<!-- @code-review-skill:section begin id="report-header" version="0.3.1" -->
# 代码评审报告

- **时间：** {{generated_at}}
- **评审类型：** {{review_type}}
- **范围：** {{scope}}（{{file_count}} 个文件）
- **维度：** {{dimensions}}
- **项目类型：** {{project_type}}
- **技能版本：** code-review-skill {{skill_version}}

### 变更来源

| 项目 | 内容 |
|------|------|
| 采集模式 | {{change_mode}} |
| 评审范围 | {{change_range}} |
| 基准 | {{base_ref}} |
| 对比 | {{head_ref}} |
| merge-base | {{merge_base}} |
| MR 编号 | {{mr_id}} |
| 源分支 | {{source_branch}} |
| 目标分支 | {{target_branch}} |
| 作者 | {{author}} |
| 评审人 | {{reviewer}} |
| 提交数量 | {{commit_count}} |
| 文件变更 | {{file_changes}} |
| 增删行数 | +{{total_additions}} / -{{total_deletions}} |
<!-- @code-review-skill:section end id="report-header" -->

<!-- @code-review-skill:section begin id="conclusion" -->
## 评审结论

> **一句话结论：** {{one_line_conclusion}}
>
> **合并建议：** {{merge_suggestion}}　·　**总评：** {{overall_rating}}
>
> {{conclusion_action}}
<!-- @code-review-skill:section end id="conclusion" -->

<!-- @code-review-skill:section begin id="overview" -->
## 变更概述

### 主要功能

{{main_features}}

### 业务价值

{{business_value}}

### 影响范围

{{impact_scope}}
<!-- @code-review-skill:section end id="overview" -->

<!-- @code-review-skill:section begin id="summary" -->
## 总结

| 分级 | 数量 |
|------|------|
| 🔴 红线（必须修复） | {{red_line_count}} |
| 🟡 建议（一般问题） | {{suggestion_count}} |
| 💡 优化（可选） | {{optimization_count}} |
| 🟢 nit（非阻塞小改） | {{nit_count}} |
| 📚 learning（教育标注） | {{learning_count}} |
| 🎉 praise（表扬） | {{praise_count}} |
| **findings 总计** | {{total_findings}} |

- 红线通过：{{red_line_pass}}/{{red_line_total}}
- verdict：CONFIRMED {{confirmed_count}} | PLAUSIBLE {{plausible_count}}
<!-- @code-review-skill:section end id="summary" -->

<!-- @code-review-skill:section begin id="positives" -->
## 优点

{{#each positives}}
- 🎉 {{this}}
{{/each}}
<!-- @code-review-skill:section end id="positives" -->

<!-- @code-review-skill:section begin id="learning" -->
## 学习笔记

> 教育性标注，无需改动，分享背景与原理。

{{#each learning_notes}}
- 📚 {{this}}
{{/each}}
<!-- @code-review-skill:section end id="learning" -->

<!-- @code-review-skill:section begin id="file-analysis" -->
## 逐文件分析

| 文件 | 类型 | 行数 | 评价 |
|------|------|------|------|
{{#each files}}
| `{{this.file}}` | {{this.type}} | {{this.lines}} | {{this.evaluation}} |
{{/each}}
<!-- @code-review-skill:section end id="file-analysis" -->

<!-- @code-review-skill:section begin id="dimensions" -->
## 详情（按维度）

{{#each dimensions}}
### {{this.emoji}} {{this.name}}（{{this.id}}）

{{#if this.findings.length}}
{{#each this.findings}}
- **{{this.verdict}}** `{{this.file}}:{{this.line}}` - {{this.summary}}
  - 分级：{{this.severity_tier}}
  - 复现：{{this.failure_scenario}}
  - 修复建议：
    ```diff
    {{this.fix_suggestion}}
    ```
{{/each}}
{{else}}
✅ 未发现问题
{{/if}}

{{/each}}
<!-- @code-review-skill:section end id="dimensions" -->

<!-- @code-review-skill:section begin id="problems" -->
## 问题与建议

### 🔴 严重问题（必须修复）

{{#each problems.red_line}}
#### {{@index}}. {{this.title}}
- **位置：** `{{this.file}}:{{this.line}}`
- **问题：** {{this.problem}}
- **建议：** {{this.suggestion}}

```diff
{{this.fix}}
```

{{/each}}
{{^problems.red_line}}
暂无严重问题 ✅
{{/problems.red_line}}

### 🟡 一般问题（建议修复）

{{#each problems.suggestion}}
#### {{@index}}. {{this.title}}
- **位置：** `{{this.file}}:{{this.line}}`
- **问题：** {{this.problem}}
- **建议：** {{this.suggestion}}

```diff
{{this.fix}}
```

{{/each}}
{{^problems.suggestion}}
暂无一般问题 ✅
{{/problems.suggestion}}

### 💡 优化建议（可选）

{{#each problems.optimization}}
#### {{@index}}. {{this.title}}
- **建议：** {{this.suggestion}}
- **优先级：** {{this.priority}}

{{/each}}
{{^problems.optimization}}
暂无优化建议 ✅
{{/problems.optimization}}

### 🟢 nit（非阻塞小改）

{{#each problems.nit}}
- `{{this.file}}:{{this.line}}` - {{this.summary}}
{{/each}}
{{^problems.nit}}
暂无 nit ✅
{{/problems.nit}}
<!-- @code-review-skill:section end id="problems" -->

<!-- @code-review-skill:section begin id="action-plan" -->
## 行动计划

### 立即执行（合并前）

{{#each action_plan.immediate}}
- [ ] {{this}}
{{/each}}

### 短期计划（合并后 1 周内）

{{#each action_plan.short_term}}
- [ ] {{this}}
{{/each}}

### 长期计划（后续迭代）

{{#each action_plan.long_term}}
- [ ] {{this}}
{{/each}}
<!-- @code-review-skill:section end id="action-plan" -->

<!-- @code-review-skill:section begin id="appendix" -->
## 附录

### 文件清单

- **新增（{{appendix.new_files_count}}）：** {{appendix.new_files}}
- **修改（{{appendix.modified_files_count}}）：** {{appendix.modified_files}}
- **删除（{{appendix.deleted_files_count}}）：** {{appendix.deleted_files}}
- **重命名（{{appendix.renamed_files_count}}）：** {{appendix.renamed_files}}

### 关键技术点

{{appendix.tech_points}}

### 采集限制说明

> 以下文件/提示来自变更采集器，未纳入本次评审范围。

{{#each appendix.collect_warnings}}
- ⚠ {{this}}
{{/each}}

{{#each appendix.excluded}}
- 排除 `{{this.path}}`（{{this.reason}}）
{{/each}}

{{#each appendix.overflow}}
- 超出 max_files 未采集 `{{this.path}}`（{{this.status}}）
{{/each}}
<!-- @code-review-skill:section end id="appendix" -->

---

<!-- 用户自定义区：附加评审备注可写在此标记块之外，本技能不会修改 -->

## 红线逐条（仅 red-line-check 维度使用）

{{#each red_lines}}
- {{this.emoji}} **{{this.id}}**（{{this.name}}）：{{this.status}}
{{#if this.violations}}
{{#each this.violations}}
  - `{{this.file}}:{{this.line}}` - {{this.desc}}
{{/each}}
{{/if}}
{{/each}}
