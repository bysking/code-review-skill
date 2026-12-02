# 红线规则紧凑索引（自动生成，勿手改）

> 由 `scripts/build-rule-index.mjs` 从 `review-rules/*.md` 提取 🔴 条目生成。
> 每条压成一行：`ID · 标题` | 触发模式 | 判定要点。**示例代码与完整措辞见源文件**。
> 规则文件改动后重跑 `node scripts/build-rule-index.mjs`；`--check` 用于校验同步。

## react（44 条 🔴）

### red-line.md

- **CR-1** 空值与解引用 ｜ 触发：空指针、undefined、可选链、防御性编程 ｜ 访问可能为 null/undefined 的对象属性前必须做空值判断或使用可选链（?.），禁止直接解引用外部输入、API 返回、深层嵌套结构的字段。
- **CR-2** 边界条件 ｜ 触发：off-by-one、空数组、零值、负数 ｜ 循环边界、数组索引、分页计算、区间判断必须覆盖空集合、零、负数、单元素等边界。
- **CR-3** 异步与竞态 ｜ 触发：竞态、await、Promise、闭包捕获、stale closure ｜ 异步操作不得在未处理竞态的情况下直接覆盖共享状态；循环中的 await 需注意是否应并行；闭包捕获循环变量需确认取值时机。
- **CR-4** 注入 ｜ 触发：SQL 注入、命令注入、模板注入、eval ｜ 拼接 SQL、shell 命令、动态代码必须用参数化/转义机制，禁止把用户输入直接拼进字符串执行。
- **CR-5** 鉴权与越权 ｜ 触发：越权、鉴权、资源归属校验、IDOR ｜ 访问资源前必须校验当前用户对该资源的权限，不能仅依赖前端隐藏或 ID 不可猜。
- **CR-6** 敏感数据 ｜ 触发：密钥、token、PII、日志脱敏、硬编码凭证 ｜ 密钥/token 不得硬编码或写入日志；手机号、身份证、邮箱等 PII 入库/出参/日志须脱敏；前端不得存储超出必要的敏感信息。
- **CR-7** 依赖与反序列化 ｜ 触发：已知漏洞依赖、不安全反序列化、JSON.parse ｜ 不得引入已知高危漏洞的依赖；反序列化不可信数据须校验结构；JSON.parse 不可信字符串必须 try-catch。
- **CR-12** 吞异常 ｜ 触发：空 catch、吞异常、静默失败 ｜ 禁止空 catch 或仅 console.log 后继续；异常必须被处理（降级、上报、重抛）或显式标注可忽略的原因。
- **CR-18** 过宽 catch ｜ 触发：catch-all、过宽捕获、特定异常 ｜ catch 须捕获特定异常类型，禁止 catch-all。
- **CR-19** 保留异常链 ｜ 触发：异常链、cause、from、%w、原始异常 ｜ 包装异常时须保留原始异常的堆栈与原因。
- **CR-22** 禁用 ==，用 === ｜ 触发：宽松相等、==、===、隐式转换 ｜ 禁止用 == / !=，统一用 === / !==。
- **CR-24** 迭代中不得修改数组/对象 ｜ 触发：迭代中修改、splice、push、并发修改 ｜ forEach / map / for...of 迭代中不得对正在迭代的数组做增删（splice / push / pop），会导致跳过或重复元素。
- **CR-27** 菜单路由配置下发 ｜ 触发：菜单配置、路由配置、接口下发、硬编码、动态路由 ｜ 应用菜单/路由配置，除公共路由（登录、注册、404、500、健康检查等）外，业务菜单与权限路由必须通过接口/配置中心下发，禁止在代码中写死。
- **CR-28** 本地存储清理范围 ｜ 触发：localStorage、sessionStorage、IndexedDB、clear、清理范围、数据丢失 ｜ 清理本地存储前必须评估清理范围：确认是否确实需要全量清理（如彻底登出、切换账号需清空用户态），还是只需按需清理特定 key / 指定存储。
- **CR-29** 依赖变更须同步提交 lock 文件 ｜ 触发：package.json、lock 文件、package-lock.json、pnpm-lock.yaml、yarn.… ｜ 变更依赖时，**必须在同一次变更中提交对应的 lock 文件**。
- **CR-30** TOCTOU 竞争条件 ｜ 触发：Time-of-Check-to-Time-of-Use、if exists、先查后改、原子性 ｜ if exists -> operate（先检查再操作）模式在并发/异步下不安全，检查通过到实际操作之间状态可能被改。

### frontend.md

- **FCR-1** 交互元素语义 ｜ 触发：div+onClick、button、role、键盘可达、读屏 ｜ 可点击触发动作的元素必须用 <button>，禁止 <div onClick> 充当按钮。
- **FCR-4** 调试残留 ｜ 触发：console.log、debugger、死代码 ｜ 提交前清除 console.log / debugger / 注释掉的大段死代码。
- **FCR-5** 环境变量前缀 ｜ 触发：VITE_、NEXT_PUBLIC_、define、密钥泄露 ｜ 暴露给前端的变量必须用框架前缀，且不得把含密钥的服务端变量误暴露。
- **FCR-7** 敏感信息勿存 localStorage ｜ 触发：token、localStorage、XSS、httpOnly cookie ｜ token、密钥、用户敏感信息禁止明文存 localStorage/sessionStorage（XSS 可直接读取）。
- **FCR-8** 跳转白名单防 open redirect ｜ 触发：open redirect、跳转白名单、同源校验 ｜ 跳转目标来自 URL 参数/用户输入时，必须校验白名单或同源，禁止 location.href = params.redirect 直跳。
- **FCR-10** URL 协议白名单（防 javascript:/data: XSS） ｜ 触发：javascript: 协议、data: URL、href、src、XSS ｜ href / src 等属性接收用户输入或外部数据时，须校验协议白名单，禁止 javascript: / data: 协议直达渲染。
- **FCR-11** innerHTML / 直接 DOM 操作须 sanitize ｜ 触发：innerHTML、document.write、ref DOM、DOMPurify ｜ 通过 innerHTML / document.write / ref 直接操作 DOM 插入内容时，不可信内容须经 DOMPurify.sanitize() 转义。
- **FCR-13** 输出编码是安全边界（不能只靠输入校验） ｜ 触发：输入校验 vs 输出编码、安全边界、context encoding ｜ 输入校验只拒绝明显坏数据（便利层），输出编码才是防 XSS 的安全边界。
- **FCR-14** SSR 与 HTML 内 JSON 转义 ｜ 触发：SSR 转义、JSON in HTML、<、</script> ｜ 服务端渲染注入用户数据到 HTML 须转义；HTML 内嵌 JSON 须转义 </>（</script> -> </script>），防止用户数据包含 </script> 破坏标签上下文。

