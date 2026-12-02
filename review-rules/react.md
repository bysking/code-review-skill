# React / TypeScript 专项评审点

> 叠加在 `red-line.md`（通用基线）之上。适用于 frontend / fullstack / frontend-lib 项目。
> 按关注点分组，格式与 red-lines.md 一致：`### RCR-X · 标题` / `**分级：**` / `**关键字：**` / `**规则：**` / `**示例：**`。

---

## 副作用与渲染

### RCR-1 · Effect 依赖与清理

**分级：** 🔴 红线

**关键字：** useEffect 依赖、清理函数、竞态、stale closure

**规则：** `useEffect` 依赖数组必须完整声明用到的外部响应式值；涉及订阅/定时器/监听必须返回清理函数；异步 Effect 须处理竞态（AbortController 或过期标志）。

**示例：**

```ts
// ❌ 缺 user 依赖 + 无清理
useEffect(() => {
  const t = setInterval(() => doWork(user), 1000);
}, []);
// ✅
useEffect(() => {
  const t = setInterval(() => doWork(user), 1000);
  return () => clearInterval(t);
}, [user]);
```

---

### RCR-2 · 副作用位置（渲染期纯函数）

**分级：** 🔴 红线

**关键字：** 渲染期副作用、纯渲染、render 期 IO

**规则：** 渲染函数必须保持纯函数，禁止在渲染期直接修改 DOM、发起请求、写全局状态；副作用归入 Effect 或事件处理。

---

### RCR-3 · Key 与列表渲染

**分级：** 🟡 建议

**关键字：** key、列表、index 作 key

**规则：** 列表渲染 `key` 必须稳定且唯一，禁止用数组 index 作 key（列表项会增删/重排时）。

---

## 状态管理

### RCR-4 · 状态更新与不可变

**分级：** 🔴 红线

**关键字：** 直接 mutation、展开运算符、setState 函数式

**规则：** 禁止直接修改 state 对象/数组；必须返回新引用。基于前值计算时用函数式更新 `setState(prev => ...)`。

---

### RCR-5 · 派生状态不要存 state

**分级：** 🔴 红线

**关键字：** 派生状态、useState+useEffect 同步、冗余 state

**规则：** 可由现有 state/props 计算得出的值，禁止再存一份 state 手动同步（`useState` + `useEffect` 同步是经典反模式）。直接渲染期计算或 `useMemo`。

**示例：**

```ts
// ❌ 经典反模式
const [data, setData] = useState([]);
const [count, setCount] = useState(0);
useEffect(() => setCount(data.length), [data]);
// ✅
const count = data.length;
```

---

### RCR-6 · 服务端状态 vs 客户端状态分离

**分级：** 🟡 建议

**关键字：** React Query、useRequest、服务端状态、全局状态滥用

**规则：** 来自接口的异步数据（列表、详情、缓存、失效、重试）应走 React Query/SWR/Umi `useRequest`，不要塞进 Redux/Zustand 手写 loading/error/refetch。全局状态只放真正的客户端共享态（用户信息、主题、权限）。

---

### RCR-7 · 状态层级合理性

**分级：** 🟡 建议

**关键字：** 状态提升、状态下沉、prop drilling、Context

**规则：** 状态应放在「需要它的最近共同祖先」，避免无脑全局化。跨多层透传 prop 超 3 层考虑 Context 或状态库。局部 UI 状态（开关、输入值）禁止入全局 store。

---

## 组件设计与 API

### RCR-8 · 受控/非受控一致性

**分级：** 🔴 红线

**关键字：** 受控、非受控、value/onChange、defaultValue、双向同步

**规则：** 组件 Props 必须明确受控或非受控契约。提供 `value` 必须配 `onChange`；非受控用 `defaultValue`。禁止「受控值传入后又内部维护副本」导致双向不一致。组件库组件应同时支持两种模式（受控优先，非受控回退）。

**示例：**

