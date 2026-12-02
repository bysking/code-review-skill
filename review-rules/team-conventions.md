# 团队前端规范评审点

> 团队约定的前端工程规范，按关注点分组。适用于 frontend / fullstack / frontend-lib 项目。
> 由 `config/review-dimensions.yaml` 的 `stack_rules` 加载。与 `red-line.md`（通用基线）/ `react.md` / `vue.md` 互补：
> 通用缺陷类型见 checklist，本文件聚焦团队特有约定（命名、目录、工具库白名单、单向数据流原则等）。

---

## 命名与结构

### TCR-1 · 组件文件命名（大驼峰）

**分级：** 🟡 建议

**关键字：** 文件命名、大驼峰、PascalCase

**规则：** 组件文件名使用大驼峰（PascalCase），如 `UserList.tsx`、`OrderDetail.vue`。非组件文件（工具、常量、hook）用小驼峰或 kebab-case，不与组件混淆。

---

### TCR-2 · 组件抽取与拆分

**分级：** 🟡 建议

**关键字：** 可复用组件、模块拆分、组件抽取

**规则：**
1. 可复用的组件必须抽离到独立文件，禁止在页面内重复实现相同 UI
2. 模块组件按职责合理拆分，避免单文件承担过多 UI 与逻辑

---

### TCR-3 · 函数功能单一

**分级：** 🟡 建议

**关键字：** 函数职责、单一职责、副作用混杂

**规则：** 函数保持功能单一，不建议在一个函数内做太多与函数主功能无关的逻辑。一个函数只做一件事，便于测试与复用。

---

### TCR-4 · 公共资源目录约定

**分级：** 🟡 建议

**关键字：** 目录约定、src/constants、src/components

**规则：** 公共常量与枚举放 `src/constants`；公共组件放 `src/components`。禁止把公共资源散落在业务模块内导致无法复用。

---

### TCR-5 · 单组件内重复常量抽取

**分级：** 🟡 建议

**关键字：** 重复常量、DRY、魔法值

**规则：** 单组件内出现多次的相同常量（含字符串、数字、配置对象），必须抽成一个变量复用，避免改动一处漏改别处。

---

## 数据流与容错

### TCR-6 · 单向数据流

**分级：** 🔴 红线

**关键字：** 单向数据流、父子传值、props 修改、直接改 props

**规则：** 父子组件之间传值与改值保持单向数据流：子组件通过 props 接收，通过回调（`onChange` / Vue `emit`）通知父组件修改，禁止子组件直接修改父组件传入的 props。React 中 props 只读；Vue 中子组件通过 `emit` 通知父组件改值，不在子组件内直接改父状态。

---

### TCR-7 · 防御性编程与错误边界

**分级：** 🔴 红线

**关键字：** try-catch、解构容错、数组守卫、可选链、JSON.parse

**规则：**
1. `JSON.stringify` / `JSON.parse` 必须包 `try-catch`，不可信字符串解析失败会抛错阻断
2. 对象解构前保证被解构变量是有效对象：`const { a = 1 } = b || {}`，保证 `b` 存在
3. 数组方法（`forEach` / `map` / `reduce` / `filter` 等）调用前确保目标是数组，做 `|| []` 兜底
4. 链式属性取值增加容错：`a?.b?.c?.d`

**示例：**

```ts
// ❌ 任一都可能在运行时抛错或返回 undefined
const data = JSON.parse(rawText);
const { a = 1 } = maybeNull;
list.map(x => x * 2);
const city = user.address.city;

// ✅
let data;
try { data = JSON.parse(rawText); } catch { data = {}; }
const { a = 1 } = maybeNull || {};
(list || []).map(x => x * 2);
const city = user?.address?.city;
```

---

## 样式与注释

### TCR-8 · 样式作用域

**分级：** 🔴 红线

**关键字：** 样式覆写、自定义 class、scoped、样式污染

**规则：**
1. 覆盖第三方/公共组件样式时，必须通过自定义 class 类名选中目标，禁止直接覆盖组件原生效类名（组件升级/替换时会打破）
2. Vue 单文件组件 `<style>` 必须添加 `scoped` 属性防止样式污染全局

---

### TCR-9 · 关键逻辑注释

**分级：** 🟡 建议

**关键字：** 注释、JSDoc、关键逻辑、用途说明

**规则：** 关键的函数/变量、不易通过代码直接识别用途的逻辑，必须加注释说明。使用 `/** */` JSDoc 格式，便于 IDE 悬浮提示。

**示例：**

```ts
/** 计算订单实付金额（含优惠，不含运费） */
function calcPayable(order: Order): number { ... }
```

---

## 工具类库

### TCR-10 · 工具类库白名单

**分级：** 🟡 建议

**关键字：** dayjs、decimal.js、lodash、ahooks、pro-components

**规则：** 团队统一工具库，新增依赖优先选用以下，避免重复造轮子或引入等价替代：

| 场景 | 选用 |
|------|------|
| 时间格式化 | `dayjs`（禁止 moment） |
| 数值精度计算 | `decimal.js` |
| 防抖/节流/判空 | `lodash` |
| React hooks | `ahooks` |
| 接口定义 | `@viatris/uranus-api-cli` |
| React 组件库 | `@ant-design/pro-components` |
| 按钮防抖 | `@viatris/hcn-cmpts/HcnLoadingButton` |

---

### TCR-11 · 提交类按钮须防重复提交

**分级：** 🔴 红线

**关键字：** 重复提交、防抖、loading、HcnLoadingButton、双击

**规则：** 提交类按钮（下单、支付、保存、发布、审批等会写数据的动作）必须做防重复提交：使用团队 `@viatris/hcn-cmpts/HcnLoadingButton`，或等价的「请求期间禁用 + loading 态 + 幂等键」实现。禁止裸 `<button onClick={submit}>` 直接触发写请求——双击会产生两笔订单/两条记录。

**示例：**

```tsx
// ❌ 双击提交两次
<button onClick={submit}>提交订单</button>
// ✅
<HcnLoadingButton loading={submitting} onClick={submit}>提交订单</HcnLoadingButton>
```

> 原为 TCR-10 内嵌的 🔴 说明，独立成条以便按分级机械扫描。