### react.md

- **RCR-1** Effect 依赖与清理 ｜ 触发：useEffect 依赖、清理函数、竞态、stale closure ｜ useEffect 依赖数组必须完整声明用到的外部响应式值；涉及订阅/定时器/监听必须返回清理函数；异步 Effect 须处理竞态（AbortController 或过期标志）。
- **RCR-2** 副作用位置（渲染期纯函数） ｜ 触发：渲染期副作用、纯渲染、render 期 IO ｜ 渲染函数必须保持纯函数，禁止在渲染期直接修改 DOM、发起请求、写全局状态；副作用归入 Effect 或事件处理。
- **RCR-4** 状态更新与不可变 ｜ 触发：直接 mutation、展开运算符、setState 函数式 ｜ 禁止直接修改 state 对象/数组；必须返回新引用。
- **RCR-5** 派生状态不要存 state ｜ 触发：派生状态、useState+useEffect 同步、冗余 state ｜ 可由现有 state/props 计算得出的值，禁止再存一份 state 手动同步。
- **RCR-8** 受控/非受控一致性 ｜ 触发：受控、非受控、value/onChange、defaultValue、双向同步 ｜ 组件 Props 必须明确受控或非受控契约。
- **RCR-12** 类型安全 ｜ 触发：any、非空断言、类型断言 ｜ 禁止滥用 any；避免不必要的 as 断言与 ! 非空断言，优先收窄类型（类型守卫、可选链）。
- **RCR-14** Context 值未 memo 导致全量渲染 ｜ 触发：Context、value、useMemo、全量重渲染 ｜ Context value 若是对象/数组，必须 useMemo，否则 Provider 每次 render 都会让所有 consumer 重渲染。
- **RCR-17** 危险 API ｜ 触发：dangerouslySetInnerHTML、eval、innerHTML ｜ dangerouslySetInnerHTML / innerHTML 处理的内容必须经过转义或确认来源可信，禁止直接注入不可信字符串。
- **RCR-19** Hooks 不得在条件/循环中调用 ｜ 触发：Rules of Hooks、条件调用、循环调用、Hook 顺序 ｜ Hooks必须在组件顶层无条件调用，禁止放在 if/循环/嵌套函数里。
- **RCR-20** 组件不得定义在另一组件内部 ｜ 触发：内嵌组件定义、重新挂载、状态丢失 ｜ 禁止在组件函数体内定义另一个组件并渲染。
- **RCR-22** useActionState 须返回新 state（非 setState） ｜ 触发：useActionState、React 19 Actions、return state ｜ React 19 useActionState 的 action 函数须通过 return 返回新 state，不得在其中调用 setState。
- **RCR-23** useFormStatus 须在子组件调用 ｜ 触发：useFormStatus、form 子组件、React 19 ｜ useFormStatus 必须在 <form> 的子组件（如提交按钮组件）内调用，不得在与 <form> 同一组件中调用（同组件读不到 pending 状态）。
- **RCR-24** useOptimistic 不得用于关键操作 ｜ 触发：useOptimistic、乐观更新、支付、删除、回滚 ｜ useOptimistic 不得用于关键/不可逆操作（支付、删除、扣款）。
- **RCR-26** Suspense 须配 Error Boundary ｜ 触发：Suspense、Error Boundary、加载失败、崩溃 ｜ Suspense 边界须配 Error Boundary。
- **RCR-27** use() 不得每次渲染接收新 Promise ｜ 触发：use() Hook、Promise、无限重渲染 ｜ React 19 use() Hook 接收的 Promise 须是缓存引用（由 cache/Resource 缓存），禁止每次渲染创建新 Promise，否则触发无限重渲染。

### team-conventions.md

- **TCR-6** 单向数据流 ｜ 触发：单向数据流、父子传值、props 修改、直接改 props ｜ 父子组件之间传值与改值保持单向数据流：子组件通过 props 接收，通过回调（onChange / Vue emit）通知父组件修改，禁止子组件直接修改父组件传入的 props。
- **TCR-7** 防御性编程与错误边界 ｜ 触发：try-catch、解构容错、数组守卫、可选链、JSON.parse ｜ JSON.stringify / JSON.parse 必须包 try-catch，不可信字符串解析失败会抛错阻断
- **TCR-8** 样式作用域 ｜ 触发：样式覆写、自定义 class、scoped、样式污染 ｜ 覆盖第三方/公共组件样式时，必须通过自定义 class 类名选中目标，禁止直接覆盖组件原生效类名（组件升级/替换时会打破）
- **TCR-11** 提交类按钮须防重复提交 ｜ 触发：重复提交、防抖、loading、HcnLoadingButton、双击 ｜ 提交类按钮（下单、支付、保存、发布、审批等会写数据的动作）必须做防重复提交：使用团队 @viatris/hcn-cmpts/HcnLoadingButton，或等价的「请求期间禁用 + loading 态 + 幂等键」实现。

## vue（35 条 🔴）

### red-line.md

