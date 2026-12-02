# 通用质量反模式

> 语言无关的代码质量反模式（设计气味），适用于所有项目类型。与 `red-line.md`（通用基线）互补：
> `red-line.md` 覆盖正确性/安全/性能等维度缺陷，本文件聚焦「设计气味」类反模式（复用、抽象、参数、条件、状态等）。
> 由 `config/review-dimensions.yaml` 的 `stack_rules` 加载，所有项目加载。

---

### APR-1 · 复用审查（按信号判断，不主动全仓搜索）

**分级：** 🟡 建议

**关键字：** 重复造轮子、复用、utility、shared

**规则：** 当 diff 中出现**明显重复造轮子的信号**时才提示复用机会，不做全仓主动搜索。判断依据：

1. 新增的函数/逻辑属于**通用能力**（debounce/throttle、路径拼接、日期格式化、深拷贝、判空、金额计算等）
2. 且所在文件未从已有 `utils`/`shared`/`helpers` **import** 任何实现
3. 或 diff 内出现**与相邻代码高度相似**的实现（复制粘贴变种，见 APR-6）

命中以上信号时，**提示存在复用可能**即可，措辞用「建议确认是否可复用现有 utility」，不需要定位到具体哪个文件——除非该 utility 路径已出现在本次 diff 的 import 中。

**不要做的事**：为查证"项目里有没有 debounce"而遍历 `src/`、读 `shared/utils` 整个目录、或全局 grep 函数名。这类搜索的代价远超其收益，且会把变更范围之外的大量代码拖进上下文。

**示例：**

```ts
// ❌ 手写 debounce，且本文件未 import 任何 utils
function debounce(fn, ms) { ... }
// ✅ 复用（若项目已有）
import { debounce } from '@/utils/debounce';
```

---

### APR-2 · 参数膨胀

**分级：** 🟡 建议

**关键字：** 参数数量、options object、dataclass、布尔标志

**规则：** 函数参数 ≥4 个时，改用 options object / dataclass / interface 收敛。互斥布尔标志考虑 enum 或 strategy。禁止「每次新需求加一个 positional 参数」。

---

### APR-3 · 抽象泄漏

**分级：** 🟡 建议

**关键字：** 泄漏实现、ORM、HTTP client、domain 类型、adapter

**规则：** 函数返回类型不得暴露底层实现（ORM 对象、HTTP response、文件格式）；组件/函数不得直接依赖外部系统的数据结构。在抽象边界用 domain 类型 + adapter 映射隔离。

**示例：**

```tsx
// ❌ 组件接收 API 原始结构
<UserCard user={apiResponse.data.results[0]} />
// ✅ 组件接收 domain 类型，adapter 处理映射
<UserCard user={adaptUser(apiResponse)} />
```

---

### APR-4 · 字符串类型化

**分级：** 🟡 建议

**关键字：** magic string、enum、union type、事件名、action type

**规则：** 禁止用原始字符串代替已有的 enum / union type / 常量。事件名、action type、status 值须集中定义为常量，避免拼写错误不报错。

---

### APR-5 · 嵌套条件表达式

**分级：** 🟡 建议

**关键字：** 三元嵌套、if/else 深度、early return、lookup table

**规则：** 三元表达式嵌套 ≤1 层；if/else 嵌套 ≤2-3 层。超限时用 lookup table、early return（guard clause）或 match/switch 表达式重构。

---

### APR-6 · 复制粘贴变种

**分级：** 🟡 建议

**关键字：** 近似重复、参数化、template method

**规则：** ≥2 段代码仅变量名/URL/字符串不同时，须提取为参数化的共享函数。禁止 copy-paste 后只改字段名的变种。

---

### APR-7 · 空操作更新

**分级：** 🟡 建议

**关键字：** polling、interval、change detection、无条件更新

**规则：** polling / interval / event handler 不得无条件触发状态更新，须做 change-detection guard（值未变则不更新/不写入）。避免无效渲染与无效 DB 写入。

**示例：**

```ts
// ❌ 每次 poll 都 setState，即使数据未变
// ✅ 仅在变化时更新
setStatus(prev => isEqual(prev, data) ? prev : data);
```

---

### APR-8 · TOCTOU 竞争条件

**分级：** 🔴 红线 → **已迁出**

**规则：** 本条目是红线，不随本文件（全 🟡，整体不加载）一起丢弃。已迁至 `red-line.md` 的 **CR-30 · TOCTOU 竞争条件**，按那里扫描，本文件不再保留正文，避免双份定义。

---

### APR-9 · 过度宽泛操作

**分级：** 🟡 建议

**关键字：** 读全部取子集、过滤推到存储层、pagination、limit

**规则：** 禁止读取整个集合/文件再只用一小部分；过滤/查询须推到数据库/存储层；列表接口须支持 pagination/limit。

---

### APR-10 · 冗余状态

**分级：** 🟡 建议

**关键字：** 可推导字段、冗余存储、derivation、cache invalidation

**规则：** 可由其他字段推导的值不得额外存储（fullName 由 firstName+lastName 推导、total 由 items 求和）。必须缓存时须有 invalidation 机制。