```ts
// ❌ 受控值传入却内部维护副本，两者会漂移
function Input({ value }) {
  const [inner, setInner] = useState(value);
  return <input value={inner} onChange={e => setInner(e.target.value)} />;
}
// ✅ 受控：直接透传
function Input({ value, onChange }) {
  return <input value={value} onChange={onChange} />;
}
```

---

### RCR-9 · 样式覆写入口

**分级：** 🟡 建议

**关键字：** className、样式覆写、cn、类合并

**规则：** 可复用组件必须暴露样式覆写入口（`className` + `style`，或 `classNames`/`styles` 分部件覆写），且内部用 `cn()` 类合并而非字符串拼接，保证外部传入的 className 不被覆盖。

**示例：**

```tsx
<div className={cn('btn-base', className)} />   // ✅ 合并
<div className={`btn-base ${className}`} />      // ⚠️ className 为空时尾随空格，且无法去重
<div className="btn-base" />                      // ❌ 外部无法覆写
```

---

### RCR-10 · forwardRef 与 ref 透传

**分级：** 🟡 建议

**关键字：** forwardRef、ref、DOM 代理、focus

**规则：** 封装 DOM 代理型组件（Button 包 button、Input 包 input）必须 `forwardRef` 透传 ref；纯逻辑组件不需要。未透传会导致父层无法 focus/measure/集成第三方。

**示例：**

```tsx
const Input = forwardRef<HTMLInputElement, Props>((props, ref) =>
  <input ref={ref} {...props} />
);
```

---

### RCR-11 · 上帝组件 / 职责单一

**分级：** 🟡 建议

**关键字：** 上帝组件、职责单一、props 膨胀、配置分支

**规则：** 单组件 props 超过 ~10 个、或同时承担「数据获取 + 布局 + 交互 + 样式」多职责时，应拆分。配置型 props（`type` 走多个大分支）考虑是否该拆成独立组件。

---

## TypeScript

### RCR-12 · 类型安全

**分级：** 🔴 红线

**关键字：** any、非空断言、类型断言

**规则：** 禁止滥用 `any`；避免不必要的 `as` 断言与 `!` 非空断言，优先收窄类型（类型守卫、可选链）。

---

## 性能

### RCR-13 · 渲染性能

**分级：** 🟡 建议

**关键字：** 内联对象/函数、memo、useMemo/useCallback

**规则：** 避免在渲染循环内创建新对象/函数传给被 memo 的子组件；昂贵计算用 `useMemo`；高代价回调用 `useCallback`。但禁止无脑包 useMemo/useCallback（依赖数组维护成本）。

---

### RCR-14 · Context 值未 memo 导致全量渲染

**分级：** 🔴 红线

**关键字：** Context、value、useMemo、全量重渲染

**规则：** Context `value` 若是对象/数组，必须 `useMemo`，否则 Provider 每次 render 都会让所有 consumer 重渲染。这是 React 性能问题最高频根因之一。

**示例：**

```tsx
// ❌ 每次 render 新对象，所有 consumer 重渲染
<ThemeContext.Provider value={{ theme, toggle }}>
// ✅
const value = useMemo(() => ({ theme, toggle }), [theme, toggle]);
<ThemeContext.Provider value={value}>
```

---

### RCR-15 · 大依赖按需引入

**分级：** 🟡 建议

**关键字：** 按需引入、tree-shaking、lodash、moment

**规则：** 大体积库禁止整包引入（`import _ from 'lodash'` -> `import debounce from 'lodash/debounce'`）；日期库优先 dayjs 而非 moment；图表、编辑器等重组件优先动态 import。

---

### RCR-16 · 路由与组件代码分割

**分级：** 🟡 建议

**关键字：** 懒加载、React.lazy、dynamic、代码分割、虚拟化

**规则：** 路由级组件应懒加载（Umi `dynamic` / React `lazy` + `Suspense`）；首屏不用的重组件动态 import；长列表（>100 项）须虚拟化。

---

## 安全