- **CR-1** 空值与解引用 ｜ 触发：空指针、undefined、可选链、防御性编程 ｜ 访问可能为 null/undefined 的对象属性前必须做空值判断或使用可选链（?.），禁止直接解引用外部输入、API 返回、深层嵌套结构的字段。
- **CR-2** 边界条件 ｜ 触发：off-by-one、空数组、零值、负数 ｜ 循环边界、数组索引、分页计算、区间判断必须覆盖空集合、零、负数、单元素等边界。
- **CR-3** 异步与竞态 ｜ 触发：竞态、await、Promise、闭包捕获、stale closure ｜ 异步操作不得在未处理竞态的情况下直接覆盖共享状态；循环中的 await 需注意是否应并行；闭包捕获循环变量需确认取值时机。
- **CR-4** 注入 ｜ 触发：SQL 注入、命令注入、模板注入、eval ｜ 拼接 SQL、shell 命令、动态代码必须用参数化/转义机制，禁止把用户输入直接拼进字符串执行。
- **CR-5** 鉴权与越权 ｜ 触发：越权、鉴权、资源归属校验、IDOR ｜ 访问资源前必须校验当前用户对该资源的权限，不能仅依赖前端隐藏或 ID 不可猜。
- **CR-6** 敏感数据 ｜ 触发：密钥、token、PII、日志脱敏、硬编码凭证 ｜ 密钥/token 不得硬编码或写入日志；手机号、身份证、邮箱等 PII 入库/出参/日志须脱敏；前端不得存储超出必要的敏感信息。
- **CR-7** 依赖与反序列化 ｜ 触发：已知漏洞依赖、不安全反序列化、JSON.parse ｜ 不得引入已知高危漏洞的依赖；反序列化不可信数据须校验结构；JSON.parse 不可信字符串必须 try-catch。
- **CR-12** 吞异常 ｜ 触发：空 catch、吞异常、静默失败 ｜ 禁止空 catch 或仅 console.log 后继续；异常必须被处理（降级、上报、重抛）或显式标注可忽略的原因。
- **CR-18** 过宽 catch ｜ 触发：catch-all、过宽捕获、特定异常 ｜ catch 须捕获特定异常类型，禁止 catch-all。
- **CR-19** 保留异常链 ｜ 触发：异常链、cause、from、%w、原始异常 ｜ 包装异常时须保留原始异常的堆栈与原因。
- **CR-22** 禁用 ==，用 === ｜ 触发：宽松相等、==、===、隐式转换 ｜ 禁止用 == / !=，统一用 === / !==。
- **CR-24** 迭代中不得修改数组/对象 ｜ 触发：迭代中修改、splice、push、并发修改 ｜ forEach / map / for...of 迭代中不得对正在迭代的数组做增删（splice / push / pop），会导致跳过或重复元素。
- **CR-27** 菜单路由配置下发 ｜ 触发：菜单配置、路由配置、接口下发、硬编码、动态路由 ｜ 应用菜单/路由配置，除公共路由（登录、注册、404、500、健康检查等）外，业务菜单与权限路由必须通过接口/配置中心下发，禁止在代码中写死。
- **CR-28** 本地存储清理范围 ｜ 触发：localStorage、sessionStorage、IndexedDB、clear、清理范围、数据丢失 ｜ 清理本地存储前必须评估清理范围：确认是否确实需要全量清理（如彻底登出、切换账号需清空用户态），还是只需按需清理特定 key / 指定存储。
- **CR-29** 依赖变更须同步提交 lock 文件 ｜ 触发：package.json、lock 文件、package-lock.json、pnpm-lock.yaml、yarn.… ｜ 变更依赖时，**必须在同一次变更中提交对应的 lock 文件**。
- **CR-30** TOCTOU 竞争条件 ｜ 触发：Time-of-Check-to-Time-of-Use、if exists、先查后改、原子性 ｜ if exists -> operate（先检查再操作）模式在并发/异步下不安全，检查通过到实际操作之间状态可能被改。

### frontend.md

- **FCR-1** 交互元素语义 ｜ 触发：div+onClick、button、role、键盘可达、读屏 ｜ 可点击触发动作的元素必须用 <button>，禁止 <div onClick> 充当按钮。
- **FCR-4** 调试残留 ｜ 触发：console.log、debugger、死代码 ｜ 提交前清除 console.log / debugger / 注释掉的大段死代码。
- **FCR-5** 环境变量前缀 ｜ 触发：VITE_、NEXT_PUBLIC_、define、密钥泄露 ｜ 暴露给前端的变量必须用框架前缀，且不得把含密钥的服务端变量误暴露。
- **FCR-7** 敏感信息勿存 localStorage ｜ 触发：token、localStorage、XSS、httpOnly cookie ｜ token、密钥、用户敏感信息禁止明文存 localStorage/sessionStorage（XSS 可直接读取）。
- **FCR-8** 跳转白名单防 open redirect ｜ 触发：open redirect、跳转白名单、同源校验 ｜ 跳转目标来自 URL 参数/用户输入时，必须校验白名单或同源，禁止 location.href = params.redirect 直跳。
- **FCR-10** URL 协议白名单（防 javascript:/data: XSS） ｜ 触发：javascript: 协议、data: URL、href、src、XSS ｜ href / src 等属性接收用户输入或外部数据时，须校验协议白名单，禁止 javascript: / data: 协议直达渲染。
- **FCR-11** innerHTML / 直接 DOM 操作须 sanitize ｜ 触发：innerHTML、document.write、ref DOM、DOMPurify ｜ 通过 innerHTML / document.write / ref 直接操作 DOM 插入内容时，不可信内容须经 DOMPurify.sanitize() 转义。
- **FCR-13** 输出编码是安全边界（不能只靠输入校验） ｜ 触发：输入校验 vs 输出编码、安全边界、context encoding ｜ 输入校验只拒绝明显坏数据（便利层），输出编码才是防 XSS 的安全边界。
- **FCR-14** SSR 与 HTML 内 JSON 转义 ｜ 触发：SSR 转义、JSON in HTML、<、</script> ｜ 服务端渲染注入用户数据到 HTML 须转义；HTML 内嵌 JSON 须转义 </>（</script> -> </script>），防止用户数据包含 </script> 破坏标签上下文。

### vue.md

