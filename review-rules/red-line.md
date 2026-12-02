# 红线与通用评审标准

> 通用评审标准基线，按维度组织，🔴/🟡 分级。**所有项目类型加载本文件**（universal base）。
> 🔴 项为红线，`/red-line-check` 扫描本文件 🔴 + 各栈文件 🔴 + spec-skill 外部红线。
> 框架/栈专项规则见 `frontend.md` / `backend.md` / `react.md` / `vue.md`，团队规范见 `team-conventions.md` / `backend-team-conventions.md`，叠加在本文件之上。
>
> 格式对齐 spec-skill red-lines.md：`### CR-X · 标题` / `**分级：**` / `**关键字：**` / `**规则：**` / `**示例：**`

---

## 正确性 (correctness)

### CR-1 · 空值与解引用

**分级：** 🔴 红线

**关键字：** 空指针、undefined、可选链、防御性编程

**规则：** 访问可能为 null/undefined 的对象属性前必须做空值判断或使用可选链（`?.`），禁止直接解引用外部输入、API 返回、深层嵌套结构的字段。

**示例：**

```ts
const city = user?.address?.city;      // ✅
const city = user.address.city;         // ❌ user 可能为 null
```

---

### CR-2 · 边界条件

**分级：** 🔴 红线

**关键字：** off-by-one、空数组、零值、负数

**规则：** 循环边界、数组索引、分页计算、区间判断必须覆盖空集合、零、负数、单元素等边界。禁止假设输入非空或长度 ≥ 1。

**示例：**

```ts
for (let i = 0; i <= arr.length; i++)   // ❌ 越界
for (let i = 0; i < arr.length; i++)    // ✅
```

---

### CR-3 · 异步与竞态

**分级：** 🔴 红线

**关键字：** 竞态、await、Promise、闭包捕获、stale closure

**规则：** 异步操作不得在未处理竞态的情况下直接覆盖共享状态；循环中的 `await` 需注意是否应并行；闭包捕获循环变量需确认取值时机。

**示例：**

```ts
// ❌ 快速连续触发时，后发请求可能先返回，覆盖最新状态
useEffect(() => {
  fetch(url).then(setData);
}, [url]);
// ✅ 用 AbortController 或 flag 丢弃过期响应
```

---

## 安全 (security)

### CR-4 · 注入

**分级：** 🔴 红线

**关键字：** SQL 注入、命令注入、模板注入、eval

**规则：** 拼接 SQL、shell 命令、动态代码必须用参数化/转义机制，禁止把用户输入直接拼进字符串执行。禁止 `eval` / `new Function` 处理不可信输入。

---

### CR-5 · 鉴权与越权

**分级：** 🔴 红线

**关键字：** 越权、鉴权、资源归属校验、IDOR

**规则：** 访问资源前必须校验当前用户对该资源的权限，不能仅依赖前端隐藏或 ID 不可猜。后端接口必须校验资源归属。

---

### CR-6 · 敏感数据

**分级：** 🔴 红线

**关键字：** 密钥、token、PII、日志脱敏、硬编码凭证

**规则：** 密钥/token 不得硬编码或写入日志；手机号、身份证、邮箱等 PII 入库/出参/日志须脱敏；前端不得存储超出必要的敏感信息。

---

### CR-7 · 依赖与反序列化

**分级：** 🔴 红线

**关键字：** 已知漏洞依赖、不安全反序列化、JSON.parse

**规则：** 不得引入已知高危漏洞的依赖；反序列化不可信数据须校验结构；`JSON.parse` 不可信字符串必须 try-catch。

---

## 性能 (performance)

### CR-8 · 循环与复杂度

**分级：** 🟡 建议

**关键字：** 嵌套循环、O(n²)、N+1 查询

**规则：** 避免在循环内做可外提的重复计算或 IO；后端避免 N+1 查询（关联查询应批量或 join）；前端避免在渲染循环里创建新对象/函数导致重复渲染。

---

### CR-9 · 内存与资源释放

**分级：** 🟡 建议

**关键字：** 内存泄漏、事件监听、定时器、订阅

**规则：** 事件监听、定时器、订阅、打开的句柄必须在生命周期结束时释放；前端 useEffect 的清理函数必须配对。

---

## 可维护性 (maintainability)

### CR-10 · 命名与魔法数字

**分级：** 🟡 建议

**关键字：** 命名表意、魔法数字、缩写

