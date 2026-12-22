# @earendil-works/pi-durable

[English](README.en.md) | [简体中文](README.md)

> **实验性。**API 在版本之间可能不经通知地变化。

一个持久化的 agent harness。对话、模型轮次、工具调用以及你自己的状态,都会在任何内容显示之前提交到存储。如果进程在轮次中途死掉,重新打开存储就会从停下的地方接着做;它死在其中的一次模型请求算作一次失败的尝试并被重试,于是一个不断杀死进程的请求最终会结束(见[持久化与恢复](#persist-and-resume))。

模型访问基于 [`@earendil-works/pi-ai`](../ai/README.md),文档状态基于 `@earendil-works/chord`。

## 目录

- [安装](#installation)
- [快速开始](#quick-start)
- [概念](#concepts)
- [持久化与恢复](#persist-and-resume)
- [扩展](#extensions)
- [工具](#tools)
- [代码模式](#code-mode)
- [系统提示词](#system-prompt)
- [每对话独立的代理](#per-conversation-agent)
- [设置](#settings)
- [环境](#environment)
- [重载](#reload)
- [监听对话](#watching-a-conversation)
- [忙碌的对话](#busy-conversations)
- [重置与交接](#reset-and-handoff)
- [压缩](#compaction)
- [Agent 事件(实验性)](#agent-events-experimental)
- [钩子](#hooks)
- [更多对话与分叉](#more-conversations-and-forks)
- [中止与子代理](#abort-and-subagents)
- [子任务](#child-tasks)
- [任务图](#task-graph)
- [你自己的状态](#your-own-state)
- [用量与成本](#usage-and-cost)
- [存储](#storage)
- [错误](#errors)
- [示例](#examples)
- [设计文档](#design-documents)

<a id="installation"></a>

## 安装

```bash
npm install @earendil-works/pi-durable @earendil-works/pi-ai @earendil-works/chord
```

<a id="quick-start"></a>

## 快速开始

```typescript
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels } from "@earendil-works/pi-ai/models";
import { openaiProvider } from "@earendil-works/pi-ai/providers/openai";
import { AssistantEntry, createRegistry, Harness, MemoryStorage } from "@earendil-works/pi-durable";

const context = BACKGROUND_CONTEXT;

const models = createModels();
models.setProvider(openaiProvider()); // reads OPENAI_API_KEY

const harness = await Harness.open(new MemoryStorage(), { models, registry: createRegistry() }, context);
const root = await harness.root(context, { agent: { model: { provider: "openai", modelId: "gpt-6-sol" } } });

const submission = await root.submit({ type: "input", content: "What is the capital of France?" }, context);
const settled = await submission.wait(context);
if (settled.status === "done" && settled.type === "input") {
	const answer = await root.commit((tx) => tx.entry(AssistantEntry, settled.answer), context);
	console.log(answer?.model?.[0]);
}
await harness.close(context);
```

发生了什么:

- `Harness.open()` 在一个存储后端上打开一个会话。`MemoryStorage` 把一切留在内存中。
- `root()` 返回根对话,首次使用时按给定的代理选项创建它。对话是一份由不可变条目组成的转录本。
- `submit()` 持久地接纳你的输入并返回一个 `Submission`。内置的生成任务调用模型并追加回答。
- `wait()` 在输入被回答(`done`)或失败(`unanswered`,带原因)时落定。

每个异步调用都接受一个 Chord `Context`,它携带取消状态和当前的 `TelemetrySpan`。`BACKGROUND_CONTEXT` 从不取消,并使用一个 NOOP span。Harness 拥有根适配器;适配器从不存进 `Context`。取消一次等待只取消那次等待,绝不取消工作本身。

`HarnessOptions.identity` 设定模型请求向提供商表明应用身份的方式(一个 pi-ai `ClientIdentity`),合并在 `DEFAULT_HARNESS_IDENTITY`(`{ attribution: PI_ATTRIBUTION, client: "pi-durable" }`:OpenRouter、NVIDIA NIM 和 OpenCode 的署名头写着 pi)之上。它作用于生成、压缩、钩子和工具,盖过宿主的 `Models` 创建时所用的身份。传入你应用的署名,例如 `{ attribution: { name: "my-app", url: "https://my-app.example" } }`,或 `{ attribution: null }` 表示什么都不发。

`HarnessOptions.telemetry` 接受宿主拥有的、来自 `@earendil-works/pi-telemetry` 的 `TelemetryContext`,带可选的 `propagation` 和 `metrics` 能力;省略时它是空操作。从包根导出的 `DURABLE_TELEMETRY_SCHEMA` 记录了它的类型化 span、事件和指标。属性只含 ID 和控制元数据,绝不含消息、参数或结果;ID 指向转录本。

- `pi.durable.submit` 覆盖公开的 submit 调用及其提交;对 `admit(tx, draft)` 只覆盖接纳本身,它的 `result` 在你的提交存好之前都是临时的,而该提交的事件发到该提交的 context。每个输入开启一条新的根调用链,并链接到调用方当前的 span;一次写入是其调用方的子级。重复的 `requestId` 保留原来的递交和载体。内部接纳(比如压缩写入)在自己的阶段 span 上发事件,不带 submit span。
- `pi.durable.phase` 覆盖每个任务的一次运行或中止阶段(含其决定提交),绝不覆盖下一阶段、持久等待或重启。它的属性标明任务、阶段、存在时的尝试序号、`resumed` 和结局。工具阶段还标明工具和调用。嵌套任务和后台压缩继承创建它们的阶段;模型请求收到那个阶段的 context。钩子不加 span。
- 失败的阶段结局把状态设为错误,带一个固定类别(`task_faulted`、`task_failed` 或 `task_orphaned`)和该结局的诊断消息(截断到 500 字符;孤儿任务的原因在此)。诊断可能含调用方的内容;不记录错误详情或异常名。`aborted` 结局保持状态 `ok`,包括被 close 或取消打断的情况。
- 每次 `onReport` 报告还在其当前 span 上发一个 `pi.durable.report` 事件。没有 span 时,NOOP span 丢掉该事件;不创建根报告 span。只记录 `type`(报告的 `kind`)、可选的固定 `reason`、`extension` 和 `task.id`;不含错误载荷。`pi.durable.reports` 只按 `type` 统计所有报告,包括没有 span 的那些。时钟故障的报告不带阶段 context。`onReport` 回调不变。
- 已提交的条目和已落定的递交发出 `pi.durable.entry` 和 `pi.durable.submission`。已提交的运行中阶段变化发出 `pi.durable.checkpoint`;从已存结果取答的嵌套调用发出 `pi.durable.replay`。
- 传播把可选的不透明 `trace` 载体存进递交和任务的 JSON,不需要存储迁移。阶段 span 提取其任务已存的载体,缺失或未知时从适配器根开始。`TaskOptions.trace` 在缺失时继承创建者的载体,接受显式的载体覆盖,或用 `"root"` 从适配器根开始而不存载体。为多个排队输入启动的一次运行取第一个输入的调用链;它第一次调用的阶段 span 通过不可变的任务 `links` 链接到其他输入。转向留在运行中的调用链里,它的 submit span 链接到那次运行已存的载体。重开任务的第一次调用在同一调用链中带 `resumed: true`。
- 指标记录 `pi.durable.phase.duration`(毫秒;任务、阶段、结局)和 `pi.durable.tasks.active`(存活任务数;任务名),不含记录 ID。关闭 Harness 释放它的活动计数。

<a id="concepts"></a>

## 概念

- **Harness**:一个打开的存储,加上在它上面运行代理的机器。所有变更都排进同一条原子提交序列,任何内容在其提交存好之前都不会显示。
- **对话(Conversation)**:一份转录本。`root()` 首次使用时创建根对话;你可以再创建更多并分叉它们。`Conversation` 句柄不持有状态;用 `id` 比较句柄。
- **条目(Entry)**:一条不可变的转录本记录,比如用户消息(`pi.user`)、模型响应(`pi.assistant`)、工具结果(`pi.tool-result`)、系统提示词变更(`pi.system`)、重置(`pi.reset`),或你自己的类型。模型看到的是从最新重置起的条目。
- **提交(Commit)**:一次原子写入。`conversation.commit((tx) => ...)` 可以一起追加条目、编辑文档和创建任务;要么全部存下,要么都不存。
- **文档(Document)**:存在转录本旁边、在提交中变更的类型化 JSON 状态。内置的几种分别保存每个对话的代理选项(`pi.agent`)、面向提供商的会话身份(`pi.provider`)、运行中的生成和工具(`pi.live`)、排队的递交(`pi.inbox`),以及开销(`pi.usage`)。
- **任务(Task)**:一个持久状态机,每一步都存检查点,所以重启后的进程从最后一个继续。每个任务都有所有者:它的对话,或另一个任务。Harness 把回答作为内置任务来跑:`pi.generation` 调用模型,拥有其工具调用的 `pi.tool` 任务、等待它们,再把运行交给下一次生成。
- **递交(Submission)**:你交给对话的东西,要么用户输入,要么要写入的条目,你可以等待它。
- **轮次与运行(Turn and run)**:一个轮次是一次模型响应及其工具调用;一次运行是从一个输入到其最终回答的各个轮次。运行进行时,对话是忙碌的。
- **扩展(Extension)**:一组有名字的工具、系统提示词段、钩子、包装器和任务。
- **注册表(Registry)**:这个进程安装的扩展。它可以在 Harness 运行时变化;新工作使用新状态。
- **代理(Agent)**:对话运行所用的东西:模型、思考等级、选中的扩展、工具、指令和工作目录。按对话以名字存进 `pi.agent`,每次使用时对着注册表解析。

一次被回答的输入,以条目和任务表示:

```text
submit(input) → pi.user
  pi.generation → pi.system (only if the prompt or tools changed), pi.assistant (tool calls)
    pi.tool × n → pi.tool-result × n   (owned by the generation, which waits for them)
  pi.generation → pi.assistant (answer) → submission done
```

<a id="persist-and-resume"></a>

## 持久化与恢复

用 SQLite 或 JSONL 存储让对话跨重启保留:

```typescript
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";

const harness = await Harness.open(await openNodeSqliteStorage("./session.sqlite"), { models, registry }, context);
const root = await harness.root(context); // the same root as last time
harness.resume(); // continue any run the last process left unfinished
```

被崩溃或 close 打断的工作保持待处理。`resume()` 启动任务调度器;递交或等待也会启动它。只展示另一个进程在驱动的会话的进程用 `readOnly: true` 打开它:open 不恢复任何东西,而每次写入、`resume()` 以及任何会运行任务的调用都以 `ReadOnlySession` 拒绝。该选项管的是 Harness,不是它前面的存储 open:JSONL 存储也要用 `openNodeJsonlStorage(directory, context, { readOnly: true })` 打开,因为可写的 JSONL open 会修复写入方可能正在追加的文件(见[存储](#storage))。SQLite 存储照常打开:SQLite 的文件锁让它在写入方旁边也安全。每个对话在 `pi.provider` 里都有自己的持久化 UUIDv7,作为 `sessionId` 转发给 pi-ai,用于提供商的提示词缓存和会话亲和。它熬过 open、重试、重置、压缩和模型变更;子级或分叉拿到新身份。旧式对话在其第一次生成或压缩请求前收到并持久化一个。

带同一 `requestId` 的重试递交返回已有的递交,而不是递交两次:

```typescript
const submission = await root.submit({ type: "input", content: "Hello", requestId: "greeting-1" }, context);
// After a restart: the same request ID finds the same submission.
const again = await root.submit({ type: "input", content: "Hello", requestId: "greeting-1" }, context);
// again.id === submission.id
```

`harness.submission(id)` 按 ID 重新取得一个递交,比如重启后等待它。

### 睡眠与唤醒

任务靠让自己的阶段以睡眠结束来等待时间。睡眠被存储,所以任务期间不持有调用,能熬过重启,并在 Harness 时钟到达 `until` 时从检查点恢复:

```typescript
const Reminder = defineTask<{ text: string; at: number }, { phase: "wait" } | { phase: "deliver" }, null>({
	name: "app.reminder",
	version: 1,
	initial: () => ({ phase: "wait" }),
	phases: {
		// Resolves once the sleep is stored; the phase ends there.
		wait: (task, runtime, context) => runtime.sleepUntil(task.input.at, { phase: "deliver" }, context),
		deliver: async (task, runtime, context) => {
			await notify(task.input.text);
			await runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), context);
		},
	},
	abort: (_task, runtime, context) =>
		runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});
```

阶段中间没有睡眠:重启后阶段从顶部重跑,所以等待之后的工作放进下一阶段,它需要的东西放进检查点。从 `runtime.commit()` 返回的 `{ status: "sleeping", until, checkpoint }` 是同一种睡眠,和其他写入一起提交;带 `signals` 时它也会在信号上唤醒(见[信号](#signals)),此时 `until` 变为可选。内置任务的重试退避和延迟响应轮询用同样方式睡眠。

会话、调度器及其任务的计时器走 `setTimer`(默认 `setTimeout`),时间走 `now`(默认 `Date.now`);把两者都传入,就能在假时钟上运行 Harness。Node.js 环境、文件监听器、image worker 和 pi-images 处理器的实例保留自己的计时器。睡眠期限存在 `now` 上,所以打开同一存储的每个进程必须用同一个时钟。调度运行时,计时器在到期时唤醒睡眠中的任务,并在此期间让 Node.js 进程保持存活。

进程可能被逐出的宿主(比如 Cloudflare Durable Object)自己唤醒它。有了 `onWake`,Harness 不为睡眠布防计时器;它在 `harness.wake()` 的说法变化时就告诉宿主:`active` 表示某个任务现在能跑或正在跑,`at` 是最早的睡眠时刻。宿主保持自己的闹钟布防,并在它触发时调用 `resume()`:

```typescript
export class Session extends DurableObject<Env> {
	#harness!: Harness;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		void ctx.blockConcurrencyWhile(async () => {
			// A fallback before anything can throw: an object whose open or recovery fails is started again.
			const fallback = Date.now() + 60_000;
			const current = await ctx.storage.getAlarm();
			if (current === null || current > fallback) await ctx.storage.setAlarm(fallback);
			const storage = await openDurableObjectSqliteStorage(ctx.storage);
			const onWake = (wake: Wake) =>
				// A failed alarm write resets the object; it arms again when it next starts.
				void this.#arm(wake).catch(() => ctx.abort("Alarm write failed"));
			this.#harness = await Harness.open(storage, { models, registry, onWake }, context);
			// Armed before `resume()` runs anything, as for any call that can start work.
			await this.#arm(this.#harness.wake());
			this.#harness.resume(); // work a lost instance left, and due sleeps
		});
	}

	override async alarm(): Promise<void> {
		await this.#arm({ ...this.#harness.wake(), active: true });
		this.#harness.resume(); // due sleeps and work a lost instance left
	}

	// Arm before any call that can start work (submit, signal, compact, abortTask, abort, a registry change): `onWake`
	// runs after the commit. An early alarm is harmless, a missing one strands the work.
	async submit(conversation: Conversation, input: string, requestId: string): Promise<void> {
		await this.#arm({ ...this.#harness.wake(), active: true });
		await conversation.submit({ type: "input", content: input, requestId }, context);
	}

	async #arm(wake: Wake): Promise<void> {
		// A recovery heartbeat while work runs, never later than the earliest sleep.
		const heartbeat = wake.active ? Date.now() + 60_000 : undefined;
		const at = heartbeat === undefined || wake.at === undefined ? (heartbeat ?? wake.at) : Math.min(heartbeat, wake.at);
		if (at === undefined) await this.ctx.storage.deleteAlarm();
		else await this.ctx.storage.setAlarm(at);
	}
}
```

默认的 `setTimer` 在 Workers 里拒绝那些只为释放内存而设的计时器,所以没有待决计时器阻止对象休眠或被逐出;内存在之后的提交时释放。

<a id="signals"></a>

### 信号

信号是从外部递交给存活任务的类型化 JSON 值:webhook 的结果、某个人的回答。任务在一个键上睡眠,期间不持有进程;对它而言 `harness.wake()` 不是 `active`,而 `at` 是它的期限(如果有)。用 pi-schema 的模式定义一个信号类型,在它的一个键上睡眠,唤醒后读取值:

```typescript
import { obj, str } from "@earendil-works/pi-schema";
import { defineSignal, defineTask } from "@earendil-works/pi-durable";

const HOUR = 60 * 60 * 1000;
const Answer = defineSignal({ name: "app.answer", version: 1, schema: obj({ text: str() }) });

const AskPerson = defineTask<{ question: string }, { phase: "ask" } | { phase: "answered" }, string | null>({
	name: "app.ask-person",
	version: 1,
	initial: () => ({ phase: "ask" }),
	phases: {
		// Wakes on the answer, or after four hours, whichever comes first.
		ask: (_task, runtime, context) =>
			runtime.commit(
				() => ({
					status: "sleeping",
					signals: [Answer.key("answer")],
					until: runtime.now() + 4 * HOUR,
					checkpoint: { phase: "answered" },
				}),
				context,
			),
		answered: async (task, runtime, context) => {
			// task.state.wake says why: { reason: "signal", signal, key } or { reason: "expired" }.
			const state = await runtime.readSignal(Answer, "answer", context); // { kind: "value", value }, { kind: "expired" }, or undefined
			const text = state?.kind === "value" ? state.value.text : null;
			await runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: text } }), context);
		},
	},
	abort: (_task, runtime, context) =>
		runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
});

// Whatever shows the question (an inbox, a chat bridge) keeps the task ID and delivers the answer:
const result = await harness.signal(taskId, Answer, "answer", { text: "Yes" }, context);
```

- **结果:**`delivered`(已持久保留)、`duplicate`(该键已有值,比如 webhook 重试)、`invalid`(不匹配模式)、`closed`(任务已结束或被中止,或期限先到)、`not_found`。宿主把 `duplicate` 和 `closed` 作为最终结果答复发送方。`tx.signal()` 在你自己的提交内递交,在它第一次写表之前。没有任何东西检查信号的发送者:在你的宿主里认证发送方。
- **早期信号:**在任务对其键睡眠之前到达的值会被保留,睡眠立即唤醒。
- **每键一次等待:**用掉一个键的唤醒会消耗它,对它的第二次睡眠被拒绝。对同类信号的第二次等待用一个新键(`ci-1`、`ci-2`)。
- **小值:**值住在任务记录里。大的东西发引用(文档 ID、CI 运行 ID)。
- **在任务上唤醒:**带 `policy: "any"` 的 `waiting` 状态在 `on` 中一个任务结束时恢复;此时 `task.state.wake` 为 `{ reason: "tasks", ended }`。
- **递交:**带 `notify: { taskId, key }` 的递交在它落定时把内置的 `SubmissionSettled` 信号(`wait()` 落定成的那条记录)递交给那个任务,这就是工具等待子代理而不持有进程的方式(见[会停驻的工具](#tools-that-park))。

### 失败与恢复

**崩溃循环。**在下一个检查点之前耗尽内存或 CPU、确定性地弄崩自己进程的工作,否则会被恢复并永远再崩。宿主死在其中的一次模型请求在 `settings.retry` 下算一次失败的尝试:它的部分回答作为中止条目保留,下一次尝试等待退避(显示在 `docs["pi.live"].generation.retry`),没有重试可用时运行以 `docs["pi.live"].runFailure` 原因 `interrupted` 结束。正在抓取的延迟响应作为下一次尝试被再次轮询,而不是重新请求,并在运行结束时取消。close 不是崩溃:它停掉的请求会再发一次。其他工作也被计数:open 把崩溃、逐出或重置切断的每个任务计一次数,任务提交的新状态让计数重来。计数达到 `settings.restartLimit`(默认 5;`Infinity` 永不因它结束任务)后,任务直接结束而不再运行:工具调用得到错误结果(诊断码 `restart_limit`),压缩失败落入 `compactionFailure`,运行的 `runFailure` 原因为 `restart_limit`(给被中断请求计费时不断崩溃也算),你自己 kinds 的任务变成 `faulted`,以原因 `restart_limit` 报告为 `task_faulted`。内置的那些报告为 `task_interrupted`,以 `interrupted` 结束的运行也是,所以崩溃循环总会到达 `onReport`。进程死掉时在运行的每个任务都计数,不只是弄崩它的那个。中止处理器被这样切断那么多次后也让它的任务变成 `faulted`;有人中止的运行仍以 `aborted` 结束,切断情况在 `detail` 里。

**报告。**`onReport(report)` 收到一个 `Report`:`error`,以及 `report.kind` 里发生了什么:让 Harness 失败的那个错误(`storage_failed`,Storage 错误,常为平台重置);`task_faulted`、`task_interrupted`(崩溃结束了它,带 `report.reason` 和 `report.restarts`)、`migration_failed`、`task_outdated`(`reason` 为 `missing_task`、`task_too_old` 或 `migration_failed`,即被阻塞任务显示的词语),或某个任务的 `task_error`(带 `report.task`(它的 `id`、`kind` 和 `conversationId`)以及安装它的扩展 `report.extension`);钩子、段、包装器和工具的 `extension_error`(带扩展的名字);宿主回调的 `host_error`(名字在 `report.callback`);以及 `listener_error`。宿主可以把同一 kind 的 `task_faulted` 报告喂给自己的熔断器。

**失败运行后排队的输入。**因模型错误、缺模型、无可回答内容、轮次上限或崩溃(`interrupted`、`restart_limit`)而失败的运行,把它后面排队的输入留到下一个输入到达才处理。`settings.afterFailedRun` 改变这一点:`continue` 用它们开始下一次运行,如同一次回答之后;`withdraw` 让它们以 `unanswered` 落定,原因 `run_failed`。

**被阻塞的任务。**因定义缺失或无法迁移而被阻塞的任务在任务图里也显示原因,而解除阻塞的注册表变化让 `onWake` 报告会话活跃,宿主就不必轮询它们。

<a id="extensions"></a>

## 扩展

Harness 运行的代码(内置任务除外)装进你的进程拥有的注册表里的具名扩展中:

```typescript
import { createRegistry, defineExtension, defineTool, hook, section, ToolTask } from "@earendil-works/pi-durable";
import { CodingTools } from "@earendil-works/pi-durable/tools";

const Coding = defineExtension({
	name: "coding",
	sections: [section("preamble", () => "You are a concise coding assistant.", { tag: false })],
	hooks: [hook(ToolTask, { beforeTool: (call) => (isDangerous(call) ? { block: "Needs approval" } : undefined) })],
});

const registry = createRegistry();
registry.install(CodingTools);
registry.install(Coding);
```

一个扩展可以带 `tools`、`sections`、`hooks`、`wraps`(按名字包装工具或段的装饰器)和 `tasks`。默认每个对话选中每个已安装的扩展,按安装顺序。注册表里的东西不存储;对话存扩展的名字。

<a id="tools"></a>

## 工具

`@earendil-works/pi-durable/tools` 提供 `read`、`write`、`edit` 和 `bash`,以及带全部四者的 `CodingTools` 扩展。它们只通过调用的环境触碰文件和进程(见[环境](#environment))。

路径按写定的样子取用,包括 Unicode 空格和前导 `@`:`write` 创建的就是 `会議　メモ.md`(含 U+3000),绝不是改写后的名字。`read` 和 `edit` 先按写定的样子试路径,再试模型常写错的拼法:macOS 截图名里 AM/PM 前的窄不换行空格(U+202F)、分解的重音符号、弯 apostrophe,以及把 Unicode 空格当普通空格的路径,于是用普通空格打出的 `Screenshot 2024-01-01 at 10.00.00 AM.png` 仍能读到那张截图。只变给出的拼法(`file://` URL 解码后的路径),绝不动工作文件夹;按写定样子命名的条目(包括文件夹和悬空链接)总是胜出。消息和 `edit` 的补丁写明找到的拼法;什么都匹配不上的路径按原样失败。

`read` 把一个图像文件返回为一个图像块,调用它的程序拿到 `ImageContent`。限制是模型的 `inputLimits.images.resize`,默认 2000x2000 像素、4.5 MB base64。没有图像处理处理器时,它把限制内的 PNG、JPEG、GIF 和 WebP 文件(尺寸从文件头读取)原样发送,不解码,并拒绝更大的文件和其他格式。有处理器时,它解码每张图像:已经正立、在限制内、且是声明的内联类型(从其字节读出)的就原样返回,否则按 EXIF 方向把它转正,把 BMP 转成 PNG,再缩小重编码以 fit。包自带两个处理器,都基于只在导入时才加载的 WebAssembly,都以同样方式准备图像(一种策略,`src/images/encode.ts`):

- **pi-images**(`/images/pi-images`,基于 `@earendil-works/pi-images`)流式读取 PNG 行,并把 JPEG 缩小解码进一个面积滤波器,所以从不整块持有大图源:一张 1200 万像素的照片约 0.2 s fit 进 2000x2000,峰值 18 MiB。它的内存随实例走,实例为一批图像保留,在最后一张之后 `idleMs` 释放(默认 1 s;在 worker 线程里则线程活着就一直保留);被丢弃实例的内存在引擎下一次回收时释放,空闲进程可能一时不跑回收,所以想立刻拿回内存的宿主传 `onDropped`,每个被丢实例调一次(Node 下配 `--expose-gc`:`onDropped: () => gc()`,每批一次几毫秒的完整回收);一个任务在其最大图像的峰值处落定。超过其 512 MiB 上限的解压炸弹和解不了码的图像一样被略过。一张 1200 万像素的 JPEG 在 Cloudflare isolate 的 128 MB 内绰绰有余;1200 万像素无 alpha 的无损 WebP 峰值 92 MiB,在它旁边所剩无几。
- **Photon**(`/images`)解码整张图像并用 Lanczos3 缩放,略锐:同一张照片约 1.4 s、229 MiB WebAssembly 内存,且 Photon 加载期间不缩小。

```typescript
import { createNodePiImages } from "@earendil-works/pi-durable/images/pi-images/node"; // or /images/pi-images/cloudflare, or createPiImages(module) from /images/pi-images
import { createCodingTools } from "@earendil-works/pi-durable/tools";

registry.install(createCodingTools({ images: await createNodePiImages({ worker: false }) }));
```

图像也会通过其他工具的结果(MCP 工具、代码模式的 `image()`)和宿主的输入到达模型。`@earendil-works/pi-durable/images/fit` 在存储之前用任意处理器把它们 fit 到对话模型的限制内,于是转录本和提供商的提示词缓存之后都不再变。`createFitImagesExtension(images)` 是一个 `afterTool` 钩子,处理模型拿到的每个结果,并在 `info` 诊断里说明改了什么;`fitImage(bytes, mimeType, imageLimits(model), images)` 在宿主递交前 fit 一个附件,并返回给模型的说明。每张图像都会被解码(和编码代理一样),所以损坏的图像到不了转录本;准备不了的被略过并附一条说明。

```typescript
import { createFitImagesExtension } from "@earendil-works/pi-durable/images/fit";

const images = await createNodePiImages({ worker: false });
registry.install(createCodingTools({ images }));
registry.install(createFitImagesExtension(images));
```

没有图像输入的模型看到占位符而不是图像,按请求决定,所以在这种模型下读的图像仍能到达对话切换到的视觉模型;`read` 在 `details.imageUnsupportedByModel` 里为 UI 写明这样的模型。两个 Node 入口(`/images/node`、`/images/pi-images/node`)默认在 worker 线程里准备图像,所以大照片绝不阻塞事件循环;worker 30 s 没有图像后退出,释放它持有的东西(`{ worker: false, idleMs }` 在调用线程上准备)。在调用线程上,pi-images 阻塞它的 0.2 到 0.8 s 并在这一批之后交回内存;Photon 阻塞一两秒并保留内存。`/images/cloudflare` 和 `/images/pi-images/cloudflare` 把 WebAssembly 作为 Workers 模块导入并在调用线程上准备;在 Cloudflare Workers 这类内存受限的宿主上,用 pi-images,或除非图像保持小就不要装 Photon。

用自己的 JSON Schema 定义工具,这里用 `@earendil-works/pi-schema`。`defineTool()` 从 `parameters` 推出 `args` 的类型(经 pi-schema 的 `Static`;其他 JSON Schema 给 `unknown`),Harness 在 `execute()` 前强制转换并校验它。`api.output()` 流式输出生长中的输出,`execute()` 不返回 `output` 时它成为结果:

```typescript
import { num, obj, str } from "@earendil-works/pi-schema";

const count = defineTool({
	name: "count",
	description: "Count from 1 to n",
	parameters: obj({ n: num() }),
	execute: async (args, api) => {
		for (let i = 1; i <= args.n; i++) api.output(`${i}\n`);
		return {};
	},
});
registry.install(defineExtension({ name: "count", tools: [count] }));
```

每次调用作为自己的持久任务运行。它的意图在 `execute()` 运行前提交。如果进程在调用中途死掉,只有声明为 `replay: "safe"` 的工具才在重开时重跑;否则模型得到一个 `interrupted` 错误结果,带迄今已提交的输出。连续被切断 `settings.restartLimit` 次的 replay-safe 调用以 `restart_limit` 错误结果结束,而不再运行。从 `execute()` 抛出给模型一个错误结果。结果还可以返回 `usage`,计入对话的[用量](#usage-and-cost)。它也可以返回 `control: { terminate: true }`:当一轮的每个结果都要求时,运行在不再有模型请求的情况下结束。

结果有三个通道:`output` 给模型,`structuredOutput` 给调用工具的程序(见[从工具调用工具](#calling-tools-from-tools)),`details` 给 UI。声明了 `structuredOutputSchema` 的工具返回匹配的 `structuredOutput`,由 Harness 校验。没有它而调用工具的程序拿到其有界输出:一个文本项作为字符串,一张图像作为其 `ImageContent`,没有东西为 `""`,其余作为内容列表,错误也一样。`structuredOutput` 总是工具自己的值:schema 工具的错误结果保留它返回的值,没有 schema 的工具其文本在 `tool_error` 诊断里,抛出的错误的消息也是如此。转录本只存 `output` 和 `details`:

```typescript
const lines = defineTool({
	name: "lines",
	description: "Count the lines of a file",
	parameters: obj({ path: str() }),
	structuredOutputSchema: obj({ lines: num() }),
	execute: async (args, api, context) => {
		const text = await readText(api, args.path, context);
		const count = text.split("\n").length;
		return { output: [{ type: "text", text: `${count} lines` }], structuredOutput: { lines: count } };
	},
});
```

缺失、未声明或无效的 `structuredOutput` 把嵌套调用的结果变成带 `invalid_structured_output` 诊断的错误结果;对模型发起的调用(它从来看不到),则被丢弃并通过 `onReport` 报告。错误结果可以省略它,程序随后在 `tool_error` 诊断里找到其文本;Harness 自己写的错误结果(不可用、无效、被阻塞、中断、轮次上限、中止)不带,即使 `afterTool` 钩子返回了也不带,它们的 `diagnostics` 说明出了什么问题;钩子把某个变成成功的错误结果给无 schema 工具的程序其输出。编辑了 schema 工具 `output` 的 `afterTool` 钩子必须也编辑它的 `structuredOutput`。内置的 `bash` 返回 `{ output, truncated, fullOutputPath?, exitCode }`,其中 `output` 是模型看到的保留尾部,用 `api.retainedOutput()` 读取,非零退出以一个仍带着它的错误结果应答。内置的 `read` 把文本文件的文本作为字符串返回,图像作为其 `ImageContent`,由代码模式的 `image()` 显示。

后面扩展的同名工具在两者都被选中时替换前面的,而 `wrapTool()` 装饰无论哪个胜出的工具:

```typescript
const Venv = defineExtension({ name: "venv", tools: [createBashTool({ commandPrefix: "source .venv/bin/activate" })] });
const Timing = defineExtension({
	name: "timing",
	wraps: [wrapTool(createBashTool(), (bash) => ({ ...bash, execute: (args, api, ctx) => timed(() => bash.execute(args, api, ctx)) }))],
});
```

<a id="calling-tools-from-tools"></a>

### 从工具调用工具

一个工具用 `api.executeTool()` 调用另一个工具,代码模式脚本或 MCP 桥就是这么做。嵌套调用是它自己的工具任务,归调用它的任务所有:它被校验、运行 `ToolTask` 钩子、保持自己的输出限制和重放策略,并把结果返回给调用方而不是转录本:

```typescript
const testsPass = defineTool({
	name: "tests_pass",
	description: "Run the test suite and say whether it passed",
	parameters: obj({}),
	execute: async (_args, api, context) => {
		const run = await api.executeTool("bash", { command: "npm test" }, context, { progress: false });
		// Absent when bash did not finish, for example on a timeout.
		const exitCode = (run.structuredOutput as { exitCode: number } | undefined)?.exitCode;
		return { output: [{ type: "text", text: exitCode === 0 ? "passed" : "failed" }] };
	},
});
```

- 调用方拿到嵌套调用的 `taskId`、`structuredOutput`、`details`、`diagnostics`、`usage`、`isError` 和 `subject`(下面),而不是给模型的 `output`。被阻塞、无效、失败或中止的嵌套调用返回 `isError` 结果。`executeTool()` 本身在 `execute()` 已返回后、调用方被中止时、或 Harness 关闭时拒绝;取消它的 `context` 只停止等待。
- 钩子能看到嵌套调用的 `call.parent`,所以守卫可以区别对待来自脚本的调用。
- 调用方运行时,其嵌套调用显示在 `docs["pi.live"].nestedTools` 里,带其调用方的 `parentCallId` 和 `parentTaskId`、它们运行所用的参数,以及完成后的 `summary`(错误、时长、用量);调用方运行时,嵌套调用的完整结果在其调用方的 `NestedCallDoc` 里。`progress: false` 把嵌套调用的生长输出挡在 `pi.live` 之外。调用方落定前,它留下的运行中嵌套调用被中止,包括更早的尝试发起的那些。调用方的结果消息不列其嵌套调用;它们的任务记录保留着。
- 每个嵌套调用有一个键:调用方嵌套调用中的位置,除非调用方传 `{ key }`。崩溃后按相同顺序重跑、或传入相同键的 replay-safe 调用方,拿回它已经发起的嵌套调用——已完成的或仍在运行的——而不是重新发起。结果提交前被崩溃打断的嵌套调用遵循自己的 `replay` 策略,所以有外部副作用的 replay-safe 工具仍需要自己的幂等性。不是 replay-safe 的调用方从不重跑,所以重启后它未完成的嵌套调用连同它们拥有的一切,在再次运行前被弃用。
- 嵌套调用的 `usage` 计在它自己的工具下;在调用方的结果里再传一次就算两次。
- 嵌套结果不被保留:它们只活在调用方的任务文档里(`NestedCallDoc`,每个嵌套调用一个,以其键为 key,持有 `{ taskId, result? }`),直到调用方落定。嵌套调用的任务记录只留一张小收据。已存的结果正是 `executeTool()` 返回的东西,不含模型的 `output`,所以图像或 `bash` 尾部只存一次。
- 列出其嵌套调用的调用方(代码模式的 `details.calls`)只为显示截断参数,所以内容在路径前面的 `write` 会丢掉文件;而且列出的参数是请求本身,钩子可能改过它。工具用 `subject(args, outcome?)` 声明这样的列表保留什么:一个由调用的已记录最终参数(经 `prepareArguments`、校验和 `beforeTool` 之后)构成的小对象,以及对无错误完成的调用还有其 `outcome`(`{ structuredOutput, details }`:它的结果,比如调用打开的终端——没有参数写着它);`write` 和 `edit` 声明 `{ path }`。嵌套结果以 `subject` 携带它,给每个到达意图的调用,无论结局如何(不可用、无效或被阻塞的没有,模型发起的调用也没有)。让 `subject()` 保持纯且快:每次落定的尝试调一次,所以中止在结果提交前胜出、或崩溃切断尝试时再调一次;只有已提交的结果保留值,已存的结果绝不再计算。最多 1,024 字符的 JSON:更长的 subject、非严格 JSON、或抛出,整个被丢并附 `subject_dropped` 警告,通过 `onReport` 报告。
- 没有东西限制调用嵌套多深;默认 `callers` 的工具甚至可以调用自己。在意的地方收紧 `callers`(下面)。

<a id="tools-that-park"></a>

### 会停驻的工具

等待外部世界(CI webhook、某个人、慢任务)的工具返回一个停驻而不是结果:调用拥有的任务的 `{ kind: "sleep", signals?, until?, checkpoint? }` 或 `{ kind: "wait", on, policy, checkpoint? }`。这时调用不持有进程。被唤醒后,`execute()` 以相同参数再跑,`api.wake` 说明为什么,`api.checkpoint` 持有它停驻时的东西;新调用时两者都是 `undefined`。调用停驻时被停止,`cancel` 清理外部工作:

```typescript
const HOUR = 60 * 60 * 1000;
const CiResult = defineSignal({ name: "app.ci-result", version: 1, schema: obj({ status: oneOf(["passed", "failed"]), logUrl: str() }) });
const CiParameters = obj({ ref: str() });

const runCi = defineTool<typeof CiParameters, JsonValue, { buildId: string }>({
	name: "run_ci",
	description: "Run CI on a git ref and report the result",
	parameters: CiParameters,
	replay: "safe",
	async execute({ ref }, api, context) {
		const state = await api.readSignal(CiResult, "done", context);
		if (state?.kind === "value") {
			return { output: [{ type: "text", text: `CI ${state.value.status}: ${state.value.logUrl}` }], isError: state.value.status !== "passed" };
		}
		if (state !== undefined) return { output: [{ type: "text", text: "CI never reported" }], isError: true };
		// A fresh call. The tool's own idempotency key, memoized before the external call, so a rerun finds the same build.
		const runId = await api.memo("ci.run", crypto.randomUUID(), context);
		await webhooks.expect(runId, api.taskId, CiResult, "done", context); // your registry: the webhook signals this task
		const build = await ci.trigger({ ref, idempotencyKey: runId }, context);
		return { kind: "sleep", checkpoint: { buildId: build.id }, signals: [CiResult.key("done")], until: api.now() + 2 * HOUR };
	},
	// Runs when the call is stopped while parked; may run more than once.
	async cancel(_args, api, context) {
		if (api.checkpoint !== undefined) await ci.cancel(api.checkpoint.buildId, context);
		else await ci.cancelByKey((await api.memo<string>("ci.run", context))!, context);
	},
});
```

- **崩溃:**停驻存好之前的崩溃重跑 replay-safe 的 `execute()`,这就是幂等键先 memoize 的原因。停驻期间的重启不运行任何工具代码(对不是 replay-safe 的工具也一样),并保留其嵌套调用和子级。
- **`cancel`:**在停驻中的调用、或唤醒后未再停驻就被切断的调用被中止时运行,也在唤醒后的非 replay-safe 运行以 `interrupted` 结束前运行。中止标记拒绝它的停驻时,它在该运行内也运行,带那个从未存储的停驻的检查点。在其中,`api.wake` 是 `undefined`,`api.checkpoint` 是最后一次停驻的,且不能发起嵌套调用或任务。第一次运行在停驻前就被切断时不运行它:用幂等键找那份工作。
- **并行子级:**`api.executeTool(name, args, context, { key, wait: false })` 发起一个嵌套调用并立刻返回 `{ taskId, result(context) }`;用 `{ wait: { on: [taskId, ...], policy: "any" } }` 停驻并读 `api.wake.ended`。`api.createTask(task, input, { ownership, key })` 按键再次找到同一任务。唤醒后,嵌套调用和子任务需要显式的键,因为位置可能指别的调用。正常 await `executeTool()` 即使在嵌套调用停驻时也保留调用方的进程;代码模式自己停驻在其脚本的停驻调用上(见[代码模式](#code-mode))。
- **子代理:**用 `notify: { taskId: api.taskId, key: "answered" }` 向子级递交,并在 `SubmissionSettled.key("answered")` 上停驻;子级落定的记录就是信号的值。
- **槽位与结果:**停驻调用的 `pi.live` 槽位是 `sleeping` 或 `waiting`,没有输出;details 和 diagnostics 带到下一次运行。`durationMs` 是从调用开始的全部跨度,含停驻。违反规则的停驻(`sleep` 和 `wait` 都带、用过的键、调用不拥有的任务)以 `invalid_park` 错误结果结束调用。包装器不停驻:它们原样返回其底层的停驻。

示例 [40](test/examples/40-tool-waits-for-webhook.ts) 到 [43](test/examples/43-subagent-waits.ts)用一次崩溃或一次 Stop 跑每种模式。

### 谁可以调用工具

工具上的 `callers` 说明谁能调用它:模型、经 `executeTool()` 的其他工具,或两者(默认)。对话的 `modelTools` 收窄其中哪些工具提供给模型,不从工具那里拿走:

```typescript
const codemode = defineTool({ name: "codemode", callers: ["model"], ... }); // scripts cannot start scripts
const search = defineTool({ name: "mcp__github__search", callers: ["tools"], ... }); // never offered to the model

// The model is offered only codemode; its scripts call read, bash, and the MCP tools.
await root.configure({ modelTools: [codemode] }, context);
// The model is offered everything but bash, which scripts may still call.
await root.configure({ modelTools: { remove: [bash] } }, context);
```

`conversation.agent()` 解析两个列表:`tools`(提供给模型)和 `callable`(嵌套调用在其中解析)。`tools` 仍决定什么被启用;`modelTools` 不能往里加。

`deferred: true` 的工具在加载前不提供给模型,不过其他工具随时可以调用它。来自 `@earendil-works/pi-durable/tool-search` 的 `tool_search` 工具(`createToolSearchExtension()`)让模型搜索 deferred 工具,并用 `control.addTools` 加载匹配项(记进 `modelTools`);加载的工具在那条分支上保持提供,压缩后也一样,而 `codemode` 段把 deferred 工具排除在外。用于大的工具集,比如一个 MCP 服务器的。

### 重启后弃用的任务

创建者只在内存中等待、且重启后从不恢复的任务,可以用 `abandonOnRestart: true` 创建。后来的 Harness 开始调度时发现它还活着,就在它任何部分再运行之前,连同它拥有的一切以 `abortReason: "restart"` 中止它。不是 replay-safe 的工具的嵌套调用自动如此,这样的工具用 `api.createTask()` 创建的子任务也是。这样被弃用的任务若定义缺失,就等到它的扩展装好为止,所以其中止处理器仍会清理。它的调用方和对话陪着一起等;`harness.inspect()` 把它显示为阻塞。此时中止它会让它成为孤儿,任何中止都是如此。

<a id="code-mode"></a>

## 代码模式

`@earendil-works/pi-durable/codemode` 加一个 `codemode` 工具:模型在 QuickJS 沙箱(`@earendil-works/pi-codemode`)里写 JavaScript,以 `await tools.<name>(args)` 调用对话的工具。每次调用都是一个嵌套工具调用,只有脚本的输出到达模型。脚本熬过重启:从原处继续,不再运行已完成的调用。

```typescript
import { CodemodeSandbox } from "@earendil-works/pi-codemode";
import { createCodemodeExtension } from "@earendil-works/pi-durable/codemode";

registry.install(createCodemodeExtension({ sandbox: new CodemodeSandbox({ memoryLimitBytes: 256 * 1024 * 1024 }) }));
```

扩展还加一个 `codemode` 提示词段,列出脚本可调用的工具的命名空间(每个一行),以及模型未被提供的其他工具的名字。对提供给模型的工具,它只说明脚本从那些不解析为其文本的工具拿到什么(`` `tools.bash()` to `{ output, exitCode, ... }` ``),这是它们的声明不会告诉你的。脚本用 `api(...)` 查 API(pi-codemode 的 `discover()`):一个命名空间的签名,或它很大时其工具名的索引;按名字查工具及其完整描述;或一次搜索,`{ query, namespace? }`。回答像任何全局变量一样被记入日志,所以恢复的脚本看到第一次运行看到的。`searchTools()`、`describeTool()` 和 `describeNamespace()` 仍为照着它们写的脚本作答。`inlineBudget`(估计 token 数,默认 0)在允许的范围内把工具声明加进该段。通过在带来工具的扩展上声明一个命名空间来把工具分组,`namespace: { name, description, instructions? }`,例如每个 MCP 服务器一个扩展:该段列出每个选中扩展的命名空间及其一行描述(在它还没有工具时也列),而 `api()` 随其工具显示它的说明。工具也可以改为声明自己的 `namespace`,这样一个扩展能把工具分进多个命名空间(每个 MCP 服务器一个);这样的命名空间只在它有工具时在列,所以该段随工具的来去变化。写工具的描述时让第一句独立成立(索引和搜索结果只显示它),把约定(格式、id、单位、分页)放进参数和输出字段描述(每个签名都会显示),并把错误措辞得说出修法。结果读起来像编码代理的:一个头、脚本的输出,以及失败时已发生的调用;超过 `max_output_tokens` 的文本被截断,全文在临时文件里。它的 `details.calls` 按序列出脚本的工具调用(名字、为显示而截断的参数、状态、时长、错误),工具声明了 `subject()` 的每个都带完整的 `subject`(脚本的 `write` 保留它写的 `{ path }`),所以 UI 能在运行结束后显示脚本做了什么。脚本还拿到 `models.*`:模型目录、`models.classify()` 和 `models.generateImages()`,它们作为内部工具的嵌套调用运行(`models: false` 关掉)。Cloudflare 上改传一个 `RemoteCodemodeSandbox`。脚本运行时关闭沙箱(比如关机时)不算一种结局:脚本用下一个进程的沙箱继续。失败的嵌套调用在脚本里以其错误文本拒绝,除非工具声明了 schema 并连同错误返回了自己的值:`tools.bash` 对非零退出也解析为 `{ output, exitCode, ... }`,所以脚本检查 `exitCode`。`store(key, value)` 和 `load(key)` 按对话保留 JSON 值;分叉看到它们在自己条目时的样子。模型有时直接调用该段点名的工具:这种只有脚本可达的工具的调用会失败并说明要从脚本里调,比如 `` `await tools.<name>(args)` ``,而光秃秃的 "Tool X is not available" 曾让模型干猜。

脚本运行时到达的工具(比如还在连接的 MCP 服务器的):把命名空间标为 `pending: true`,在它还没有工具时声明在其扩展上(`namespace`,多个用 `namespaces`)。它的工具名为 `<namespace>__<tool>`。一个都还没到时,该段把命名空间列为连接中。脚本已经可以调用 `tools.<namespace>__<tool>`(或 `tools.<namespace>.<tool>`,大小写随意):嵌套调用(带 `namespace` 的 `executeTool()`)在命名空间的工具里解析名字,等到工具装好为止(至多一分钟),然后以工具的名字运行;每次注册表变化都再看。一旦没有声明再把该命名空间标为 pending,对它有没带来的工具的调用就作为不可用失败,并说明命名空间有哪些工具;一分钟后仍处于 pending 的失败并说还在连接。所以扩展在服务器的工具被列出或连接失败时丢掉 `pending`。`api()` 按脚本开始时的工具作答,并说明如何够到连接中命名空间的工具。

它如何熬过重启:沙箱确定性地运行脚本(虚拟时钟、带种子的随机数、UTC),工具在把脚本拿到的每个结果交出去之前写进日志。重启后,工具再跑一遍脚本并按相同顺序递上日志里的结果,于是它以相同的参数做出相同的调用;这些按键重新接回它们的嵌套调用,然后脚本继续。脚本走了和之前不同的路径、沙箱指纹或代码模式版本变了、或其 `timeout_ms` 在此期间过去时,重跑改为以错误结束调用。重启时在运行的嵌套调用遵循自己的重放策略。

等人的情形:唯一未完成的调用都停驻着的脚本(它们在 `docs["pi.live"].nestedTools` 里的槽位是 `sleeping` 或 `waiting`,唤醒后的关卡再问时也一样),比如被一个审批[关卡](#gates-before-a-tool-runs)停住,自己也停驻。它的 VM 停下,什么都不决定,代码模式调用等在这些调用的任务上,所以 `harness.wake()` 不是 `active`,空闲即退出的进程可以退出。它们中有一个结束时,调用唤醒并按重启后的同样方式重放脚本、递上结果、继续;若又等着停驻的调用就再次停驻。用 `Promise.race` 时最先结束的调用胜出,即使几个在什么都没运行时结束了也一样。带 `timeout_ms` 的脚本停驻期间保住期限:它那些调用旁边的一个计时器任务在原定期限结束它(这期间设置 `wake().at`),并列出的它已做的调用,如同失败脚本列它们那样。那个计时器随 `createCodemodeExtension()` 而来;只装代码模式工具(`createCodemodeTool()`)时,限时脚本不停驻。等着某个全局、一次模型调用或一个仍在运行的嵌套调用的脚本继续运行。

<a id="system-prompt"></a>

## 系统提示词

系统提示词由选中的扩展的段构成,每次请求前按顺序渲染。一个段看到解析后的代理、为请求构建的环境和已提交的文档:

```typescript
section("cwd", (input) => input.env?.cwd); // rendered as <cwd>\n...\n</cwd>; undefined omits it
```

对话的 `instructions` 最后渲染,作为段 `instructions`。段和工具变更作为位置性系统条目存在转录本里。压缩或重置后,准备写入一个完整基线。否则请求只在段的文本或工具的声明变化时追加一个条目(同样那些换个顺序不发东西),且只带变化的部分。在接受位置性系统更新的模型上,段变更保留前面的消息;在其他模型上它改变开头的提示词。工具变更可能更新请求的顶层工具列表,即使在有位置性系统消息的模型上也会打断前缀。每次都返回不同东西的段(比如当前时间)随每个请求发一次更新。变化的段保持自己的位置;新段、移除后又回来的一个、或新的或有变化的工具排在其他之后,直到压缩的基线把它们按顺序重新列出。

<a id="per-conversation-agent"></a>

## 每对话独立的代理

每个对话把运行所用的东西存在它的 `pi.agent` 文档里。`configure()` 在一次提交中改变它;未设的字段跟随宿主:

```typescript
await root.configure(
	{
		model: { provider: "openai", modelId: "gpt-6-sol" },
		thinkingLevel: "high",
		extensions: { remove: [Coding] }, // edits the host default; an array selects exactly these, in order
		tools: [readTool, bashTool], // an array enables exactly these; { remove: [...] } drops some
		modelTools: [readTool], // of those, offer the model only read; tools may still call bash
		instructions: "Only read; never edit files.",
		cwd: "/work/repo",
		maxTurns: 50, // tool rounds one run takes at most; unset: no limit
	},
	context,
);
await root.configure({ tools: null }, context); // null clears a field back to the host default
const agent = await root.agent(context); // resolved: model, extensions, tools, sections, cwd
```

扩展和工具以对象传入、按名字存储,所以存下的名字比它的代码活得久:扩展被卸载后,选中它的对话只是不再得到它,直到重新装好。`createConversation()`、`fork()` 和 `root()` 接受与 `agent` 相同的变更。任务拥有的对话(比如子代理的)以所有者对话的代理的副本开始。分叉以其父级在分叉条目时的代理开始。请求的模型、提示词和提供的工具在它准备好时固定;变更从下一个请求起生效。工具调用和钩子按其任务阶段解析时的代理行事,环境在每次使用时从当前 `cwd` 构建,所以 `cwd` 或扩展变更能影响到模型已经发出的调用。

**轮次上限。**`maxTurns` 限定一次运行的工具轮数:到达它的那一轮仍运行其工具,然后运行以 `unanswered` 结束并带 `turn_limit`,如同失败的运行(`runFailure`,而 `settings.afterFailedRun` 决定排在其后的输入)。回答总是结束运行,所以永不被切断。计数是 `docs["pi.live"].run.turns`;它熬过重启,且每次运行从 0 开始,continue 开始的也是(见[忙碌的对话](#busy-conversations)),所以自动 continue 的宿主或工具每次都拿到新预算,必须自己限定它。`onYield` 续跑也让计数重来:让运行继续的扩展自己限定其循环,用 `api.snapshot` 读 `pi.live.run.turns` 和 `pi.agent.maxTurns`。`configure()` 对除整数 1 及以上(或 `null`)以外的任何值抛 `RangeError`;变更在当前轮结束时生效,子级和分叉像代理的其余部分一样继承它。

<a id="settings"></a>

## 设置

所有对话共享的运行策略作为 `settings` 传入。它在每次使用时读取、从不存储,所以 getter 让它保持鲜活,比如由一个设置文件支撑:

```typescript
const harness = await Harness.open(storage, {
	models,
	registry,
	settings: {
		extensions: [CodingTools, Coding], // default selection; absent: every installed extension
		stream: { timeoutMs: 120_000 },
		retry: { maxRetries: 3 },
		compaction: { reserveTokens: 16384 },
		progress: { partialIntervalMs: 100, outputIntervalMs: 100, persistWithinMs: 1_000 },
		toolExecution: "parallel",
		contextRetentionMs: 600_000, // inactive conversations (idle, or all live work parked) keep their context in memory this long (checked lazily where background timers are declined, as in Workers)
		documentRetentionMs: 600_000, // loaded documents nothing observes stay in memory this long after their last use; observed ones always
		get followUpMode() {
			return userSettings.followUpMode;
		},
	},
}, context);
```

<a id="environment"></a>

## 环境

`env` 为每个工具调用、段渲染和 `runtime.env()` 构建执行环境。它收到对话的 ID、其代理 `cwd` 和已提交的读取,于是一个函数就能为每个对话服务一个目录或一个容器:

```typescript
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";

const harness = await Harness.open(storage, {
	models,
	registry,
	env: ({ cwd }) => new NodeExecutionEnv({ cwd: cwd ?? process.cwd() }),
}, context);
```

`env` 的抛出变成该调用的错误结果。没有环境时,内置工具以错误结果失败。每次调用一个新环境对象没问题:`edit` 和 `write` 按环境的 `id` 和路径串行化对同一文件的更改。自定义 `ExecutionEnv` 设定 `id`,让相等的 id 在同一路径看到相同的文件,例如每容器一个 id。

宿主也可以直接使用环境,比如显示项目的文件。`openBinaryReader()` 读取一个已打开文件的字节范围,`openDirReader()` 分页一个目录,带 argv 数组的 `exec()` 不经 shell 运行程序,并报告每个输出块来自哪个流:

```typescript
const status = { stdout: "", stderr: "" };
await env.exec(["git", "status", "--porcelain=v2", "-z"], {
	onOutput: (text, _context, { stream }) => {
		status[stream] += text;
	},
}, context);
```

中止 context 以停止一次调用;`cleanup()` 用于关闭环境。自定义环境可以像下面的存储一样,用 `@earendil-works/pi-durable/testing` 的 `registerEnvConformance()` 自检。

有些环境还实现可选的 `listFiles()`:一个目录下任意深度的文件和目录,像 `fd` 列出它们那样,跳过 git 忽略的,到达界限时以 `truncated` 停下。`NodeExecutionEnv` 没有;pi-env 的 `RemoteExecutionEnv` 和 `LocalExecutionEnv` 有。方法缺失或以 `not_supported` 失败时,调用方退回自己的遍历:

```typescript
const listing = await env.listFiles?.(".", { exclude: ["node_modules"], maxEntries: 50_000 }, context);
```

<a id="reload"></a>

## 重载

用一个已安装的名字安装扩展,就地一步替换它:

```typescript
registry.install(await loadCodingExtension()); // same name "coding": replaces the installed one
```

`registry.uninstall(extension)` 移除以该名字安装的扩展,无论是哪个对象。

已经启动的工作保留它取到的代码:运行中的工具调用在其旧实现下完成,每个任务阶段在阶段开始时从注册表解析一次钩子和代理。下一个阶段、请求或调用使用新代码。重启后,重新安装同样的扩展;扩展 `tasks` 的待决任务在它装好后恢复。

<a id="watching-a-conversation"></a>

## 监听对话

UI 需要的一切都是已提交的状态。`watch()` 返回对话结构视图的一个监听:附着时的值,随后每个触及它的提交,带该提交的 Chord 操作,一次一个回调:

```typescript
const watch = await root.watch(context);
render(watch.value); // the state at attachment
watch.start(async (call) => {
	if (call.kind !== "value") return; // Durable's watches end on a failure; they never send a failed call
	const { value, ops } = call;
	// value.entries: a window over the transcript, newest last; value.before: the entry just before it
	// value.docs["pi.live"]: the run, the running generation (streamed partial, retry, deferred), tool calls (output,
	//   details), compactions, and why the last run ended without an answer (runFailure)
	// value.docs["pi.inbox"], value.docs["pi.usage"], value.docs["pi.agent"], value.docs["pi.provider"]
	render(value);
	await send(ops); // for example to a remote client that applies them
});
// later: await watch.stop();
```

视图的 `entries` 是一个窗口,所以第一个值和重连都不必付整份转录本的代价。监听从最新的 50 个条目开始;新条目被追加,窗口将超过 100 个时其最旧的一次 splice 离开,留下最新的 50 个。`watch(context, { min, max })` 改变界限。`from` 选择第一个值从哪里开始(如同 `transcript.resume` 在掉线后做的);监听附着后提交的每个条目都被追加,所以越过最新条目的 `from` 从空开始并接收接下来的东西。压缩摘要和重置和其他条目一样就地;摘要的 `head` 说明它总结的条目在哪里结束。`conversation.context()` 给出模型看到的活跃转录本。

`ConversationTranscript` 保留客户端在窗口之外看过的东西:用视图的每个值调用 `merge()`,渲染它返回的 `items`——客户端的整份转录本,顶部一个 "load earlier" 标记,客户端漏掉条目的任何地方(停顿或重连后)一个 "load more" 缺口:

```typescript
import { ConversationTranscript } from "@earendil-works/pi-durable";

const transcript = new ConversationTranscript((query, limit, ctx) => root.entries(query, limit, undefined, ctx));
const watch = await root.watch(context);
render(transcript.merge(watch.value));
watch.start(async (call) => {
	if (call.kind === "value") render(transcript.merge(call.value));
});

// When a marker scrolls into view:
render(await transcript.loadEarlier(context)); // the page before the oldest entry
render(await transcript.fillGap(gap, context)); // the next page of a gap item

// Reconnect after a drop: only what was missed, when it fits the window, otherwise the newest entries and a gap.
const resumed = await root.watch(context, transcript.resume);
```

条目一经提交不再变化,所以 merge 只做加法;什么都不加的返回同一个 `items` 数组,留下来的项(条目、`earlier` 标记、界限不变的缺口)保留其对象,所以 UI 可以用缺口的项做它状态的键。在 `newest` 处或之前的空窗口(比如更旧的值)什么都不变。见 `test/examples/31-transcript.ts`。

监听是 Chord 的 `WatchHandle`(由 `@earendil-works/chord/watch` 导出;Durable 重导出它)。监听器每次调用得到一个按 `kind` 标记的 `WatchCall`,以及最新提交的 context:`{ kind: "value", value, ops, retired }`。Chord 的监听还有 `{ kind: "failed", error }` 调用,用于源能自行恢复的失败;Durable 的失败是最终的,所以 Durable 监听从不发一种,而是结束。监听只结束一次,`closed`(或 `stop()`)给出按 `kind` 标记的 `WatchEnd`:`stopped`、`aborted`(其取得 context 被中止)、`ended`(Harness 关闭,或任务文档的任务结束)、`listener_error` 或 `failed`(Harness 失败)。结束的监听保留其最后的值,不再引用 Harness。

必须与 Durable 的内存同步变化的适配器(比如视图之上的 Chord 源)附着同步观察者而不是监听:`harness.observeConversation(id, observer, context)`、`harness.observeTaskGraph(observer, context)` 和 `harness.observeDoc(token, ...scope, observer, context)` 返回当前的 `value` 和 `detach()`,并在之后每次变化时以 `WatchCall`(总是 `value` 调用)调用 `observer.advance(call, context)`,按内存接纳它的方式展开:已存提交在存储的提交内,延迟提交立刻(在它存储之前)。文档观察者在其地址上每次变化得到一个调用,所以退休又重建该文档的提交给两个;注册表变化改变任务的 `blocked` 原因时,任务图不经提交也推进。变化可能在 `observeXXX()` promise 落定前到达;其操作从观察者的 `value` 起适用。`observer.end(end)` 带一个 `WatchEnd` 来一次:Harness 关闭时、或对任务文档而言在结束其任务的提交的退休刚过时为 `ended`,Harness 失败时为 `failed`。`advance` 只记录变化:不 await、不调用 Harness、不抛出,且要快,因为每个提交都等它。抛出(或返回被拒绝的 promise)的被报告、被脱离,并以 `listener_error` 结束。监听建立在这些观察者之上。

回调运行期间落下的提交在下一个回调里一起递交:最新的视图和它们全部的操作,折叠而成(追加合成一次字符串连接,同一字段的 set 留最后一个)。超过 10,000 个待决操作时,回调改为得到一个根替换 `[["r", view]]`,持有整个最新视图,含其窗口。晚加入或重连的客户端从当前视图开始;不重放任何东西。

部分回答和工具输出默认至多每 100 ms 提交一次,监听立刻看到每次提交。存储晚一些且一起拿到,作为延迟提交(见[你自己的状态](#your-own-state)):随下一个读 `pi.live` 的提交(比如回答或工具的结束),最迟在 `settings.progress.persistWithinMs`(默认 1,000 ms)之后。崩溃至多丢大约那个窗口的一段回答或工具输出;第一秒内崩溃的流可能没留下中止条目,那次尝试的用量也不记录。`settings.progress` 改变间隔;存储是远端的宿主可以提交得更稀,例如 `{ partialIntervalMs: 500, outputIntervalMs: 500 }`。

<a id="busy-conversations"></a>

## 忙碌的对话

一次运行在处理一个输入时,对话是忙碌的。递交到忙碌的对话会把递交排进对话的收件箱,即视图里的 `docs["pi.inbox"]`:

```typescript
await root.submit({ type: "input", content: "Also run the tests" }, context); // follow-up (default)
await root.submit({ type: "input", content: "Use pnpm, not npm", whenBusy: "steer" }, context);
await root.submit({ type: "input", content: "Only if idle", whenBusy: "reject" }, context); // throws ConversationBusy
await root.submit({ type: "input", content: "Only if busy", whenBusy: "steer", whenIdle: "reject" }, context); // throws ConversationIdle when idle
await root.submit({ type: "write", entry: { kind: "app.note", data: "user opened a file" } }, context);
```

- **转向**放在当前工具轮之后,加入运行中的工作。
- **跟进**在运行作答时放入,开始下一次运行。
- **`whenIdle: "reject"`** 在没有运行工作时拒绝输入,所以它绝不自行开始一次运行。配 `whenBusy: "steer"` 时,它转向当前运行或抛 `ConversationIdle`。已作答并在等其[运行后任务](#work-at-the-end-of-a-run)的运行仍算在工作,所以这样的输入排队并开始下一次运行。
- **`admit(tx, draft)`** 在你自己的提交内接纳,规则相同,返回递交的 ID。你的检查、接纳和你的写入一起存下或都不存:

  ```typescript
  const id = await harness.commit(async (tx) => {
    const chat = await tx.doc(MyChat, root.id); // your own conversation document
    if (chat.muted.includes(userId)) throw new Error("Muted");
    const id = await root.admit(tx, { type: "input", content: text, whenBusy: "steer", whenIdle: "reject" });
    chat.sent.push({ id, userId }); // your own state, same commit
    return id;
  }, context);
  ```

  在提交自己的表写入(`appendEntry()`、`createTask()`、另一次接纳)之前调用它,每次提交一次:否则它在任何路径上都抛 `ReadAfterWrite`。文档可以在它前后读写。拒绝(`ConversationBusy`、`ConversationIdle`)在任何写入之前抛出,所以你可以接住。你的提交存好之前接纳是临时的:回调之后抛出时,递交不存在。任务和工具在各自的提交里经 `api.conversation(id)` 做同样的事;接纳放置的条目带任务的 `byTaskId`。
- **写入**追加一个条目而什么都不问模型。只有 `kind` 和 `data` 的写入不改变模型看到的东西,所以立即追加,即使在运行中途,也从不排队:聊天消息一发出就出现在转录本里。因此它可能排在更早递交、仍在排队的项之前,除非在一个排队的重置后面——那里它等着,免得被重置盖住。带 `model`、`head` 或 `edits` 的写入像转向一样等下一个边界。
- `await submission.abort(context)` 撤回一个排队的递交。
- [设置](#settings)的 `steeringMode: "all"` 和 `followUpMode: "all"` 一次放置所有排队项,而不是每轮一个。

运行失败时,排队项留在收件箱里,直到下一个输入、排队的写入或 continue 放置它们,最旧的在前。

运行没有回答就结束时,`docs["pi.live"].runFailure` 在下一次运行开始前说明原因:`model_error` 和 `no_model`(错误文本或缺失的模型在 `detail` 里)、`aborted`、`reset`、`interrupted`(宿主在模型作答时停掉,没有重试可用)、`faulted`、`orphaned`、`restart_limit`(运行的任务无法继续)、`turn_limit`(一个工具轮达到对话的 `maxTurns`)或 `nothing_to_answer`(下面的 continue 发现无可回答)。运行的输入也在其中,落定为 `unanswered`;落定的原因相同,只是孤儿运行的输入带着它被孤立的原因(`missing_task`、`task_too_old`、`migration_failed`),而那里的 `no_model` 没有 `detail`(spec §8.2)。

不打字就续上这样的运行,递交一个 continue。它在上下文原样上开始一次运行,于是模型回答停掉的运行留下的用户消息或工具结果:

```typescript
const live = await harness.snapshot(LiveDoc, root.id, context);
if (live?.run === undefined && live?.runFailure !== undefined) {
	const resumed = await root.submit({ type: "continue" }, context); // throws ConversationBusy while busy
	await resumed.wait(context); // done with the answer, or unanswered like any run
}
```

continue 从不排队:运行工作时它抛 `ConversationBusy`,因为有没有可续的取决于那次运行怎么结束。失败运行留下的排队项先被放置并加入该运行。无可回答的上下文(空的,或以一个回答结尾——包括在输出上限处截断的文本回答)让运行不经请求就结束,`unanswered` 带 `nothing_to_answer`。带工具调用又被截断的回答可以续:其调用从未运行,所以上下文以它们的错误结果结尾。工具可以经 `api.conversation(id)` 续它们拥有的对话,就像向它们递交一样。

输入作为 `pi.user` 条目放置。想让它显示为别的东西,给它一个带你自己的 kind 和 data 的 `entry`;模型仍把 `content` 当作那条用户消息看到:

```typescript
await root.submit(
	{
		type: "input",
		content: "ann: can you check the build?",
		entry: { kind: "chat.mention", data: { author: "ann", text: "can you check the build?" } },
	},
	context,
);
// placed as { kind: "chat.mention", data: { author: "ann", ... }, model: [{ role: "user", content: "ann: can you check the build?" }] }
```

它的行为和其他输入一样:开始一次运行、转向、跟进或拒绝,并被回答。排队期间,它的收件箱项携带该条目。以 `pi.` 开头的 kind 按约定留给 pi 核心(Durable 和建在它上的 pi 应用);你自己的命名用自己的前缀。

<a id="reset-and-handoff"></a>

## 重置与交接

`reset()` 开始一个新上下文。模型不再看到更旧的条目,但它们留在存储里:

```typescript
await root.reset(undefined, context);                                  // start from nothing
await root.reset("We were fixing the flaky login test. Continue.", context); // start from a handoff note
```

忙碌时,重置像写入一样排队。它在一个工具轮期间被放置时,当前运行结束:其输入以原因 `reset` 落定为 `unanswered`,排队的输入在新上下文里运行。

工具可以返回 `control: { handoff: "..." }` 用它的文本写同样的重置,但运行继续:下一个模型请求在新上下文里开始,递交以那个最终回答落定。排队的写入和转向落在交接文本之后,跟进等运行的结束,排队的 `reset()` 仍结束运行。当一轮的每个调用还返回 `terminate: true` 时,运行改为在交接后结束。

<a id="compaction"></a>

## 压缩

压缩缩小模型看到的东西:它总结更旧的条目,并追加一个持有摘要、且头着它保留的第一个条目的 `pi.compaction` 条目。更旧的条目留在存储里。

```typescript
const id = await root.compact("Keep the failing test names", context); // manual, with optional instructions
const { outcome } = (await harness.waitForTask(id, context)).state;
if (outcome.status === "completed" && outcome.result.submissionId !== undefined) {
	const placed = await (await harness.submission(outcome.result.submissionId, context))!.wait(context);
	console.log(placed.status); // "done", or "unanswered" with reason "stale"
}
```

摘要制作期间对话继续工作。对话空闲时摘要立即放置,否则在下一个轮次边界。Esc(`abort()`)取消手动压缩。

生成也自己压缩,由[设置](#settings)控制:

```typescript
settings: {
	compaction: {
		enabled: true, // automatic compaction; manual compact() always works
		reserveTokens: 16384, // above contextWindow - reserveTokens, the next request waits for a compaction
		keepRecentTokens: 20000, // roughly how much recent context stays verbatim
		backgroundTokens: 32768, // this far below that, a compaction starts in the background; 0 disables it
		modelOverrides: {
			// exact "provider/modelId"; each field set here replaces the one above for that model
			"local/small-32k": { reserveTokens: 4096, keepRecentTokens: 8000, backgroundTokens: 4096 },
		},
	},
}
```

固定的 token 数很少同时适合 32k 和 1M 的上下文窗口;`modelOverrides` 让一个 harness 服务两者。对话当前的模型在阈值检查时、上下文溢出后、以及压缩选择要总结的内容时挑条目。

一个对话可以有自己的压缩设置,形状相同,像 `maxTurns` 一样存在它的代理里:

```typescript
await root.configure({ compaction: { enabled: false } }, context); // no automatic compaction here, on any model
await research.configure(
	{ compaction: { keepRecentTokens: 60000, modelOverrides: { "local/small-32k": { keepRecentTokens: 12000 } } } },
	context,
);
await root.configure({ compaction: null }, context); // back to the settings
```

每个字段取自设定它的第一个层:对话的 `modelOverrides` 条目、设置的 `modelOverrides` 条目、对话自己的字段,然后设置。所以模型特定的值胜过一般的值,同一层上对话胜过 harness:上面,`research` 在任何地方都没有覆盖的模型上保留 60000 token,在 `local/small-32k` 上 12000;没有它自己的条目时它在那里会拿到设置的 8000。例外是对话上的 `enabled: false`,它也胜过设置的模型覆盖。变更整体替换已存的设置;`configure()` 对不是整数 0 及以上的 token 数抛 `RangeError`。子级和分叉像代理的其余部分一样继承它。

提供商因上下文太长而拒绝请求时,生成压缩并重试一次。会在当前上下文开始之前切着的摘要在放置时落定为 `stale`,所以几个同时在途时,切得最远的那个生效。总结开销计入 `pi.usage`。`CompactionTask` 上的 `beforeCompact` 钩子可以拒绝或提供它自己的摘要。

生成在阻塞阈值上等待的压缩失败时,生成也失败,不发请求:其输入以 `model_error` 落定为 `unanswered`,detail 为 `Compaction failed: <error>`。找不到可压缩东西或被拒绝的压缩让请求继续。

运行中的压缩列在 `docs["pi.live"].compactions` 里,带其 `trigger`(`manual`、`threshold` 或 `overflow`)、尝试次数和重试退避。最新的失败留在 `docs["pi.live"].compactionFailure`(任务、trigger、错误)里,直到一次压缩产出摘要。

<a id="hooks"></a>

## 钩子

钩子让扩展在选中它们的对话里观察或调整内置任务:

```typescript
import { GenerationTask, hook, ToolTask } from "@earendil-works/pi-durable";

const Guard = defineExtension({
	name: "guard",
	hooks: [
		hook(ToolTask, { beforeTool: (call) => (call.name === "bash" ? { block: "bash is disabled here" } : undefined) }),
		hook(GenerationTask, { onYield: (answer) => (needsMoreWork(answer) ? { kind: "continue", continue: "Keep going." } : undefined) }),
	],
});
```

- **生成:**`beforeRequest`(替换一次请求的消息)、`beforeProviderRequest`(替换一次请求的提供商请求体,例如设一个提供商特定的字段)、`afterResponse`、`onYield`(用另一条用户消息续运行,或决定回答是否成立的任务)、`afterTools`(一轮的工具完成后运行;可返回在轮结束前运行的任务)、`afterRun`(运行结束前运行的任务),以及 `onRunEnd`(观察每次运行的结束,[下面](#seeing-every-run-end))。任务用 `hookTask()`(下面)构建。
- **工具:**`beforeTool`(阻止、改写参数或让调用等待,下面)和 `afterTool`(替换结果)。`afterTool` 看到工具任务写的每个结果,包括 Harness 自己写的错误结果(不可用、无效、被阻塞、中断、轮次上限、中止),靠其诊断码区分;超过 `settings.restartLimit` 后它不再运行。中止时它在 abort 处理器内运行,所以慢钩子推迟 `abort()`。

要把钩子限定到某些对话,只在那里选中它的扩展,例如用 `configure({ extensions: { add: [Guard] } })`。

钩子读取已提交的文档(`api.snapshot()`)和对话的原始历史(`api.entry()`、`api.entries()`),压缩从不改变它们。

<a id="gates-before-a-tool-runs"></a>

### 工具运行前的关卡

`beforeTool` 钩子可以返回 `{ sleep: { signals?, until? } }`,在调用运行前把它停驻,比如等到某个人批准它。每次唤醒都从头再跑一遍调用的检查,包括每个 `beforeTool` 钩子,所以关卡用 `api.readSignal()` 读它的键,放行、阻止,或在新键上再次睡眠:

```typescript
const Approval = defineSignal({ name: "approvals.decision", version: 1, schema: obj({ allow: bool() }) });
const DAY = 24 * 60 * 60 * 1000;

const Approvals = defineExtension({
	name: "approvals",
	hooks: [
		hook(ToolTask, {
			beforeTool: async (call, api, context) => {
				if (call.name !== "bash" || !isRisky(call.arguments)) return undefined;
				const key = digest(call.arguments); // other arguments, another question
				const state = await api.readSignal(Approval, key, context);
				// One deadline per question: later passes reuse the memoized one.
				const until = await api.memo(`approvals.until.${key}`, api.now() + DAY, context);
				if (state === undefined) return { sleep: { signals: [Approval.key(key)], until } };
				if (state.kind === "expired") return { block: "No approval within a day" };
				return state.value.allow ? undefined : { block: "Not approved" };
			},
		}),
	],
});
```

- 第一个 `block` 或 `sleep` 停住链条。只有完整的一遍检查不带任何二者结束时,调用才执行;此后 `beforeTool` 对它不再运行。
- 期间调用的槽位是 `sleeping`;展示该问题的东西用 `harness.signal()` 和槽位的任务 ID 递上答案。
- 安装或移除扩展、以及重开 Harness,会唤醒停驻的关卡,所以现在装的关卡做决定。像上面一样 memoize 期限,并让关卡的副作用幂等:它每次唤醒都再跑。
- 一次批准绑定到它看到的参数;之后改写参数的钩子可能让调用带着没人批准的参数运行。相应地排这类扩展的顺序。
- 违反规则的睡眠(既无 `until` 又无信号、已经服务过一次等待的键)以 `invalid_park` 错误结果结束调用。

<a id="work-at-the-end-of-a-run"></a>

### 运行结束时的工作

`afterRun` 钩子在运行作答后、不经工具调用地开始持久工作:比如编辑文件的运行之后跑项目的测试。它返回用 `hookTask()` 构建的任务,生成把它们创建为自己的子级并在运行结束前等待:

```typescript
import { defineExtension, GenerationTask, hook, hookTask, ToolResultEntry } from "@earendil-works/pi-durable";

const TestsAfterEdits = defineExtension({
	name: "tests-after-edits",
	tasks: [RunTests], // a task of yours, defineTask(): runs the tests, then commits its result
	hooks: [
		hook(GenerationTask, {
			afterRun: async (run, api, context) => {
				// The run's own entries, also those a compaction summarized.
				const range = { minEntryId: run.first, maxEntryId: run.last, order: "ascending" } as const;
				const { items } = await api.entries(range, 1000, undefined, context); // page with `next` for longer runs
				const edited = items.some((entry) => {
					const message = entry.model?.[0];
					return ToolResultEntry.is(entry) && message?.role === "toolResult" && message.toolName === "edit";
				});
				return edited ? { tasks: [hookTask(RunTests, { command: "npm test" })] } : undefined;
			},
		}),
	],
});
```

- **时机:**最终回答或 `terminate` 轮之后,不在 `onYield` 续跑让运行继续时,失败或中止后从不。
- **回答优先:**回答被提交、运行的输入落定为 `done`,之后才问钩子,所以 `Submission.wait()` 在回答处落定。
- **完成前忙碌:**`pi.live.run` 留着,`run.afterRun` 列出任务,所以对话忙碌且 `waitForIdle()` 把它们算上;Stop 中止它们;崩溃恢复它们。它们存在之前的崩溃会再问一次钩子,存在之后绝不问两次。
- **期间的输入:**转向和跟进排队,任务完成后开始下一次运行;`whenBusy: "reject"` 和 continue 抛 `ConversationBusy`。
- **给模型的结果:**任务在其提交前拿到其对话的句柄,`const handle = (await runtime.conversation(runtime.conversationId, context))!`,并在自己的表写入之前、在提交内用 `handle.admit(tx, draft)` 接纳一个写入或跟进(比如 "the tests failed: ...")。两者在运行结束时放置:写入在任何排队的用户输入之前,跟进按队列顺序和其余一起。跟进开始一次修复运行,它带着新的轮次预算再问 `afterRun`,所以在你的扩展里给这类循环封顶。
- **坏请求**(未安装或内置的任务、非 JSON 输入、抛出的 `initial()`)通过 `onReport` 对着钩子的扩展报告并跳过;运行仍结束。

### 回答成立之前与一轮结束后的工作

`onYield` 和 `afterTools` 钩子用同样方式返回任务(用 `hookTask()` 构建),作为生成的子级:

```typescript
const Reviewer = defineExtension({
	name: "reviewer",
	tasks: [Review, AskToGoOn], // tasks of yours
	hooks: [
		hook(GenerationTask, {
			// Review completes with a YieldDecision: { continue: "Explain your reasoning." } sends the agent back.
			onYield: async () => ({ tasks: [hookTask(Review, null)] }),
			// AskToGoOn completes with an AfterToolsDecision: { terminate: true } ends the run after this round.
			afterTools: async () => ({ tasks: [hookTask(AskToGoOn, null)] }),
		}),
	],
});
```

- **`onYield` 任务决定回答是否成立。**回答在转录本里,但运行的输入保持打开,所以 `Submission.wait()` 和每个调用方只看到任务放行的回答。任务从 `docs["pi.live"].run.yield.answer` 读回答的条目。按创建顺序,第一个以带有效用户输入的 `{ continue }` 完成的任务把代理送回同一次运行继续工作,除非期间排了用户消息或重置;无效的传给下一个任务。用这个做审查;对已成立回答的工作(比如递送它)用 `afterRun`。
- **`afterTools` 任务在轮结束前运行。**以 `{ terminate: true }` 完成的一个结束运行,如同一轮里所有调用都要求终止;想让代理改道的那个在其最终提交里递交一个转向。除 `null` 或 `AfterToolsDecision` 以外的任何结果都被报告并忽略。
- **停驻:**这些任务可以在信号上睡眠(比如某人的回答),所以等待时会话不持有进程。

<a id="seeing-every-run-end"></a>

### 观察每次运行的结束

`onRunEnd` 钩子观察每次运行的结束,无论怎么结束:作答、被 `terminate` 轮结束、以任何 `runFailure` 原因失败、中止或重置。它适合宿主按运行留在内存里的状态,比如应在运行停下时停下的状态行或计时器:

```typescript
const Status = defineExtension({
	name: "status",
	hooks: [
		hook(GenerationTask, {
			onRunEnd: (end, api) => {
				// end.kind: "answered" (reason "answer" or "terminate", `answer`, `cut` when its after-answer tasks were stopped)
				// or "unanswered" (reason and detail as in `pi.live.runFailure`)
				statusLine.set(api.conversationId, end.kind === "answered" ? "done" : `stopped: ${end.reason}`);
			},
		}),
	],
});
```

- **一次,在结束提交之后:**结束一次运行的提交是唯一报告它的那个。钩子在那次提交发布后一个 microtask 被调用,在那些等待继续之前、也在对话的下一次运行问任何钩子之前,所以一次运行的结束总在下一场开始之前,即使下一场在同一次提交里开始。`afterRun` 留住运行时,`Submission.wait()` 已在回答处落定,早于运行的结束。
- **它拿到什么:**`end.taskId`(结束它的生成,每次结束唯一),以及界定运行历史的 `end.first` 和 `end.last`,供 `api.entries({ minEntryId: first, maxEntryId: last })` 用。`api` 只读已提交的状态;钩子没有任务、没有 memo,也改不了任何东西。
- **从不被等待:**慢钩子不推迟任何东西,其 context 在 Harness 关闭时中止。抛出或拒绝通过 `onReport` 对着钩子的扩展报告,该次中止之后的拒绝除外。
- **续跑不算:**`onYield` 续跑、工具轮后的下一个请求和交接是同一次运行;空闲时的重置或写入不结束任何运行。
- **不重递:**提交结束的进程调用钩子,或者谁都不调:结束后立刻崩溃会丢掉这次调用,重开的 Harness 绝不再补。被崩溃或 close 切断的运行在下一个进程里结束,由它那时调用。不能丢的工作放进任务(`afterRun`),而 `pi.live.runFailure` 保留最新一次运行为何失败。

<a id="more-conversations-and-forks"></a>

## 更多对话与分叉

```typescript
const other = await harness.createConversation({ ownership: { kind: "ownerless" } }, context);
const fork = await root.fork(entryId, { ownership: { kind: "ownerless" } }, context);
```

分叉看到其父级到 `entryId` 为止的条目,并独立继续。它保留父级在该条目时的代理,但拿到一个新的提供商会话身份。两者都接受 `agent` 和 `init`,在创建提交中生效。

<a id="abort-and-subagents"></a>

## 中止与子代理

`await root.abort(context)` 停住一个对话:排队的输入被撤回(排队的写入留着,以 `onAbort: "keep"` 递交的输入也留着),其当前工作的每个任务被中止,调用在对话空闲时落定,带着它撤回的输入(`ConversationAbortResult`, `{ withdrawn }`,各是它的 `pi.inbox` 项及其对话)。它们在标记运行的提交里决定,所以宿主可以把每个交还给发送方,不漏掉准备中止期间到达的那个。

对话可以被任务**拥有**。子代理工具在 `api.commit()` 内用 `ownership: { kind: "task", taskId: api.taskId }` 创建其子级,然后经 `api.conversation(id)` 驱动它:

```typescript
const Subagent: Extension = defineExtension({
	name: "subagent",
	tools: [
		defineTool({
			name: "subagent",
			description: "Delegate a self-contained task to a subagent and get its answer back.",
			parameters: obj({ task: str() }),
			replay: "safe", // a rerun after a crash finds the same child and submission
			execute: async (args, api, context) => {
				const child = await api.commit(async (tx) => {
					// The ownership index remembers the child, so a rerun reuses it.
					const existing = (await tx.scanConversations({ ownerTaskId: api.taskId }, 1)).items[0];
					if (existing !== undefined) return existing.id;
					// Starts as a copy of this conversation's agent: model, extensions, tools, cwd.
					const created = await tx.createConversation({ ownership: { kind: "task", taskId: api.taskId } });
					// A cheaper model, and no subagents of its own.
					await configure(tx, created.id, { model: haiku, extensions: { remove: [Subagent] } });
					return created.id;
				}, context);
				await api.details({ conversationId: child }, context); // lets a UI attach to the child
				const request = { type: "input", content: args.task, requestId: `subagent:${api.taskId}` } as const;
				const settled = await (await (await api.conversation(child, context))!.submit(request, context)).wait(context);
				return { output: [{ type: "text", text: settled.status }] };
			},
		}),
	],
});
```

拥有的工作属于其所有者:

- 中止调用就中止子级。调用失败也一样:`execute()` 抛出,或崩溃打断一个不是 replay-safe 的调用。
- 父级只在子级空闲后才空闲。
- 用 `{ background: true }` 创建的任务是一个边界:它拥有的工作熬过父级的中止,也不让父级忙碌。`root.abort(context, { background: true })` 也中止它。

示例以产品代码展示这两种模式:

- [`21-subagent-foreground.ts`](test/examples/21-subagent-foreground.ts):上面那个工具,返回子级的回答。UI 通过调用的 `details` 找到子级,把子级的事件缩进打印在调用之下。
- [`22-subagent-background.ts`](test/examples/22-subagent-background.ts):一个 `subagent` 工具背后的持久子代理,负责派生、发消息(转向或跟进)、等待、停止和列出它们。每个子级由一个后台锚任务拥有,所以父级的 Esc 和空闲等待都够不到它。每条消息由一个后台报告任务递送,它在回答到达后把回答作为跟进输入发回父级;请求 ID 让重启不会把消息或报告发两次。

<a id="child-tasks"></a>

## 子任务

任务可以拥有子任务(用 `ownership: { kind: "task", taskId }` 创建),并通过提交一个 `waiting` 状态等待它们:

```typescript
pay: async (task, runtime, context) => {
	await runtime.commit(async (tx) => {
		const payments = [];
		for (const card of task.input.cards) {
			payments.push(await tx.createTask(Payment, { card }, { ownership: { kind: "task", taskId: task.id } }));
		}
		// Resume in `decide` once every payment is done; the first failure aborts the rest.
		return { status: "waiting", checkpoint: { phase: "decide", payments }, on: payments, policy: "failFast" };
	}, context);
},
decide: async (task, runtime, context) => {
	const outcomes = await runtime.outcomes(task.state.checkpoint.payments, context);
	// ...commit the checkout's own outcome
},
```

- **等待:**等待期间任务不运行代码。`allSettled` 时它在 `on` 中每个任务都完成后恢复;`failFast` 时第一个失败的子级也中止其他子级;`any` 时一个完成就恢复,且 `task.state.wake`(`{ reason: "tasks", ended }`)列出已结束的那些。`on` 也可以点名其他任务,配 `allSettled` 或 `any`。
- **收尾:**在自己拥有的工作仍在运行时完成的任务是 `completing`:它的结局已决定,但要等那个工作完成才变为终态、`waitForTask()` 才返回。失败或中止的结局先中止那个工作。
- **中止:**abort 自底向上运行。中止一个任务先中止它拥有的工作,它自己的 abort 处理器在那个工作完成后才开始,所以每个任务撤销自己的影响。

[`23-child-tasks.ts`](test/examples/23-child-tasks.ts)跑一个带四笔付款的结账:一张被拒的卡、一次取消的结账,以及付款运行中的一次重启。

<a id="task-graph"></a>

## 任务图

`harness.watchTaskGraph(context)` 把会话的每个存活任务当作一个值来监听,供任务面板或调试用,如同对话的 `watch()`。每个节点有其所有者边(`owner` 任务;由它的对话拥有的任务则没有)、其状态、是否 `background` 或被中止标记,以及它拥有的对话。

```typescript
const graph = await harness.watchTaskGraph(context);
graph.start(async (call) => {
	if (call.kind !== "value") return;
	for (const node of Object.values(call.value.tasks)) {
		const status = node.state.status === "waiting" ? `waiting on ${node.state.on.join(", ")}` : node.state.status;
		console.log(`${node.id} ${node.kind} ${status}`, node.owner ?? `conversation ${node.conversationId}`);
	}
});
```

任务随创建它的提交出现,随使它成为终态的提交离开。状态是已提交的那些:`pending`、`running`、`waiting`(带 `on` 和 `policy`)、`sleeping`(带 `until` 和它等待的 `signals` 键,设了的话)、`completing`(所扣结局的状态)。重启后,原本 `running` 的任务显示为 `pending`,直到它们再运行。待决任务是否被缺失的定义阻塞不是图的一部分;`harness.inspect()` 报告那个。图只列存活任务:子代理的所有者任务成为终态后,其对话里后来的任务是顶层节点,对话的 `ConversationRecord.owner`(也在其视图的 `conversation` 里)把它链接到父级。[`23-child-tasks.ts`](test/examples/23-child-tasks.ts)在付款运行期间打印结账的树。

<a id="your-own-state"></a>

## 你自己的状态

文档是与条目一起提交的类型化 JSON 对象。定义一个,并在提交中编辑它:

```typescript
import { defineDoc } from "@earendil-works/pi-durable";

const Todos = defineDoc<{ items: string[] }>({
	kind: "app.todos",
	version: 1,
	scope: "conversation",
	history: "latest", // or "rewindable" to read old values with snapshotAsOf()
	fork: "initial", // what a fork starts with: "initial", "current", or "asOf"
	initial: () => ({ items: [] }),
	checkpointWhen: () => false, // required: true stores this change as a complete base, bounding replay
});

await root.commit(async (tx) => {
	(await tx.doc(Todos, root.id)).items.push("write docs");
}, context);
console.log(await harness.snapshot(Todos, root.id, context));
```

改动丢了也不心疼的提交(比如你自己的流式进度)可以先显示、后存储:

```typescript
await root.commit(
	async (tx) => {
		(await tx.doc(Todos, root.id)).items.push("draft"); // a document like Todos: latest, fork "initial"
	},
	context,
	{ persistence: { kind: "deferred", withinMs: 1_000 } }, // without withinMs: settings.progress.persistWithinMs
);
```

监听和视图立刻看到它。存储随下一个读写该文档的提交拿到它,在文档离开内存前、close 时、最迟约 `withinMs` 后;`observeCommits()` 那时看到它,连同确切存下的东西(提交退休的文档只显示为它的退休)。崩溃丢掉尚未存储的东西,所以在读它的提交之外,不要从这样的值推导任何持久的东西。只有除了 `history: "latest"` 且 `fork: "initial"` 的已有文档外什么都不改的提交才被延迟;其中的任何其他东西(比如条目、新文档或任务状态)都立即存储。

`harness.watchDoc()` 像上面的视图一样监听一个文档。文档监听跟着它的地址走:退休是一个带 `retired: true`、监听最后拿到的值(退休提交本身里的变化不显示)且没有 ops 的调用,在那里后来创建的文档以 `[["r", value]]` 到达同一监听。任务文档的监听随其任务以 `ended` 结束:在结束该任务的提交的退休调用返回后,或该调用从未递送时(监听从未开始)在 Harness close 时;它的一个观察者在退休刚过后拿到 `end({ kind: "ended" })`。`HarnessOptions.conversationCreated(tx, conversation)` 在每个创建或分叉对话的提交里运行,包括工具的原始 `tx.createConversation()`,所以每个对话都得到你的文档;`createConversation()`、`fork()` 和 `root()` 里的 `init` 在同一次提交写每次调用的数据。扩展的工具、段和钩子经 `api` 或 `input.read` 读它们自己的文档,并把缺失的一个当作其默认值([`10-extension-state.ts`](test/examples/10-extension-state.ts))。

<a id="usage-and-cost"></a>

## 用量与成本

每个对话在 `docs["pi.usage"]` 里保留 token 和成本总量:模型响应按 `provider/model`,报告用量的工具结果按工具名。失败和中止的尝试也计数。整个会话的:

```typescript
const usage = await harness.usage(context); // { models: { "openai/gpt-6-sol": Usage }, tools: {...} }
```

宿主可以加上不是任何条目的开销(比如它自己发送的提示词缓存刷新),在自己的提交里用 `recordUsage(tx, conversationId,
bucket, key, usage)`:同样的总量,同样的键。

```typescript
await harness.commit((tx) => recordUsage(tx, conversationId, "models", `${provider}/${model}`, usage), context);
```

<a id="storage"></a>

## 存储

| 后端 | 导入 | 说明 |
|---|---|---|
| Memory | 包根的 `MemoryStorage` | 什么都不持久化。 |
| IndexedDB | `@earendil-works/pi-durable/storage/indexeddb` 的 `IndexedDbStorage.open(name)` | 一个 IndexedDB 数据库里仅限浏览器的存储。 |
| SQLite | `@earendil-works/pi-durable/storage/sqlite/node` 的 `openNodeSqliteStorage(file)` | 一个数据库文件。WAL 模式,`synchronous = NORMAL`:提交熬过进程崩溃;最新的可能在断电或宿主故障时丢失。 |
| JSONL | `@earendil-works/pi-durable/storage/jsonl/node` 的 `openNodeJsonlStorage(directory, context)` | 一个目录里的只追加文件。传 `{ fsync: true }` 在标记前刷写提交写过的文件、以及提交创建过目录时的该目录;`{ readOnly: true }` 查看另一个进程在写的目录。也把整个历史留在内存里,所以内存随之增长;长跑的代理用 SQLite。 |
| Cloudflare Durable Object | `@earendil-works/pi-durable/storage/sqlite/cloudflare` 的 `openDurableObjectSqliteStorage(ctx.storage)` | 一个以 SQLite 为底的 Durable Object 的 SQLite 存储;提交是它的存储事务。 |

在浏览器里,用 `await IndexedDbStorage.open(name)` 打开 IndexedDB 存储。同一时刻必须只有一个所有者持有数据库;
用 [Web Lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API) 罩住它的生命周期,而不是在相互竞争的
tab 或 worker 里打开它。持久保留要紧时调用 `await navigator.storage.persist()`。

共享一个数据库时,SQLite 存储可以给它的表和索引加命名空间:给
`SqliteStorage.open(database, options)`、`openNodeSqliteStorage(path, options)` 或
`openDurableObjectSqliteStorage(ctx.storage, options)` 传 `{ prefix: "pi_" }`。存储把带前缀的名字渲染进它的 SQL,
所以适配器不需要支持。前缀必须是 SQLite 标识符且不能以 `sqlite_` 开头;宿主可以再多保留一些,比如 Durable
Objects 里的 `_cf_`。改变前缀不迁移已有数据。

经 Cloudflare 适配器用同一存储对象打开的多个 Pi 存储自动共享一个
操作队列。要和宿主表共享数据库,创建一个适配器并把它用于 Pi 和所有宿主查询;
直接的存储调用绕过队列,可能随一个 Pi 事务一起回滚:

```typescript
const database = new DurableObjectSqliteDatabase(ctx.storage);
const piStorage = await SqliteStorage.open(database, { prefix: "pi_" });
await database.exec("CREATE TABLE IF NOT EXISTS host_notes (text TEXT)");
await database.run("INSERT INTO host_notes (text) VALUES (?)", text);
```

一个进程同一时刻写一个存储;没有跨进程的锁。打开 JSONL 存储也会写:它截断撕开的行和未确认的 sidecar 记录,并移除后来的提交变得不必要的 sidecar 记录。因此查看另一个进程在写的目录时用 `{ readOnly: true }` 打开:那种 open 什么都不写、在内存里跳过相同的记录、持有 open 时已提交的状态,其 `commit()` 以 `JsonlStorageReadOnlyError` 拒绝。与提交竞争的只读 open 会被重试。可移植的 SQLite 和 JSONL 核心(`/storage/sqlite`、`/storage/jsonl`)不需要 Node API 就能运行(比如在 Bun 或 Cloudflare Durable Objects 里),给定一个异步的 `SqliteDatabase` 门面或来自 `@earendil-works/pi-durable/env` 的 `FileSystem`。

SQLite 适配器实现基于 promise 的 `exec`、`run`、`get`、`all`、`transaction` 和 `close`。`run`、`get` 和 `all` 接受 SQL 文本加位置绑定;适配器可以按 SQL 文本缓存预备语句。事务回调收到一个事务句柄;事务里的所有工作必须用它,句柄在回调落定时过期。适配器必须把无关操作和其他事务排到事务完成之后,所以在回调里调用 `database` 本身永不落定:

```typescript
await database.transaction(async (transaction) => {
	await transaction.exec("CREATE TABLE example (value TEXT)");
	await transaction.run("INSERT INTO example (value) VALUES (?)", "stored atomically");
});
```

自定义后端的 `commit(batches, receive, context)` 按顺序存 `batches`,每个是一次带自己 seq 的原子提交,对着更早的那些留下的状态检查,往返次数越少越好。它在自己的检查拒绝第一个批次处停下(全局 ID、文档操作、copy 解析):它之前的批次保持已存,它和之后的不存。都持久后,它按顺序同步地对每个已存批次调用 `receive(index, seq)`,然后以 `{ stored, refused? }` 落定;结局未知时拒绝(连接丢失、语句或 `COMMIT` 失败)。`receive` 是一张持久性收据:会话之后一次一个地发布每个批次,所以内存和每个视图从不显示半截日志。`receive` 不调用任何 Storage 方法、从不抛出。自定义后端可以用任何兼容 Vitest 或 Jest 的运行器跑共享的一致性套件(它也检查这些):

```typescript
import { registerStorageConformance } from "@earendil-works/pi-durable/testing";
import { describe, expect, it } from "vitest";

registerStorageConformance({ describe, expect, it }, "My Storage", async (use) => {
	const storage = await openMyStorage();
	try {
		await use(storage);
	} finally {
		await closeMyStorage(storage);
	}
});
```

包根加载 pi-schema,因为工具任务用 pi-ai 的 `validateToolArguments()` 校验参数。

<a id="errors"></a>

## 错误

三条规则决定一个错误做什么:

1. **存储错误结束 Harness。**撞上它的调用以该错误拒绝。它之后的一切、以及每个待决的等待,都以 `SessionFailed` 拒绝(其 `cause` 是该错误);监听以 `failed` 结束;运行中的任务收到中止信号;`onReport` 收到一次错误。Harness 随后自行关闭。什么都不重试;自定义存储自己重试它的瞬时失败。重新打开来恢复:提交是原子的,所以存储是一致的,用同一 `requestId` 重新递交会找到一个已接纳的递交。
2. **无效的读取只失败那次调用:**存储读取对坏的 cursor、未知的对话、或文档不保留的历史抛 `StorageRequestError`。你取消的读取也只失败它自己。豁免只覆盖读取:`commit()` 或 `mintId()` 的任何错误(包括 `StorageRequestError`)都像规则 1 那样结束 Harness。
3. **你的代码只失败它自己的单元:**抛出的任务阶段使该任务故障,抛出的工具得到错误结果,抛出的钩子被报告并跳过(`beforeTool` 阻止调用),抛出的提交回调回滚那次提交。抛出或返回被拒绝 promise 的监听器被报告,其他监听仍运行。例外是 `snapshot()` 抛出的宿主 `RegistryReader`:没有它 Harness 无法调度,所以它像存储错误那样让 Harness 失败。

`harness.closed` 在 Harness 已关闭后落定(经 `close()` 或在存储错误后),所以宿主这样在失败时重启:

```typescript
harness.closed.then((end) => {
	if (end.kind === "failed") reopen(end.error);
});
```

失败自行关闭 Harness;那次关闭完成后 `closed` 落定,即使存储没能干净地关闭。关闭等运行中的任务代码返回,所以无视其中止信号的代码推迟 `closed`。

<a id="examples"></a>

## 示例

可运行的示例在 [`test/examples`](test/examples)。从本包目录这样运行一个:

```bash
node --conditions=source --experimental-strip-types test/examples/13-chat.ts
```

| 示例 | 展示 |
|---|---|
| [13-chat](test/examples/13-chat.ts) | 一问一答 |
| [15-real-model](test/examples/15-real-model.ts) | 从 OpenAI 流式输出一个回答 |
| [16-coding-tools](test/examples/16-coding-tools.ts) | JSONL 存储上用工具的一轮 |
| [17-print](test/examples/17-print.ts) | 打印模式:递交提示词,打印回答 |
| [18-json](test/examples/18-json.ts) | JSON 模式:原始视图操作,或 SQLite、JSONL、内存上每次变化的追加条目和 `pi.live` |
| [19-inbox](test/examples/19-inbox.ts) | 忙碌时的转向、跟进、写入和撤回 |
| [20-late-join](test/examples/20-late-join.ts) | 运行中途附着视图:运行中工具的输出,然后是流式回答 |
| [21-subagent-foreground](test/examples/21-subagent-foreground.ts) | 调用拥有子级的 replay-safe 子代理工具,子级转录本显示在调用之下 |
| [22-subagent-background](test/examples/22-subagent-background.ts) | 持久子代理:派生、转向、停止、列出,回答报告回来,重启安全 |
| [23-child-tasks](test/examples/23-child-tasks.ts) | 拥有并等待四笔付款的结账:failFast、中止、重启 |
| [24-compaction](test/examples/24-compaction.ts) | 长聊天的后台压缩、手动压缩和上下文溢出后的压缩 |
| [25-coding-agent](test/examples/25-coding-agent.ts) | CodingTools、来自设置对象的实时设置、跟随对话目录的环境 |
| [26-plan-mode](test/examples/26-plan-mode.ts) | 带自己文档的只读计划模式扩展,用 `configure()` 切换 |
| [27-reviewer](test/examples/27-reviewer.ts) | 审查者对话:自己的模型、扩展、工具、目录和审查循环 |
| [28-sandbox-per-conversation](test/examples/28-sandbox-per-conversation.ts) | 每对话一个环境,从应用文档查出 |
| [29-tool-override](test/examples/29-tool-override.ts) | 某些对话的同名 bash,以及计时胜出 bash 的包装器 |
| [30-reload-and-restart](test/examples/30-reload-and-restart.ts) | 调用中途重载扩展,以及已存选择熬过重启 |
| [31-transcript](test/examples/31-transcript.ts) | 窗口化视图之上的客户端转录本:实时追加、带缺口的停顿、加载缺口和更早的页,以及用 `from` 恢复 |
| [32-tests-after-edits](test/examples/32-tests-after-edits.ts) | 每个编辑文件的运行后跑测试的 `afterRun` 钩子、失败时的修复运行、等它们的输入 |
| [33-turn-limit-and-continue](test/examples/33-turn-limit-and-continue.ts) | 每对话轮次上限、`runFailure`、不经用户消息的续跑 |
| [34-submit-in-commit](test/examples/34-submit-in-commit.ts) | 用 `admit(tx, draft)` 和 `whenIdle: "reject"` 在宿主自己的提交内接纳访问者的转向 |
| [35-durable-on-the-store](test/examples/35-durable-on-the-store.ts) | Chord 宿主的存储里 `StoreStorage` 上的 Harness,挨着一个 Chord 对象自己的表:一个提交队列、一个 id 分配器、一份导出 |
| [36-durable-views](test/examples/36-durable-views.ts) | 用 `self.follow` 跟随 Durable 视图的 Chord 对象:它的帧和一个读被跟随值的成员 |
| [37-harness-registry](test/examples/37-harness-registry.ts) | Chord 对象里的 Harness:经 Chord 注册表贡献的扩展,以及一个关闭时移到下一个 Harness 的跟随者 |
| [38-signals](test/examples/38-signals.ts) | `defineSignal()`、`harness.signal()` 的每种结果,以及早期信号立即唤醒睡眠 |
| [39-ask-a-person](test/examples/39-ask-a-person.ts) | 带期限地在人的回答上睡眠的任务:被回答,然后过期且晚到的回答被拒;睡眠时的 `wake()` |
| [40-tool-waits-for-webhook](test/examples/40-tool-waits-for-webhook.ts) | 停驻在其 webhook 信号上的 CI 工具:停驻前的崩溃(幂等 memo)和停驻时的 Stop(`cancel`) |
| [41-tool-polls](test/examples/41-tool-polls.ts) | 按时间停驻、带退避轮询慢任务的工具 |
| [42-parallel-children](test/examples/42-parallel-children.ts) | `executeTool(..., { wait: false })` 和带 `policy: "any"` 的停驻,跨唤醒按键收集结果 |
| [43-subagent-waits](test/examples/43-subagent-waits.ts) | 子级停在人身上时,停在 `SubmissionSettled`(`notify`)上的子代理工具 |
| [44-approval-gate](test/examples/44-approval-gate.ts) | 以参数为键、期限 memoize 的 `beforeTool` 审批关卡,每次唤醒再问第二个关卡,拒绝与过期 |
| [45-review-on-yield](test/examples/45-review-on-yield.ts) | `{ continue }` 把代理送回去的 `onYield` 审查任务,以及排队的用户消息胜过它 |
| [46-after-tools-terminate](test/examples/46-after-tools-terminate.ts) | 问人是否继续的 `afterTools` 任务:先转向,再 `{ terminate: true }` |
| [47-fit-images](test/examples/47-fit-images.ts) | 存储前 fit 到模型限制的图像:`fitImage` 处理的附件照片,`fit-images` 扩展处理的工具截图 |
| [48-run-ends](test/examples/48-run-ends.ts) | 看到每次运行结束的 `onRunEnd` 钩子:一次回答、一个模型错误、一次中止,以及第一个之后排队的跟进的运行 |
| [00](test/examples/00-conversation.ts)–[12](test/examples/12-recovery.ts) | 底下的层:会话、文档、分叉、监听、Harness、代理配置、重载、扩展状态、任务、恢复 |

调用 OpenAI 的示例需要 `OPENAI_API_KEY`;其余大多使用 faux 提供商。

<a id="design-documents"></a>

## 设计文档

- [`docs/spec.md`](https://github.com/earendil-works/pi/blob/main/packages/durable/docs/spec.md):规范性规范

基准测试:`npm run bench:storage`、`npm run bench:storage:memory`、`npm run bench:tool-output` 和 `npm run bench:nested-tools`。

## 许可

MIT