- **VCR-1** 响应式正确性 ｜ 触发：reactivity、reactive、ref、解构丢失响应式 ｜ reactive 对象禁止解构后单独使用（丢失响应式），需用 toRefs；新增对象属性须用能触发响应式的方式。
- **VCR-2** 副作用清理 ｜ 触发：watch、onUnmounted、副作用清理 ｜ watch / watchEffect 中注册的副作用（定时器、订阅、监听）须在 onUnmounted / onScopeDispose 中清理。
- **VCR-4** v-html ｜ 触发：v-html、XSS ｜ v-html 内容必须确认来源可信或经过转义，禁止直接注入不可信字符串。
- **VCR-6** props 传给 composable 须保持响应式 ｜ 触发：props、composable、toRef、响应式丢失 ｜ 把 props.x 传给 composable / watch 时，禁止直接传值（丢响应式），须用 () => props.x 或 toRef(props, 'x')。
- **VCR-7** async watch 须用 onCleanup 防竞态 ｜ 触发：watch async、onCleanup、竞态、过期响应 ｜ watch 的 async 回调须用第三参数 onCleanup 丢弃过期响应（前一次请求未完成时新请求发起），避免后发先至覆盖最新状态。
- **VCR-8** computed 不得有副作用 ｜ 触发：computed 副作用、纯函数、mutation ｜ computed 必须是纯函数，禁止在其中执行副作用（修改状态、发请求、写 DOM）。

### team-conventions.md

- **TCR-6** 单向数据流 ｜ 触发：单向数据流、父子传值、props 修改、直接改 props ｜ 父子组件之间传值与改值保持单向数据流：子组件通过 props 接收，通过回调（onChange / Vue emit）通知父组件修改，禁止子组件直接修改父组件传入的 props。
- **TCR-7** 防御性编程与错误边界 ｜ 触发：try-catch、解构容错、数组守卫、可选链、JSON.parse ｜ JSON.stringify / JSON.parse 必须包 try-catch，不可信字符串解析失败会抛错阻断
- **TCR-8** 样式作用域 ｜ 触发：样式覆写、自定义 class、scoped、样式污染 ｜ 覆盖第三方/公共组件样式时，必须通过自定义 class 类名选中目标，禁止直接覆盖组件原生效类名（组件升级/替换时会打破）
- **TCR-11** 提交类按钮须防重复提交 ｜ 触发：重复提交、防抖、loading、HcnLoadingButton、双击 ｜ 提交类按钮（下单、支付、保存、发布、审批等会写数据的动作）必须做防重复提交：使用团队 @viatris/hcn-cmpts/HcnLoadingButton，或等价的「请求期间禁用 + loading 态 + 幂等键」实现。

## frontend（29 条 🔴）

### red-line.md

- **CR-1** 空值与解引用 ｜ 触发：空指针、undefined、可选链、防御性编程 ｜ 访问可能为 null/undefined 的对象属性前必须做空值判断或使用可选链（?.），禁止直接解引用外部输入、API 返回、深层嵌套结构的字段。
- **CR-2** 边界条件 ｜ 触发：off-by-one、空数组、零值、负数 ｜ 循环边界、数组索引、分页计算、区间判断必须覆盖空集合、零、负数、单元素等边界。
- **CR-3** 异步与竞态 ｜ 触发：竞态、await、Promise、闭包捕获、stale closure ｜ 异步操作不得在未处理竞态的情况下直接覆盖共享状态；循环中的 await 需注意是否应并行；闭包捕获循环变量需确认取值时机。
- **CR-4** 注入 ｜ 触发：SQL 注入、命令注入、模板注入、eval ｜ 拼接 SQL、shell 命令、动态代码必须用参数化/转义机制，禁止把用户输入直接拼进字符串执行。
- **CR-5** 鉴权与越权 ｜ 触发：越权、鉴权、资源归属校验、IDOR ｜ 访问资源前必须校验当前用户对该资源的权限，不能仅依赖前端隐藏或 ID 不可猜。
- **CR-6** 敏感数据 ｜ 触发：密钥、token、PII、日志脱敏、硬编码凭证 ｜ 密钥/token 不得硬编码或写入日志；手机号、身份证、邮箱等 PII 入库/出参/日志须脱敏；前端不得存储超出必要的敏感信息。
- **CR-7** 依赖与反序列化 ｜ 触发：已知漏洞依赖、不安全反序列化、JSON.parse ｜ 不得引入已知高危漏洞的依赖；反序列化不可信数据须校验结构；JSON.parse 不可信字符串必须 try-catch。
- **CR-12** 吞异常 ｜ 触发：空 catch、吞异常、静默失败 ｜ 禁止空 catch 或仅 console.log 后继续；异常必须被处理（降级、上报、重抛）或显式标注可忽略的原因。
- **CR-18** 过宽 catch ｜ 触发：catch-all、过宽捕获、特定异常 ｜ catch 须捕获特定异常类型，禁止 catch-all。
- **CR-19** 保留异常链 ｜ 触发：异常链、cause、from、%w、原始异常 ｜ 包装异常时须保留原始异常的堆栈与原因。
- **CR-22** 禁用 ==，用 === ｜ 触发：宽松相等、==、===、隐式转换 ｜ 禁止用 == / !=，统一用 === / !==。
- **CR-24** 迭代中不得修改数组/对象 ｜ 触发：迭代中修改、splice、push、并发修改 ｜ forEach / map / for...of 迭代中不得对正在迭代的数组做增删（splice / push / pop），会导致跳过或重复元素。
- **CR-27** 菜单路由配置下发 ｜ 触发：菜单配置、路由配置、接口下发、硬编码、动态路由 ｜ 应用菜单/路由配置，除公共路由（登录、注册、404、500、健康检查等）外，业务菜单与权限路由必须通过接口/配置中心下发，禁止在代码中写死。
- **CR-28** 本地存储清理范围 ｜ 触发：localStorage、sessionStorage、IndexedDB、clear、清理范围、数据丢失 ｜ 清理本地存储前必须评估清理范围：确认是否确实需要全量清理（如彻底登出、切换账号需清空用户态），还是只需按需清理特定 key / 指定存储。
- **CR-29** 依赖变更须同步提交 lock 文件 ｜ 触发：package.json、lock 文件、package-lock.json、pnpm-lock.yaml、yarn.… ｜ 变更依赖时，**必须在同一次变更中提交对应的 lock 文件**。
- **CR-30** TOCTOU 竞争条件 ｜ 触发：Time-of-Check-to-Time-of-Use、if exists、先查后改、原子性 ｜ if exists -> operate（先检查再操作）模式在并发/异步下不安全，检查通过到实际操作之间状态可能被改。

