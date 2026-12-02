# 后端专项评审规则

> 后端栈专项规则，叠加在 `red-line.md`（通用基线）之上。适用于 backend / fullstack 项目。
> 通用规则（正确性/安全/性能/可维护性/错误处理/测试）见 `red-line.md`，本文件仅列后端专项。
> 由 `config/review-dimensions.yaml` 的 `stack_rules` 加载。与 `backend-team-conventions.md`（后端团队规范）互补。

---

### BCR-1 · 输入校验

**分级：** 🔴 红线

**关键字：** 参数校验、边界、类型

**规则：** 所有外部输入（HTTP 参数、消息体、RPC 入参）必须在入口校验类型、长度、范围、格式，不信任客户端。

---

### BCR-2 · 事务与一致性

**分级：** 🔴 红线

**关键字：** 事务边界、原子性、并发更新

**规则：** 跨表/跨服务写操作须有事务或补偿机制；并发更新共享资源须加锁或乐观版本控制，避免丢失更新。

---

### BCR-3 · 资源关闭

**分级：** 🔴 红线

**关键字：** 连接、句柄、try-with-resources、defer

**规则：** 数据库连接、文件句柄、网络连接必须确保关闭（Java try-with-resources / Go defer / Python with / Node 流 destroy）。

---

### BCR-4 · 幂等与重试

**分级：** 🟡 建议

**关键字：** 幂等、重试、重复请求

**规则：** 写接口尽量设计为幂等（幂等键、唯一约束）；外部调用重试须有退避与上限，避免雪崩。

---

### BCR-5 · 日志与可观测

**分级：** 🟡 建议

**关键字：** traceId、关键日志、敏感信息

**规则：** 关键路径须有日志并携带 traceId/请求标识便于追踪；禁止打印密钥、完整 token、PII 明文。

---

### BCR-6 · 超时与熔断

**分级：** 🟡 建议

**关键字：** 超时、熔断、降级

**规则：** 外部调用（DB、HTTP、RPC）必须设置超时；依赖不可用时须熔断/降级，避免线程/连接耗尽。

---

### BCR-7 · Goroutine/Task 泄漏

**分级：** 🔴 红线

**关键字：** goroutine 泄漏、task 泄漏、退出机制、context

**规则：** 启动的并发任务（goroutine / asyncio Task / Thread）必须有明确退出机制，禁止 fire-and-forget。用 context 取消（Go）、TaskGroup（Python）、结构化并发管理生命周期。

---

### BCR-8 · async 中不得阻塞

**分级：** 🔴 红线

**关键字：** 事件循环阻塞、同步 IO、spawn_blocking、to_thread

**规则：** async 函数中禁止执行阻塞操作（同步文件 IO、`time.sleep`、`requests.get`、CPU 密集计算），会卡死事件循环。阻塞操作须放到线程池（`asyncio.to_thread` / `spawn_blocking`）或改用异步 API。

---

### BCR-9 · 结构化并发

**分级：** 🟡 建议

**关键字：** 结构化并发、TaskGroup、coroutineScope、errgroup

**规则：** 并发任务的生命周期须与创建它的 scope 绑定。用结构化并发原语（Python TaskGroup / Kotlin coroutineScope / Go errgroup / Swift TaskGroup），父任务取消时子任务自动取消。

---

### BCR-10 · 取消传播

**分级：** 🔴 红线

**关键字：** 取消传播、context、CancellationToken、AbortController

**规则：** 取消信号须正确传播到所有子任务：Go `context.Context` 贯穿调用链、C# `CancellationToken`、Python 取消 Task、Node `AbortController`。禁止吞掉取消信号或未传递 context。

---

### BCR-11 · Backpressure（反压）

**分级：** 🟡 建议

**关键字：** 反压、有界 channel、buffer、内存膨胀

**规则：** 生产者速度超过消费者时须有限流机制，防止队列无限增长内存膨胀。用有界 channel（Go）、bounded buffer（Kotlin Flow）、Semaphore 限制并发。

---

### BCR-12 · 限制并发数

**分级：** 🟡 建议

**关键字：** 并发上限、semaphore、bounded concurrency、资源耗尽

**规则：** 批量并发任务须限制最大并发数（Semaphore / 有界 worker pool），防止同时启动过多任务耗尽连接/内存/文件描述符。

---

### BCR-13 · 死锁防护

**分级：** 🔴 红线

**关键字：** 死锁、锁顺序、tryLock、嵌套锁

**规则：** 多锁场景须保证锁获取顺序一致（所有代码按相同顺序获取锁）；避免嵌套锁；长持有锁用 `tryLock` 带超时。防止 A 等 B、B 等 A 的循环等待。
