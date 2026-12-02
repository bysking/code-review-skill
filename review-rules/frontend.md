# 前端专项评审规则

> 前端栈专项规则，叠加在 `red-line.md`（通用基线）之上。适用于 frontend / fullstack / frontend-lib 项目。
> 由 `config/review-dimensions.yaml` 的 `stack_rules` 加载。与 `react.md` / `vue.md`（框架专项）、`team-conventions.md`（前端团队规范）互补。

---

## 可访问性 (a11y)

### FCR-1 · 交互元素语义

**分级：** 🔴 红线

**关键字：** div+onClick、button、role、键盘可达、读屏

**规则：** 可点击触发动作的元素必须用 `<button>`（或 `role="button"` + `tabIndex={0}` + `onKeyDown` 处理 Enter/Space），禁止 `<div onClick>` 充当按钮。否则键盘用户和读屏软件无法操作。

**示例：**

```tsx
// ❌ 键盘不可达，读屏不识别
<div onClick={submit}>提交</div>
// ✅
<button onClick={submit}>提交</button>
```

---

### FCR-2 · 图片 alt 与 aria 标签

**分级：** 🟡 建议

**关键字：** alt、aria-label、label、可访问名称

**规则：** `<img>` 必须有 `alt`（装饰性图片 `alt=""`）；纯图标按钮必须有 `aria-label`；表单控件必须有可关联的 `<label>`（或 `aria-label`）。

---

### FCR-3 · 键盘可达与焦点管理

**分级：** 🟡 建议

**关键字：** focus trap、Esc 关闭、焦点归还、tab 顺序

**规则：** 弹窗/抽屉打开后焦点应落入内部，关闭后归还触发元素；`Esc` 可关闭；`tab` 顺序合理。自定义模态须管理 focus trap，不能依赖浏览器默认行为。

---

## 工程卫生 (hygiene)

### FCR-4 · 调试残留

**分级：** 🔴 红线

**关键字：** console.log、debugger、死代码

**规则：** 提交前清除 `console.log` / `debugger` / 注释掉的大段死代码。允许保留带语义的 `console.error`/`console.warn`（需有理由）。

---

### FCR-5 · 环境变量前缀

**分级：** 🔴 红线

**关键字：** VITE_、NEXT_PUBLIC_、define、密钥泄露

**规则：** 暴露给前端的变量必须用框架前缀（`VITE_` / `NEXT_PUBLIC_` / Umi `define`），且不得把含密钥的服务端变量误暴露。评审时检查 `process.env.X` 是否会被打进 bundle。

---

### FCR-6 · 依赖卫生

**分级：** 🟡 建议

**关键字：** 未使用依赖、体积、维护状态、依赖必要性

**规则：** 新增依赖须确认必要性（能否用已有/原生实现）、体积、维护状态；移除未使用依赖。

> **锁文件提交**：依赖变更必须同步提交 lock 文件，此项已升为 🔴 红线，统一由 `red-line.md` 的 **CR-29** 判定（含判定方法与 Monorepo 场景），本项不再重复检查，避免分级冲突。

---

## 前端安全·Web 专项 (security-web)

### FCR-7 · 敏感信息勿存 localStorage

**分级：** 🔴 红线

**关键字：** token、localStorage、XSS、httpOnly cookie

**规则：** token、密钥、用户敏感信息禁止明文存 `localStorage`/`sessionStorage`（XSS 可直接读取）。token 优先 httpOnly cookie；必须前端存时用内存变量 + 短期 sessionStorage，并评估风险。

---

### FCR-8 · 跳转白名单防 open redirect

**分级：** 🔴 红线

**关键字：** open redirect、跳转白名单、同源校验

**规则：** 跳转目标来自 URL 参数/用户输入时，必须校验白名单或同源，禁止 `location.href = params.redirect` 直跳。

**示例：**

```ts
// ❌ open redirect
location.href = searchParams.get('redirect');
// ✅ 同源/白名单校验
if (isAllowedRedirect(target)) location.href = target;
```

---

### FCR-9 · postMessage 校验 origin

**分级：** 🟡 建议

**关键字：** postMessage、origin、消息来源校验

**规则：** 接收 `message` 事件必须校验 `event.origin`；发送时指定目标 origin 而非 `'*'`。

**示例：**

```ts
// ❌
window.addEventListener('message', e => handle(e.data));
window.parent.postMessage(data, '*');
// ✅
window.addEventListener('message', e => {
  if (e.origin !== ALLOWED_ORIGIN) return;
  handle(e.data);
});
window.parent.postMessage(data, ALLOWED_ORIGIN);
```

---

### FCR-10 · URL 协议白名单（防 javascript:/data: XSS）

**分级：** 🔴 红线

**关键字：** javascript: 协议、data: URL、href、src、XSS

**规则：** `href` / `src` 等属性接收用户输入或外部数据时，须校验协议白名单（仅允许 http/https/mailto/tel 等），禁止 `javascript:` / `data:` 协议直达渲染。

**示例：**

```ts
// ❌ userInput 可能是 "javascript:alert(1)"
<a href={userInput}>click</a>
// ✅ 校验协议白名单
const safeUrl = /^(https?:|mailto:|tel:)/i.test(userInput) ? userInput : '#';
<a href={safeUrl}>click</a>
```

---

### FCR-11 · innerHTML / 直接 DOM 操作须 sanitize

**分级：** 🔴 红线

**关键字：** innerHTML、document.write、ref DOM、DOMPurify

**规则：** 通过 `innerHTML` / `document.write` / ref 直接操作 DOM 插入内容时，不可信内容须经 `DOMPurify.sanitize()` 转义。框架自动转义（JSX 插值 / Vue `{{ }}`）默认安全，禁止绕过。

---

### FCR-12 · CSP 配置

**分级：** 🟡 建议

**关键字：** Content-Security-Policy、nonce、unsafe-inline、unsafe-eval

**规则：** 部署 CSP 作为纵深防御：`script-src` 用 nonce/hash 而非 `unsafe-inline`；禁止 `unsafe-eval`（等于启用 eval）；禁止 `default-src *` 或 `script-src https:`（允许任意 HTTPS 源，含攻击者可控）。

---

### FCR-13 · 输出编码是安全边界（不能只靠输入校验）

**分级：** 🔴 红线

**关键字：** 输入校验 vs 输出编码、安全边界、context encoding

**规则：** 输入校验只拒绝明显坏数据（便利层），输出编码才是防 XSS 的安全边界。两者都必要，不能只靠输入校验。输出须按渲染上下文编码（HTML/JS/URL/CSS）。

---

### FCR-14 · SSR 与 HTML 内 JSON 转义

**分级：** 🔴 红线

**关键字：** SSR 转义、JSON in HTML、<、</script>

**规则：** 服务端渲染注入用户数据到 HTML 须转义；HTML 内嵌 JSON 须转义 `<`/`>`（`</script>` -> `</script>`），防止用户数据包含 `</script>` 破坏标签上下文。