### frontend.md

- **FCR-1** 交互元素语义 ｜ 触发：div+onClick、button、role、键盘可达、读屏 ｜ 可点击触发动作的元素必须用 <button>，禁止 <div onClick> 充当按钮。
- **FCR-4** 调试残留 ｜ 触发：console.log、debugger、死代码 ｜ 提交前清除 console.log / debugger / 注释掉的大段死代码。
- **FCR-5** 环境变量前缀 ｜ 触发：VITE_、NEXT_PUBLIC_、define、密钥泄露 ｜ 暴露给前端的变量必须用框架前缀，且不得把含密钥的服务端变量误暴露。
- **FCR-7** 敏感信息勿存 localStorage ｜ 触发：token、localStorage、XSS、httpOnly cookie ｜ token、密钥、用户敏感信息禁止明文存 localStorage/sessionStorage（XSS 可直接读取）。
- **FCR-8** 跳转白名单防 open redirect ｜ 触发：open redirect、跳转白名单、同源校验 ｜ 跳转目标来自 URL 参数/用户输入时，必须校验白名单或同源，禁止 location.href = params.redirect 直跳。
- **FCR-10** URL 协议白名单（防 javascript:/data: XSS） ｜ 触发：javascript: 协议、data: URL、href、src、XSS ｜ href / src 等属性接收用户输入或外部数据时，须校验协议白名单，禁止 javascript: / data: 协议直达渲染。
- **FCR-11** innerHTML / 直接 DOM 操作须 sanitize ｜ 触发：innerHTML、document.write、ref DOM、DOMPurify ｜ 通过 innerHTML / document.write / ref 直接操作 DOM 插入内容时，不可信内容须经 DOMPurify.sanitize() 转义。
- **FCR-13** 输出编码是安全边界（不能只靠输入校验） ｜ 触发：输入校验 vs 输出编码、安全边界、context encoding ｜ 输入校验只拒绝明显坏数据（便利层），输出编码才是防 XSS 的安全边界。
- **FCR-14** SSR 与 HTML 内 JSON 转义 ｜ 触发：SSR 转义、JSON in HTML、<、</script> ｜ 服务端渲染注入用户数据到 HTML 须转义；HTML 内嵌 JSON 须转义 </>（</script> -> </script>），防止用户数据包含 </script> 破坏标签上下文。

### team-conventions.md

- **TCR-6** 单向数据流 ｜ 触发：单向数据流、父子传值、props 修改、直接改 props ｜ 父子组件之间传值与改值保持单向数据流：子组件通过 props 接收，通过回调（onChange / Vue emit）通知父组件修改，禁止子组件直接修改父组件传入的 props。
- **TCR-7** 防御性编程与错误边界 ｜ 触发：try-catch、解构容错、数组守卫、可选链、JSON.parse ｜ JSON.stringify / JSON.parse 必须包 try-catch，不可信字符串解析失败会抛错阻断
- **TCR-8** 样式作用域 ｜ 触发：样式覆写、自定义 class、scoped、样式污染 ｜ 覆盖第三方/公共组件样式时，必须通过自定义 class 类名选中目标，禁止直接覆盖组件原生效类名（组件升级/替换时会打破）
- **TCR-11** 提交类按钮须防重复提交 ｜ 触发：重复提交、防抖、loading、HcnLoadingButton、双击 ｜ 提交类按钮（下单、支付、保存、发布、审批等会写数据的动作）必须做防重复提交：使用团队 @viatris/hcn-cmpts/HcnLoadingButton，或等价的「请求期间禁用 + loading 态 + 幂等键」实现。

## backend（26 条 🔴）

### red-line.md

- **CR-1** 空值与解引用 ｜ 触发：空指针、undefined、可选链、防御性编程 ｜ 访问可能为 null/undefined 的对象属性前必须做空值判断或使用可选链（?.），禁止直接解引用外部输入、API 返回、深层嵌套结构的字段。
- **CR-2** 边界条件 ｜ 触发：off-by-one、空数组、零值、负数 ｜ 循环边界、数组索引、分页计算、区间判断必须覆盖空集合、零、负数、单元素等边界。
- **CR-3** 异步与竞态 ｜ 触发：竞态、await、Promise、闭包捕获、stale closure ｜ 异步操作不得在未处理竞态的情况下直接覆盖共享状态；循环中的 await 需注意是否应并行；闭包捕获循环变量需确认取值时机。
- **CR-4** 注入 ｜ 触发：SQL 注入、命令注入、模板注入、eval ｜ 拼接 SQL、shell 命令、动态代码必须用参数化/转义机制，禁止把用户输入直接拼进字符串执行。
- **CR-5** 鉴权与越权 ｜ 触发：越权、鉴权、资源归属校验、IDOR ｜ 访问资源前必须校验当前用户对该资源的权限，不能仅依赖前端隐藏或 ID 不可猜。
- **CR-6** 敏感数据 ｜ 触发：密钥、token、PII、日志脱敏、硬编码凭证 ｜ 密钥/token 不得硬编码或写入日志；手机号、身份证、邮箱等 PII 入库/出参/日志须脱敏；前端不得存储超出必要的敏感信息。
- **CR-7** 依赖与反序列化 ｜ 触发：已知漏洞依赖、不安全反序列化、JSON.parse ｜ 不得引入已知高危漏洞的依赖；反序列化不可信数据须校验结构；JSON.parse 不可信字符串必须 try-catch。
- **CR-12** 吞异常 ｜ 触发：空 catch、吞异常、静默失败 ｜ 禁止空 catch 或仅 console.log 后继续；异常必须被处理（降级、上报、重抛）或显式标注可忽略的原因。
- **CR-18** 过宽 catch ｜ 触发：catch-all、过宽捕获、特定异常 ｜ catch 须捕获特定异常类型，禁止 catch-all。
- **CR-19** 保留异常链 ｜ 触发：异常链、cause、from、%w、原始异常 ｜ 包装异常时须保留原始异常的堆栈与原因。
- **CR-22** 禁用 ==，用 === ｜ 触发：宽松相等、==、===、隐式转换 ｜ 禁止用 == / !=，统一用 === / !==。
- **CR-24** 迭代中不得修改数组/对象 ｜ 触发：迭代中修改、splice、push、并发修改 ｜ forEach / map / for...of 迭代中不得对正在迭代的数组做增删（splice / push / pop），会导致跳过或重复元素。
- **CR-27** 菜单路由配置下发 ｜ 触发：菜单配置、路由配置、接口下发、硬编码、动态路由 ｜ 应用菜单/路由配置，除公共路由（登录、注册、404、500、健康检查等）外，业务菜单与权限路由必须通过接口/配置中心下发，禁止在代码中写死。
- **CR-28** 本地存储清理范围 ｜ 触发：localStorage、sessionStorage、IndexedDB、clear、清理范围、数据丢失 ｜ 清理本地存储前必须评估清理范围：确认是否确实需要全量清理（如彻底登出、切换账号需清空用户态），还是只需按需清理特定 key / 指定存储。
- **CR-29** 依赖变更须同步提交 lock 文件 ｜ 触发：package.json、lock 文件、package-lock.json、pnpm-lock.yaml、yarn.… ｜ 变更依赖时，**必须在同一次变更中提交对应的 lock 文件**。
- **CR-30** TOCTOU 竞争条件 ｜ 触发：Time-of-Check-to-Time-of-Use、if exists、先查后改、原子性 ｜ if exists -> operate（先检查再操作）模式在并发/异步下不安全，检查通过到实际操作之间状态可能被改。

