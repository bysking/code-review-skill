# code-review-skill

业务代码红线评审。采集变更 → 读快速评审包 → 只复核机械预筛命中 + 判需上下文条目 → 输出报告。

**只评审业务代码变更**：新增的库、依赖清单、锁文件、构建产物、配置文件在采集阶段就被排除，不进上下文、不参与评审。主打极致效率——不做清单之外的事。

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
| 规则加载 | react 栈 4 个文件共 **1144 行 / 12k tokens** | `config/rule-index.md` 对应章节 **44 行**（一行一条 🔴） |
| 变更喂给模型 | `changes.json` 6 千行，或按文件逐个 `node -e` 提取（N 次往返） | `review-packet.md` 一次读完（默认 ≤24k tokens，超预算自动折叠） |
| 找命中点 | 模型自己逐条比对 60 条红线 | 机械预筛已把 **39 条可机械判定**的红线标在行上（带 `file:line` + 复核指引） |
| 判技术栈 | 要读 `package.json` 依赖（且与"禁读"纪律矛盾） | 采集器用 `files[].language` **零读取**判定 |
| max_files 截断 | 字母序 → 留下 `.github/` `README`，丢掉 `src/` | 业务价值排序 → `src/**` 优先 + 新增行降序 |

## 执行流程

严格五步，做完即停：

```
1. 采集变更  →  2. 读评审包  →  3. 加载规则  →  4. 评审  →  5. 输出报告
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
| 图片、音视频、PDF、字体 | `媒体/二进制资源` |
| `tsconfig` / `.eslintrc` / `.gitignore` | `工程配置` |

**退出码必须区分清楚**（旧版把依赖-only 的 PR 当成"无变更"直接终止，导致 CR-29 永远扫不到）：

| 退出码 | 含义 | 下一步 |
|-------|------|--------|
| `0` | 有可评审内容 | 读评审包 |
| `0` + 「检测到依赖变更」 | 本次只有依赖文件变更 | 判 CR-29 后写报告 |
| `3` | 真的没有任何差异 | 终止 |
| `4` | 有变更但全是非业务代码 | 终止 |
| `2` | 参数/环境错误 | 报原因终止 |

### 2. 读评审包

`.code-review/review-packet.md` 包含：

- **技术栈**（零读取判定）+ 应加载的规则文件
- **机械预筛命中一览**：`file:line` + 规则编号 + 复核指引 + 命中代码
- **逐文件新增行**：`+<行号>| <code>` 格式，行号直接可作 finding 锚点
- **依赖变更结论**：`lock 已同步` / `lock 未同步` → CR-29 唯一数据来源

### 3. 加载规则

读 `config/rule-index.md` 的技术栈章节。规则索引由 `scripts/build-rule-index.mjs` 从 `review-rules/*.md` 自动提取，每条压成一行 `ID ｜ 触发 ｜ 判定要点`。

需要看完整措辞/示例时才回源文件。**不加载** `anti-patterns.md`（其唯一红线 APR-8 已迁为 CR-30）。

### 4. 评审

两类红线，两种处理：

- **A. 机械预筛已标出的命中点** — 逐条复核是否真命中，误报直接丢弃
- **B. 需上下文才判的红线**（21 条：竞态、鉴权、事务、受控一致性…）— 扫过新增行自行判断

### 5. 输出

**只填 5 个标记块**：`report-header` / `conclusion` / `summary` / `problems` / `action-plan`。

**跳过**：overview / positives / learning / file-analysis / dimensions / appendix。

**报告写完即结束。** 不追加额外分析、不建议重构、不提超出红线范围的意见。

#### 合并建议判定（`config/conclusion-rules.yaml`）

| 条件 | 合并建议 |
|------|---------|
| 存在 CONFIRMED 红线 | 不建议合并 |
| 仅 PLAUSIBLE 红线 | 修复后合并 |
| 无命中 | 可合并 |

## 明确不做的事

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

node $S --base master --head feat/x --review-packet    # 快速评审包（推荐）
node $S --base master --head feat/x --list-files       # 只看文件路径
node $S --base master --head feat/x --print-diff       # 完整 unified diff
node $S --base master --head feat/x --no-review-packet # 只产 changes.json
```

产物：

| 文件 | 用途 | 典型体积（11 文件 / 4000 新增行） |
|------|------|--------------------------------|
| `.code-review/review-packet.md` | **模型读这个** | 2526 行 / 22k tokens |
| `.code-review/changes.json` | 结构化原始数据（CR-29、`excluded[]`、`overflow[]`） | 6035 行 / 54k tokens |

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
| `collect-changes.mjs` | 变更采集 + 非业务代码过滤 + `--review-packet` 预筛 |
| `build-rule-index.mjs` | 从 `review-rules/*.md` 生成 `config/rule-index.{json,md}` |
| `verify-coverage.mjs` | 校验 60 条红线是否全部被（机械预筛 ∪ 需上下文清单）覆盖 |

规则文件改动后需要重跑：

```bash
node scripts/build-rule-index.mjs   # 重建索引
node scripts/build-rule-index.mjs --check   # 校验索引是否过期（CI 用，过期退出码 3）
node scripts/verify-coverage.mjs    # 校验覆盖率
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
  "packet_budget_tokens": 32000,
  "max_extra_reads": 10,
  "extra_read_lines": 200,
  "report_path": ".code-review/report.md"
}
```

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
- **退出码 4**：变更是纯配置/文档，无业务代码可评审
- **规则没生效**：确认 `review-rules/` 存在，且 `config/rule-index.md` 未过期（`--check` 退出码 3 表示过期）
- **评审包太大**：调小 `--packet-budget-tokens` 或缩小评审范围
- **报告未生成**：确认 `.code-review/` 可写
