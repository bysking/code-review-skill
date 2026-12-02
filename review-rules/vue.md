# Vue 专项评审点

> 叠加在 `red-line.md`（通用基线）之上。适用于 Vue 项目（与 `react.md` 按实际技术栈择一加载）。

---

### VCR-1 · 响应式正确性

**分级：** 🔴 红线

**关键字：** reactivity、reactive、ref、解构丢失响应式

**规则：** `reactive` 对象禁止解构后单独使用（丢失响应式），需用 `toRefs`；新增对象属性须用能触发响应式的方式（Vue3 直接赋值已支持，Vue2 需 `Vue.set`）。

---

### VCR-2 · 副作用清理

**分级：** 🔴 红线

**关键字：** watch、onUnmounted、副作用清理

**规则：** `watch` / `watchEffect` 中注册的副作用（定时器、订阅、监听）须在 `onUnmounted` / `onScopeDispose` 中清理。

---

### VCR-3 · v-for key

**分级：** 🟡 建议

**关键字：** v-for key、index 作 key

**规则：** `v-for` 必须绑定稳定唯一的 `:key`，禁止用 index 作 key（列表会增删/重排时）。

---

### VCR-4 · v-html

**分级：** 🔴 红线

**关键字：** v-html、XSS

**规则：** `v-html` 内容必须确认来源可信或经过转义，禁止直接注入不可信字符串。

---

### VCR-5 · computed 与 methods

**分级：** 🟡 建议

**关键字：** computed 缓存、methods

**规则：** 派生状态优先用 `computed`（有缓存），避免在模板里调用 `methods` 做重计算导致每次渲染都重算。

---

### VCR-6 · props 传给 composable 须保持响应式

**分级：** 🔴 红线

**关键字：** props、composable、toRef、响应式丢失

**规则：** 把 `props.x` 传给 composable / watch 时，禁止直接传值（丢响应式），须用 `() => props.x` 或 `toRef(props, 'x')`。

---

### VCR-7 · async watch 须用 onCleanup 防竞态

**分级：** 🔴 红线

**关键字：** watch async、onCleanup、竞态、过期响应

**规则：** `watch` 的 async 回调须用第三参数 `onCleanup` 丢弃过期响应（前一次请求未完成时新请求发起），避免后发先至覆盖最新状态。

---

### VCR-8 · computed 不得有副作用

**分级：** 🔴 红线

**关键字：** computed 副作用、纯函数、mutation

**规则：** `computed` 必须是纯函数，禁止在其中执行副作用（修改状态、发请求、写 DOM）。副作用归入 `watch` / `watchEffect`。

---

### VCR-9 · v-if 与 v-for 不得同元素

**分级：** 🟡 建议

**关键字：** v-if v-for 同元素、优先级

**规则：** 禁止在同一元素同时使用 `v-if` 和 `v-for`（v-if 优先级在 v2/v3 不同，行为易错）。用 computed 过滤列表，或在外层包裹 v-if。

---

### VCR-10 · defineProps 须用 TS 类型声明

**分级：** 🟡 建议

**关键字：** defineProps、TypeScript、类型声明

**规则：** `defineProps` 须用泛型 TS 类型声明，禁止仅用运行时对象语法。保证类型安全与 IDE 提示。

---

### VCR-11 · withDefaults 对象默认值须用工厂函数

**分级：** 🟡 建议

**关键字：** withDefaults、对象/数组默认值、工厂函数

**规则：** `withDefaults` 中对象/数组类型的默认值须用工厂函数返回（避免共享引用），与 `data()` 返回对象同理。

---

### VCR-12 · watchEffect 依赖须清晰

**分级：** 🟡 建议

**关键字：** watchEffect、依赖追踪、过度触发

**规则：** `watchEffect` 自动追踪依赖易导致过度触发。复杂逻辑优先用 `watch` 显式声明依赖；`watchEffect` 内只读响应式数据，避免条件分支导致依赖漂移。