### backend.md

- **BCR-1** 输入校验 ｜ 触发：参数校验、边界、类型 ｜ 所有外部输入（HTTP 参数、消息体、RPC 入参）必须在入口校验类型、长度、范围、格式，不信任客户端。
- **BCR-2** 事务与一致性 ｜ 触发：事务边界、原子性、并发更新 ｜ 跨表/跨服务写操作须有事务或补偿机制；并发更新共享资源须加锁或乐观版本控制，避免丢失更新。
- **BCR-3** 资源关闭 ｜ 触发：连接、句柄、try-with-resources、defer ｜ 数据库连接、文件句柄、网络连接必须确保关闭。
- **BCR-7** Goroutine/Task 泄漏 ｜ 触发：goroutine 泄漏、task 泄漏、退出机制、context ｜ 启动的并发任务必须有明确退出机制，禁止 fire-and-forget。
- **BCR-8** async 中不得阻塞 ｜ 触发：事件循环阻塞、同步 IO、spawn_blocking、to_thread ｜ async 函数中禁止执行阻塞操作，会卡死事件循环。
- **BCR-10** 取消传播 ｜ 触发：取消传播、context、CancellationToken、AbortController ｜ 取消信号须正确传播到所有子任务：Go context.Context 贯穿调用链、C# CancellationToken、Python 取消 Task、Node AbortController。
- **BCR-13** 死锁防护 ｜ 触发：死锁、锁顺序、tryLock、嵌套锁 ｜ 多锁场景须保证锁获取顺序一致（所有代码按相同顺序获取锁）；避免嵌套锁；长持有锁用 tryLock 带超时。

### backend-team-conventions.md

- **BTCR-2** 统一返回结构与错误码 ｜ 触发：返回结构、错误码、统一响应 ｜ 接口返回须遵循团队统一响应结构，错误须映射到团队错误码表，禁止各接口自定义返回格式。
- **BTCR-3** 配置管理 ｜ 触发：硬编码、配置中心、环境变量 ｜ 数据库连接、第三方密钥、业务可调参数禁止硬编码在源码，须走配置中心或环境变量；不同环境（dev/test/prod）配置隔离。
- **BTCR-4** 日志规范 ｜ 触发：traceId、敏感信息、日志级别 ｜ 关键链路日志须携带 traceId/请求标识贯穿调用链；按级别（DEBUG/INFO/WARN/ERROR）合理使用；禁止打印密钥、完整 token、PII 明文（须脱敏）。

## fullstack（39 条 🔴）

### red-line.md