### RCR-17 · 危险 API

**分级：** 🔴 红线

**关键字：** dangerouslySetInnerHTML、eval、innerHTML

**规则：** `dangerouslySetInnerHTML` / `innerHTML` 处理的内容必须经过转义或确认来源可信，禁止直接注入不可信字符串。

---

## 测试

### RCR-18 · 测行为不测实现

**分级：** 🟡 建议

**关键字：** Testing Library、userEvent、快照、实现细节

**规则：** 组件测试应断言「用户交互后的可见输出」（`getByRole`/`getByText` + `userEvent`），禁止断言内部 state、组件实例方法、实现细节。快照测试仅用于稳定结构，不作主断言。

---

## React 19 与高级模式

### RCR-19 · Hooks 不得在条件/循环中调用

**分级：** 🔴 红线

**关键字：** Rules of Hooks、条件调用、循环调用、Hook 顺序

**规则：** Hooks（useState/useEffect/useMemo 等）必须在组件顶层无条件调用，禁止放在 if/循环/嵌套函数里。违反 Rules of Hooks 会导致 Hook 顺序错乱、状态错乱。

---

### RCR-20 · 组件不得定义在另一组件内部

**分级：** 🔴 红线

**关键字：** 内嵌组件定义、重新挂载、状态丢失

**规则：** 禁止在组件函数体内定义另一个组件并渲染。内嵌组件每次父渲染都会被当作新类型，导致子组件卸载重挂、状态丢失。提取到模块顶层。

---

### RCR-21 · 传给 memo 组件的 props 须稳定

**分级：** 🟡 建议

**关键字：** 内联对象/函数、React.memo、useMemo/useCallback、不稳定 props

**规则：** 传给被 `React.memo` 包裹的子组件的 props 须稳定引用，禁止内联对象/函数字面量（每次渲染新引用导致 memo 失效）。用 useMemo/useCallback 稳定，或提升到组件外。

---

### RCR-22 · useActionState 须返回新 state（非 setState）

**分级：** 🔴 红线

**关键字：** useActionState、React 19 Actions、return state

**规则：** React 19 `useActionState` 的 action 函数须通过 return 返回新 state，不得在其中调用 setState。违反会破坏 Action 状态契约。

---

### RCR-23 · useFormStatus 须在子组件调用

**分级：** 🔴 红线

**关键字：** useFormStatus、form 子组件、React 19

**规则：** `useFormStatus` 必须在 `<form>` 的子组件（如提交按钮组件）内调用，不得在与 `<form>` 同一组件中调用（同组件读不到 pending 状态）。

---

### RCR-24 · useOptimistic 不得用于关键操作

**分级：** 🔴 红线

**关键字：** useOptimistic、乐观更新、支付、删除、回滚

**规则：** `useOptimistic` 不得用于关键/不可逆操作（支付、删除、扣款）。乐观更新失败时须有 `onError` 回滚机制；关键操作应等服务端确认。

---

### RCR-25 · Suspense 边界粒度

**分级：** 🟡 建议

**关键字：** Suspense、边界粒度、慢阻塞快

**规则：** 避免单个 Suspense 边界包裹整页（一个慢组件阻塞全部）。按加载单元拆分 Suspense 边界，让快内容先渲染。

---

### RCR-26 · Suspense 须配 Error Boundary

**分级：** 🔴 红线

**关键字：** Suspense、Error Boundary、加载失败、崩溃

**规则：** Suspense 边界须配 Error Boundary（`componentDidCatch` / `getDerivedStateFromError`）。否则异步加载失败会向上冒泡导致整页白屏崩溃。

---

### RCR-27 · use() 不得每次渲染接收新 Promise

**分级：** 🔴 红线

**关键字：** use() Hook、Promise、无限重渲染

**规则：** React 19 `use()` Hook 接收的 Promise 须是缓存引用（由 cache/Resource 缓存），禁止每次渲染创建新 Promise，否则触发无限重渲染。