**规则：** 标识符应表意清晰，避免无意义缩写；业务相关的数字应抽为具名常量，禁止散落的魔法数字。

---

### CR-11 · 重复与复杂度

**分级：** 🟡 建议

**关键字：** 重复代码、圈复杂度、长函数

**规则：** 避免大段重复逻辑（应抽函数/组件）；单函数圈复杂度过高时应拆分；超长函数按职责分段。

---

## 错误处理 (error-handling)

### CR-12 · 吞异常

**分级：** 🔴 红线

**关键字：** 空 catch、吞异常、静默失败

**规则：** 禁止空 catch 或仅 `console.log` 后继续；异常必须被处理（降级、上报、重抛）或显式标注可忽略的原因。

**示例：**

```ts
try { doWork(); } catch (e) {}              // ❌ 静默吞掉
try { doWork(); } catch (e) { report(e); throw e; }  // ✅
```

---

### CR-13 · 关键路径保护

**分级：** 🟡 建议

**关键字：** 启动路径、try-catch、降级

**规则：** 应用启动/初始化关键路径必须 try-catch 防阻断；非必须操作不得阻塞关键路径。

---

### CR-14 · 添加错误上下文

**分级：** 🟡 建议

**关键字：** 错误信息、上下文、操作描述、关键参数

**规则：** 错误信息须包含操作描述与关键参数，使调试者无需阅读调用链即可定位问题。禁止 `"failed"` / `"something went wrong"` 这类无上下文错误。

**示例：**