- **CR-1** 空值与解引用 ｜ 触发：空指针、undefined、可选链、防御性编程 ｜ 访问可能为 null/undefined 的对象属性前必须做空值判断或使用可选链（?.），禁止直接解引用外部输入、API 返回、深层嵌套结构的字段。
- **CR-2** 边界条件 ｜ 触发：off-by-one、空数组、零值、负数 ｜ 循环边界、数组索引、分页计算、区间判断必须覆盖空集合、零、负数、单元素等边界。
- **CR-3** 异步与竞态 ｜ 触发：竞态、await、Promise、闭包捕获、stale closure ｜ 异步操作不得在未处理竞态的情况下直接覆盖共享状态；循环中的 await 需注意是否应并行；闭包捕获循环变量需确认取值时机。
- **CR-4** 注入 ｜ 触发：SQL 注入、命令注入、模板注入、eval ｜ 拼接 SQL、shell 命令、动态代码必须用参数化/转义机制，禁止把用户输入直接拼进字符串执行。
- **CR-5** 鉴权与越权 ｜ 触发：越权、鉴权、资源归属校验、IDOR ｜ 访问资源前必须校验当前用户对该资源的权限，不能仅依赖前端隐藏或 ID 不可猜。
- **CR-6** 敏感数据 ｜ 触发：密钥、token、PII、日志脱敏、硬编码凭证 ｜ 密钥/token 不得硬编码或写入日志；手机号、身份证、邮箱等 PII 入库/出参/日志须脱敏；前端不得存储超出必要的敏感信息。
- **CR-7** 依赖与反序列化 ｜ 触发：已知漏洞依赖、不安全反序列化、JSON.parse ｜ 不得引入已知高危漏洞的依赖；反序列化不可信数据须校验结构；JSON.parse 不可信字符串必须 try-catch。
- **CR-12** 吞异常 ｜ 触发：空 catch、吞异常、静默失败 ｜ 禁止空 catch 或仅 console.log 后继续；异常必须被处理（降级、上报、重抛）或显式标注可忽略的原因。
- **CR-18** 过宽 catch ｜ 触发：catch-all、过宽捕获、特定异常 ｜ catch 须捕获特定异常类型，禁止 catch-all。
- **CR-19** 保留异常链 ｜ 触发：异常链、cause、from、%w、原始异常 ｜ 包装异常时须保留原始异常的堆栈与原因。
- **CR-22** 禁用 ==，用 === ｜ 触发：宽松相等、==、===、隐式转换 ｜ 禁止用 == / !=，统一用 === / !==。
- **CR-24** 迭代中不得修改数组/对象 ｜ 触发：迭代中修改、splice、push、并发修改 ｜ forEach / map / for...of 迭代中不得对正在迭代的数组做增删（splice / push / pop），会导致跳过或重复元素。
- **CR-27** 菜单路由配置下发 ｜ 触发：菜单配置、路由配置、接口下发、硬编码、动态路由 ｜ 应用菜单/路由配置，除公共路由（登录、注册、404、500、健康检查等）外，业务菜单与权限路由必须通过接口/配置中心下发，禁止在代码中写死。
- **CR-28** 本地存储清理范围 ｜ 触发：localStorage、sessionStorage、IndexedDB、clear、清理范围、数据丢失 ｜ 清理本地存储前必须评估清理范围：确认是否确实需要全量清理（如彻底登出、切换账号需清空用户态），还是只需按需清理特定 key / 指定存储。
- **CR-29** 依赖变更须同步提交 lock 文件 ｜ 触发：package.json、lock 文件、package-lock.json、pnpm-lock.yaml、yarn.… ｜ 变更依赖时，**必须在同一次变更中提交对应的 lock 文件**。
- **CR-30** TOCTOU 竞争条件 ｜ 触发：Time-of-Check-to-Time-of-Use、if exists、先查后改、原子性 ｜ if exists -> operate（先检查再操作）模式在并发/异步下不安全，检查通过到实际操作之间状态可能被改。

### frontend.md

- **FCR-1** 交互元素语义 ｜ 触发：div+onClick、button、role、键盘可达、读屏 ｜ 可点击触发动作的元素必须用 <button>，禁止 <div onClick> 充当按钮。
- **FCR-4** 调试残留 ｜ 触发：console.log、debugger、死代码 ｜ 提交前清除 console.log / debugger / 注释掉的大段死代码。
- **FCR-5** 环境变量前缀 ｜ 触发：VITE_、NEXT_PUBLIC_、define、密钥泄露 ｜ 暴露给前端的变量必须用框架前缀，且不得把含密钥的服务端变量误暴露。
- **FCR-7** 敏感信息勿存 localStorage ｜ 触发：token、localStorage、XSS、httpOnly cookie ｜ token、密钥、用户敏感信息禁止明文存 localStorage/sessionStorage（XSS 可直接读取）。
- **FCR-8** 跳转白名单防 open redirect ｜ 触发：open redirect、跳转白名单、同源校验 ｜ 跳转目标来自 URL 参数/用户输入时，必须校验白名单或同源，禁止 location.href = params.redirect 直跳。
- **FCR-10** URL 协议白名单（防 javascript:/data: XSS） ｜ 触发：javascript: 协议、data: URL、href、src、XSS ｜ href / src 等属性接收用户输入或外部数据时，须校验协议白名单，禁止 javascript: / data: 协议直达渲染。
- **FCR-11** innerHTML / 直接 DOM 操作须 sanitize ｜ 触发：innerHTML、document.write、ref DOM、DOMPurify ｜ 通过 innerHTML / document.write / ref 直接操作 DOM 插入内容时，不可信内容须经 DOMPurify.sanitize() 转义。
- **FCR-13** 输出编码是安全边界（不能只靠输入校验） ｜ 触发：输入校验 vs 输出编码、安全边界、context encoding ｜ 输入校验只拒绝明显坏数据（便利层），输出编码才是防 XSS 的安全边界。
- **FCR-14** SSR 与 HTML 内 JSON 转义 ｜ 触发：SSR 转义、JSON in HTML、<、</script> ｜ 服务端渲染注入用户数据到 HTML 须转义；HTML 内嵌 JSON 须转义 </>（</script> -> </script>），防止用户数据包含 </script> 破坏标签上下文。

### backend.md

- **BCR-1** 输入校验 ｜ 触发：参数校验、边界、类型 ｜ 所有外部输入（HTTP 参数、消息体、RPC 入参）必须在入口校验类型、长度、范围、格式，不信任客户端。
- **BCR-2** 事务与一致性 ｜ 触发：事务边界、原子性、并发更新 ｜ 跨表/跨服务写操作须有事务或补偿机制；并发更新共享资源须加锁或乐观版本控制，避免丢失更新。
- **BCR-3** 资源关闭 ｜ 触发：连接、句柄、try-with-resources、defer ｜ 数据库连接、文件句柄、网络连接必须确保关闭。
- **BCR-7** Goroutine/Task 泄漏 ｜ 触发：goroutine 泄漏、task 泄漏、退出机制、context ｜ 启动的并发任务必须有明确退出机制，禁止 fire-and-forget。
- **BCR-8** async 中不得阻塞 ｜ 触发：事件循环阻塞、同步 IO、spawn_blocking、to_thread ｜ async 函数中禁止执行阻塞操作，会卡死事件循环。
- **BCR-10** 取消传播 ｜ 触发：取消传播、context、CancellationToken、AbortController ｜ 取消信号须正确传播到所有子任务：Go context.Context 贯穿调用链、C# CancellationToken、Python 取消 Task、Node AbortController。
- **BCR-13** 死锁防护 ｜ 触发：死锁、锁顺序、tryLock、嵌套锁 ｜ 多锁场景须保证锁获取顺序一致（所有代码按相同顺序获取锁）；避免嵌套锁；长持有锁用 tryLock 带超时。

### team-conventions.md

- **TCR-6** 单向数据流 ｜ 触发：单向数据流、父子传值、props 修改、直接改 props ｜ 父子组件之间传值与改值保持单向数据流：子组件通过 props 接收，通过回调（onChange / Vue emit）通知父组件修改，禁止子组件直接修改父组件传入的 props。
- **TCR-7** 防御性编程与错误边界 ｜ 触发：try-catch、解构容错、数组守卫、可选链、JSON.parse ｜ JSON.stringify / JSON.parse 必须包 try-catch，不可信字符串解析失败会抛错阻断
- **TCR-8** 样式作用域 ｜ 触发：样式覆写、自定义 class、scoped、样式污染 ｜ 覆盖第三方/公共组件样式时，必须通过自定义 class 类名选中目标，禁止直接覆盖组件原生效类名（组件升级/替换时会打破）
- **TCR-11** 提交类按钮须防重复提交 ｜ 触发：重复提交、防抖、loading、HcnLoadingButton、双击 ｜ 提交类按钮（下单、支付、保存、发布、审批等会写数据的动作）必须做防重复提交：使用团队 @viatris/hcn-cmpts/HcnLoadingButton，或等价的「请求期间禁用 + loading 态 + 幂等键」实现。

### backend-team-conventions.md

- **BTCR-2** 统一返回结构与错误码 ｜ 触发：返回结构、错误码、统一响应 ｜ 接口返回须遵循团队统一响应结构，错误须映射到团队错误码表，禁止各接口自定义返回格式。
- **BTCR-3** 配置管理 ｜ 触发：硬编码、配置中心、环境变量 ｜ 数据库连接、第三方密钥、业务可调参数禁止硬编码在源码，须走配置中心或环境变量；不同环境（dev/test/prod）配置隔离。
- **BTCR-4** 日志规范 ｜ 触发：traceId、敏感信息、日志级别 ｜ 关键链路日志须携带 traceId/请求标识贯穿调用链；按级别（DEBUG/INFO/WARN/ERROR）合理使用；禁止打印密钥、完整 token、PII 明文（须脱敏）。

## unknown（16 条 🔴）

### red-line.md

- **CR-1** 空值与解引用 ｜ 触发：空指针、undefined、可选链、防御性编程 ｜ 访问可能为 null/undefined 的对象属性前必须做空值判断或使用可选链（?.），禁止直接解引用外部输入、API 返回、深层嵌套结构的字段。
- **CR-2** 边界条件 ｜ 触发：off-by-one、空数组、零值、负数 ｜ 循环边界、数组索引、分页计算、区间判断必须覆盖空集合、零、负数、单元素等边界。
- **CR-3** 异步与竞态 ｜ 触发：竞态、await、Promise、闭包捕获、stale closure ｜ 异步操作不得在未处理竞态的情况下直接覆盖共享状态；循环中的 await 需注意是否应并行；闭包捕获循环变量需确认取值时机。
- **CR-4** 注入 ｜ 触发：SQL 注入、命令注入、模板注入、eval ｜ 拼接 SQL、shell 命令、动态代码必须用参数化/转义机制，禁止把用户输入直接拼进字符串执行。
- **CR-5** 鉴权与越权 ｜ 触发：越权、鉴权、资源归属校验、IDOR ｜ 访问资源前必须校验当前用户对该资源的权限，不能仅依赖前端隐藏或 ID 不可猜。
- **CR-6** 敏感数据 ｜ 触发：密钥、token、PII、日志脱敏、硬编码凭证 ｜ 密钥/token 不得硬编码或写入日志；手机号、身份证、邮箱等 PII 入库/出参/日志须脱敏；前端不得存储超出必要的敏感信息。
- **CR-7** 依赖与反序列化 ｜ 触发：已知漏洞依赖、不安全反序列化、JSON.parse ｜ 不得引入已知高危漏洞的依赖；反序列化不可信数据须校验结构；JSON.parse 不可信字符串必须 try-catch。
- **CR-12** 吞异常 ｜ 触发：空 catch、吞异常、静默失败 ｜ 禁止空 catch 或仅 console.log 后继续；异常必须被处理（降级、上报、重抛）或显式标注可忽略的原因。
- **CR-18** 过宽 catch ｜ 触发：catch-all、过宽捕获、特定异常 ｜ catch 须捕获特定异常类型，禁止 catch-all。
- **CR-19** 保留异常链 ｜ 触发：异常链、cause、from、%w、原始异常 ｜ 包装异常时须保留原始异常的堆栈与原因。
- **CR-22** 禁用 ==，用 === ｜ 触发：宽松相等、==、===、隐式转换 ｜ 禁止用 == / !=，统一用 === / !==。
- **CR-24** 迭代中不得修改数组/对象 ｜ 触发：迭代中修改、splice、push、并发修改 ｜ forEach / map / for...of 迭代中不得对正在迭代的数组做增删（splice / push / pop），会导致跳过或重复元素。
- **CR-27** 菜单路由配置下发 ｜ 触发：菜单配置、路由配置、接口下发、硬编码、动态路由 ｜ 应用菜单/路由配置，除公共路由（登录、注册、404、500、健康检查等）外，业务菜单与权限路由必须通过接口/配置中心下发，禁止在代码中写死。
- **CR-28** 本地存储清理范围 ｜ 触发：localStorage、sessionStorage、IndexedDB、clear、清理范围、数据丢失 ｜ 清理本地存储前必须评估清理范围：确认是否确实需要全量清理（如彻底登出、切换账号需清空用户态），还是只需按需清理特定 key / 指定存储。
- **CR-29** 依赖变更须同步提交 lock 文件 ｜ 触发：package.json、lock 文件、package-lock.json、pnpm-lock.yaml、yarn.… ｜ 变更依赖时，**必须在同一次变更中提交对应的 lock 文件**。
- **CR-30** TOCTOU 竞争条件 ｜ 触发：Time-of-Check-to-Time-of-Use、if exists、先查后改、原子性 ｜ if exists -> operate（先检查再操作）模式在并发/异步下不安全，检查通过到实际操作之间状态可能被改。