```ts
// ❌ 无上下文
throw new Error("failed");
// ✅ 有上下文
throw new Error(`failed to process order #${orderId}: gateway timeout after ${ms}ms`);
```

---

### CR-15 · 特定错误类型

**分级：** 🟡 建议

**关键字：** 错误类型、自定义异常、通用 Error

**规则：** 用特定错误类型区分失败原因（OrderNotFoundError / PaymentTimeoutException），让调用者能精确处理。禁止通用 `Error` / `Exception` 承载所有错误。

---

### CR-16 · Fail Fast（前置校验）

**分级：** 🟡 建议

**关键字：** 前置校验、fail fast、部分执行

**规则：** 操作开始前先验证前置条件（参数合法性、配置有效性），尽早失败。避免执行到一半才发现错误导致部分执行、状态不一致。

---

### CR-17 · 错误处理只做一次

**分级：** 🟡 建议

**关键字：** 重复处理、log+return+wrap、职责单一

**规则：** 同一错误不要在每个层级都处理（既 log 又 return 又 wrap）。选一种方式（通常包装后向上传播），让顶层统一处理。避免日志重复与职责混乱。

---

### CR-18 · 过宽 catch

**分级：** 🔴 红线

**关键字：** catch-all、过宽捕获、特定异常

**规则：** catch 须捕获特定异常类型，禁止 catch-all（`catch (Exception)` / `catch (e)` 吞掉所有）。过宽 catch 会掩盖不同失败原因，无法针对性处理。

---

### CR-19 · 保留异常链

**分级：** 🔴 红线

**关键字：** 异常链、cause、from、%w、原始异常

**规则：** 包装异常时须保留原始异常的堆栈与原因（TS `cause` / Python `from` / Go `%w` / Java `cause`）。禁止 `throw new Error("xxx")` 丢弃原始异常。

---

### CR-20 · 异常不做流程控制

**分级：** 🟡 建议

**关键字：** 异常做流程控制、try-catch 控流、性能

**规则：** 禁止用异常做正常流程控制（用 try-catch 替代 if/字典查找）。异常只用于异常情况，正常分支用显式检查。

---

## 测试 (testing)

### CR-21 · 覆盖与用例

**分级：** 🟡 建议

**关键字：** 边界用例、断言、mock

**规则：** 新增分支逻辑须有对应测试；测试须覆盖边界与异常路径；断言须具体（禁止只断言 truthy）；mock 不得掩盖真实集成风险。

---

## TS/JS 通用陷阱 (ts-js)

> 适用于 TypeScript/JavaScript 项目（前端为主，Node 后端同样适用）。

### CR-22 · 禁用 `==`，用 `===`

**分级：** 🔴 红线

**关键字：** 宽松相等、==、===、隐式转换

**规则：** 禁止用 `==` / `!=`（隐式类型转换导致 `0 == ""` / `null == undefined` 为 true），统一用 `===` / `!==`。auth / token / payment / state 等关键逻辑尤其严格。

---

### CR-23 · parseInt 须带 radix

**分级：** 🟡 建议

**关键字：** parseInt、radix、进制

**规则：** `parseInt(str, 10)` 必须显式传 radix，避免前导 0 引发的进制歧义（旧环境按八进制解析 `"08"`）。

---

### CR-24 · 迭代中不得修改数组/对象

**分级：** 🔴 红线

**关键字：** 迭代中修改、splice、push、并发修改

**规则：** `forEach` / `map` / `for...of` 迭代中不得对正在迭代的数组做增删（`splice` / `push` / `pop`），会导致跳过或重复元素。需修改时先拷贝或在迭代外处理。

---

### CR-25 · this 绑定丢失

**分级：** 🟡 建议

**关键字：** this 丢失、回调、箭头函数、bind

**规则：** 把对象方法作为回调传递时须确认 `this` 绑定（用箭头函数继承外层 this，或 `.bind(this)`）。普通 function 回调中 `this` 会丢失指向 undefined/全局。

---

### CR-26 · 浮点数比较

**分级：** 🟡 建议

**关键字：** 浮点精度、0.1+0.2、epsilon、decimal.js

**规则：** 禁止直接用 `===` 比较浮点数（`0.1 + 0.2 !== 0.3`）。用 epsilon 容差（`Math.abs(a-b) < 1e-9`）或定点库；金额计算禁止用浮点（团队约定用 decimal.js）。

---

## 架构与配置 (architecture)

> 应用级架构与配置约定，与具体框架/栈无关。

### CR-27 · 菜单路由配置下发

**分级：** 🔴 红线

**关键字：** 菜单配置、路由配置、接口下发、硬编码、动态路由

**规则：** 应用菜单/路由配置，除公共路由（登录、注册、404、500、健康检查等）外，业务菜单与权限路由必须通过接口/配置中心下发，禁止在代码中写死。代码写死会导致菜单无法随角色/权限动态变化，变更必须发版，也无法按租户/场景差异化。

**示例：**

```ts
// ❌ 代码写死业务菜单，权限调整需改代码发版
const MENUS = [
  { path: '/order', title: '订单', roles: ['admin'] },
  { path: '/user', title: '用户', roles: ['admin', 'operator'] },
];
// ✅ 登录/初始化时从菜单接口拉取，前端按接口返回动态生成路由
const { menus } = await fetchMenuList();
```

---

### CR-28 · 本地存储清理范围

**分级：** 🔴 红线

**关键字：** localStorage、sessionStorage、IndexedDB、clear、清理范围、数据丢失

**规则：** 清理本地存储（`localStorage` / `sessionStorage` / `IndexedDB`）前必须评估清理范围：确认是否确实需要全量清理（如彻底登出、切换账号需清空用户态），还是只需按需清理特定 key / 指定存储。禁止未经评估直接 `localStorage.clear()` / `deleteDatabase()` 全量清空——会误删主题、语言、草稿、离线队列等应保留的非敏感数据，造成用户数据丢失。

**示例：**

```ts
// ❌ 无差别全量清空，误删主题/语言/草稿等应保留数据
logout() { localStorage.clear(); }
// ✅ 按需清理：只清用户态，保留非敏感偏好
logout() {
  ['token', 'userInfo', 'perm_cache'].forEach((k) => localStorage.removeItem(k));
}
```

---

### CR-29 · 依赖变更须同步提交 lock 文件

**分级：** 🔴 红线

**关键字：** package.json、lock 文件、package-lock.json、pnpm-lock.yaml、yarn.lock、依赖一致性、可复现构建

**规则：** 变更依赖（`package.json` 的 `dependencies` / `devDependencies` / `peerDependencies` 增删改，或 `workspaces` / `packageManager` 字段变更）时，**必须在同一次变更中提交对应的 lock 文件**。缺失会导致 CI 与本地装出不同版本、依赖漂移、可复现构建失效。

对应关系（按项目实际使用的包管理器判断）：

| package.json 所在位置 | 应同步的 lock 文件 |
|------|------|
| `package.json` | `package-lock.json` / `pnpm-lock.yaml` / `yarn.lock`（三者取其一，与 `packageManager` 字段或仓库现状一致） |
| Monorepo 根 `package.json` | 根级 lock 文件 |
| Monorepo 子包 `packages/*/package.json` | 通常由根级 lock 统一管理，改子包依赖也须更新根 lock |

**判定要点（纯存在性判断，全部查 `excluded[]`）：**

采集器把依赖清单与锁文件都归为**非业务代码**，不采集 diff，它们**只会出现在 `excluded[]`**。因此判定完全依赖 `excluded[]`：

1. 查 `excluded[]` 中有无 `package.json`（`reason: 依赖清单/锁文件`）→ 没有则说明本次未改依赖，**直接通过，不报此项**
2. 有 `package.json` → 再查 `excluded[]` 中有无对应 lock 文件（`package-lock.json` / `pnpm-lock.yaml` / `yarn.lock`）
3. lock 文件也在 → ✅ 通过；不在 → ❌ 命中本红线

`excluded[]` 由 `git diff` 产出，**只收录本次变更的文件**，仓库里历史已存在的 lock 不会误入，所以"出现在 `excluded[]`"等价于"本次提交了"。

> **本规则只看文件名，不读文件内容。** 锁文件体积巨大、内容是机器生成的哈希树，对判定没有任何信息增量；`package.json` 的依赖字段也无需解析——**只要它和 lock 同时出现在变更里就算通过**。
>
> **不要 `Read` 打开 lock 文件，不要 `Read` `package.json` 看依赖字段，不要跑 `git log` 追溯。** 这属于读取纪律的 ① 级，不消耗读取预算。

**注意区分：** 若 `package.json` 变更仅为 `scripts` / `engines` / 描述等字段、未触碰依赖，则本不该要求 lock。但采集阶段已排除 `package.json` 的 diff，**无法区分**——此时按「`package.json` + lock 同时存在」放行即可，宁可漏报也不误报（低风险项，不值得为它引入额外读取）。

**示例：**

```
# ✅ excluded[] 中同时出现两者 → 通过
{ path: "package.json",   reason: "依赖清单/锁文件" }
{ path: "pnpm-lock.yaml", reason: "exclude: pnpm-lock.yaml" }

# ❌ excluded[] 只有 package.json，没有 lock → 命中 CR-29
{ path: "package.json",   reason: "依赖清单/锁文件" }

# ⏭  excluded[] 里两者都没有 → 本次未改依赖，不报此项
```

**修复建议：** 在对应包目录执行一次安装命令（npm/pnpm/yarn install）让 lock 更新，并把 lock 文件一并提交。

---

### CR-30 · TOCTOU 竞争条件

**分级：** 🔴 红线

**关键字：** Time-of-Check-to-Time-of-Use、if exists、先查后改、原子性

**规则：** `if exists -> operate`（先检查再操作）模式在并发/异步下不安全，检查通过到实际操作之间状态可能被改。须替换为 `try operate -> catch`（EEXIST / FileNotFoundError），或把多步状态变更放进事务/锁内原子执行。

**示例：**

```ts
if (!fileExists(path)) { await writeFile(path, content); }   // ❌ check-then-act
try { await writeFile(path, content, { flag: 'wx' }); }        // ✅ 直接操作 + catch
catch (e) { if (e.code !== 'EEXIST') throw e; }
```

> 原为 `anti-patterns.md` 的 APR-8，因该文件整体不加载（其余条目全为 🟡），红线迁到本文件统一扫描。

---

## spec-skill 红线复用协议

`/red-line-check` 与 red-line 维度在扫描自带红线（本文件 🔴 + 各栈文件 🔴）之外，**运行时探测**已安装的 `spec-skill`，命中则将其红线约束作为来源叠加（**只读**，绝不修改 spec-skill 任何文件）。

### 探测顺序

1. `~/.agents/skills/spec-skill/constraints/red-lines.md`（全局 spec-skill）
2. `$(pwd)/.claude/skills/spec-skill/constraints/red-lines.md`（项目级 spec-skill）
3. `~/.agents/skills/spec-skill/constraints/team-rules/index.yaml` + 其 `file` 字段指向的规则文件

### 叠加规则

- 命中 `red-lines.md` 中 `分级：🔴 红线` 的条目 -> 作为红线检查项
- 命中 `team-rules/index.yaml` 中 `priority: red-line` 的规则 -> 作为红线检查项
- `🟡 建议` 与 `priority: mandatory` -> 作为建议项
- **未安装 spec-skill**：仅用自带红线，不报错、不阻断
