# @earendil-works/pi-codemode

[English](README.en.md) | [简体中文](README.md)

在 QuickJS VM(编译为 WebAssembly)里运行模型写的 JavaScript,唯一的本领是调用注入的工具。嵌套的工具调用从不进入 LLM 上下文;只有脚本的输出和返回值进入。

脚本使用 `tools`、`ALL_TOOLS`、`text`、`image`、`exit`、`store` 和 `load`,并可以以一行 `// @options:` 开头。编码代理用它实现内置的 `codemode` 工具。它没有 pi 依赖,也可以单独使用,把任意函数(远程 API、MCP 服务器、应用服务)暴露给模型写的脚本。

本包在两类环境里运行。每类有自己的沙箱类,但共享一套 API、一套脚本环境和一种结果格式:

| 环境 | 沙箱 | 导入自 | 脚本跑在哪 |
| --- | --- | --- | --- |
| Node 和 Bun | `CodemodeSandbox` | `@earendil-works/pi-codemode` | 每次执行一个工作线程 |
| Cloudflare Workers 和 Durable Objects | `RemoteCodemodeSandbox` | `@earendil-works/pi-codemode/portable` | 单独部署的 Worker 里的一个 Durable Object |

见[在 Node 和 Bun 上使用](#usage-on-node-and-bun)和[在 Cloudflare Workers 上使用](#usage-on-cloudflare-workers)。第三个沙箱 `InlineCodemodeSandbox` 为其他运行时、或在可以接受阻塞调用方的 Cloudflare 上,在调用线程上运行脚本。

<a id="usage-on-node-and-bun"></a>

## 在 Node 和 Bun 上使用

```ts
import { CodemodeSandbox } from "@earendil-works/pi-codemode";

const sandbox = new CodemodeSandbox({
	timeoutMs: 60_000,
	tools: [
		{
			name: "read",
			execute: async (args, { signal }) => {
				const { path } = args as { path: string };
				return await readFile(path, "utf8");
			},
		},
	],
});

const result = await sandbox.execute(`
	const source = await tools.read({ path: "package.json" });
	text("bytes " + source.length);
	return JSON.parse(source).name;
`);

console.log(result.output); // [{ type: "text", text: "bytes 1234" }]
if (result.ok) console.log(result.value); // "@earendil-works/pi-codemode"
else console.error(result.error.kind, result.error.message);

await sandbox.close();
```

`code` 是一个 async 函数的体:`return` 和顶层 `await` 可用。在每个沙箱里,脚本内都有:

- `tools.<name>(args)` 返回一个 promise。参数和结果经过一次 JSON 往返。抛出的工具以带同样消息的 `Error` 拒绝。工具名也作为标识符暴露:标识符里不合法的字符变成 `_`(`toCodemodeIdentifier`),所以 `my-tool` 既是 `tools.my_tool`,也是 `tools["my-tool"]`。
- `ALL_TOOLS` 列出每个工具的 `{ name, description }`,`name` 即标识符。
- `text(value)` 向 `result.output` 追加一个文本项;字符串以外的值经 JSON 序列化。`console.log/info/warn/error/debug` 追加带 `console: true` 的文本项。
- `image(urlOrItem)` 追加一个图像项。它接受 base64 `data:` URL、`{ image_url }`,或图像块(`{ type: "image", data, mimeType }`,MCP 工具和 `@earendil-works/pi-ai` 产出的那种)。远程 URL 被拒绝。
- `exit()` 立即以成功结束脚本,保留它的输出和 store 写入。
- 传给沙箱的 `globals` 作为顶层函数被调用,比如宿主辅助函数 `image(ref)`。它们的表现像工具,但不记入 `result.calls`。像 `models.classify` 这样的名字把函数放在一个冻结的 `models` 对象上。带 `spread: true` 时,`execute` 收到全部调用参数的数组而不是第一个,且 `signature` 取代由 schema 生成的声明。
- `store(key, value)` 和 `load(key)` 同步读写 JSON 值。见[Store](#store)。
- 没有别的:没有定时器、`fetch`、`process`、`require`、模块或 `WebAssembly`。`eval` 和 `Function` 可用,但只在同一个 VM 里产生更多代码。

`timeoutMs: Infinity` 关掉截止时间;脚本于是跑到敲定或 `signal` 中止它为止。等待一个没人能敲定的 promise(没有在等的工具调用,且 VM 没有定时器或 I/O)的脚本立即失败,而不是挂着。

`memoryLimitBytes` 给 VM 的堆设上限。超出它的分配在脚本内以 `InternalError: out of memory` 失败。

中止、超时和 `close()` 请求终止 worker,不等它退出。在 Bun 上,像耗时很长的 `String.prototype.indexOf` 这样的内置项可能不轮询 QuickJS 的中断处理器,于是它的 worker 会一直算到内置项返回。停止时在请求终止后对 worker unref,因为 `terminate()` 内部会 ref 它。这不保证计算已停。在 Bun 1.4.0 上,未完成的 `terminate()` 尽管有 `unref()` 仍可能推迟宿主进程退出;取消结果和 `close()` 不等它。

限制并发的主机可以用 `onWorkerStarted(exited)` 跟踪 worker 的实际寿命,它对 `execute()` 或 `start()` 启动的每个 worker 调用一次。它的 promise 在那个 worker 退出时解析,而不是在脚本结果敲定时候:

```ts
const workers = new Set<Promise<void>>();
const sandbox = new CodemodeSandbox({
	onWorkerStarted(exited) {
		workers.add(exited);
		void exited.then(() => workers.delete(exited));
	},
});
```

占住一个并发名额直到 `exited` 解析。`close()` 不等这些 promise。

要强制准入上限,传 `acquireWorker()`。它在 WASM 加载后同步运行,就在每个 worker 创建之前。抛出即在不启动 worker 的情况下拒绝这次执行;否则返回一个释放回调。沙箱在 worker 实际退出或 worker 构造函数失败时调用它一次。预约状态在各沙箱实例之间共享,且不要在脚本结果敲定时就释放它。

## Store

`store`/`load` 让脚本跨执行保留值。沙箱自己不做任何持久化:把当前值作为 `options.store` 传入,成功的结果以 `result.storeWrites`(`{ set, delete }`)报告脚本改了什么。失败的执行不报告写入。

```ts
const result = await sandbox.execute(`store("runs", (load("runs") ?? 0) + 1)`, { store: saved });
if (result.ok) {
	for (const key of result.storeWrites.delete) delete saved[key];
	Object.assign(saved, result.storeWrites.set);
}
```

`load` 返回副本,所以改它不会改变 store。存 `undefined` 删除该键。一个值至多 `MAX_STORE_VALUE_CHARS`(256 Ki)个字符的 JSON,所有值合计至多 `MAX_STORE_TOTAL_CHARS`(1 Mi);更大的写入在脚本内抛出 `RangeError`。

## 源码格式

`parseCodemodeSource()` 接受首行可以是选项行的脚本:

```js
// @options: {"max_output_tokens": 2000, "timeout_ms": 30000}
const source = await tools.read({ path: "package.json" });
text(JSON.parse(source).name);
```

支持的字段是 `max_output_tokens`(输出的 token 预算)和 `timeout_ms`(硬截止时间)。沙箱不据此行动;由调用方决定。选项行被换成一个空行,所以堆栈跟踪里的行号仍与输入对得上。空输入、非法 JSON、未知字段、没有代码的选项行,或出现在第一行以外的任何一行的选项行,都抛出 `CodemodeSourceError`。`CODEMODE_SOURCE_GRAMMAR` 是给支持语法约束工具输入的提供商用的 Lark 语法。两者也可从轻量的 `@earendil-works/pi-codemode/source` 入口获得。

## 被打包时的 Node 和 Bun 主机

默认情况下,`CodemodeSandbox` 从已安装的包加载 `quickjs-wasi/quickjs.wasm`,并启动位于本包模块旁边的 worker 文件。宿主被打包时,两者在磁盘上都不存在,所以把两者都传入:

```ts
import { CodemodeSandbox, loadQuickJSWasm } from "@earendil-works/pi-codemode";

const sandbox = new CodemodeSandbox({
	tools,
	// Compiled once per path and cached.
	wasm: loadQuickJSWasm(pathToQuickJSWasm),
	// A file of your build containing `import "@earendil-works/pi-codemode/worker";`
	workerUrl: new URL("./codemode-worker.js", import.meta.url),
});
```

`workerUrl` 接受 URL 或字符串。对 Bun 编译出的可执行文件,把 worker 作为额外的构建入口包含进来,并把它的相对源码路径作为字符串传入,比如 `"./src/codemode-worker.ts"`;Bun 从它内嵌的模块图解析这种形式。

<a id="usage-on-cloudflare-workers"></a>

## 在 Cloudflare Workers 上使用

`CodemodeSandbox` 需要 Node 或 Bun。它在一个工作线程里运行每个脚本,并从磁盘读 QuickJS 二进制。Cloudflare Workers 两者都没有,也不能在运行时编译 WebAssembly。另外两个沙箱有相同的 API、相同的脚本环境和相同的 `CodemodeResult`。只是 VM 跑的地方不同:

| 沙箱 | VM 跑在哪 | 用在 |
| --- | --- | --- |
| `CodemodeSandbox` | 一个工作线程 | Node 和 Bun |
| `RemoteCodemodeSandbox` | 另一个 isolate,通常是单独 Worker 里的一个 Durable Object | 运行 agent 会话的 Durable Object |
| `InlineCodemodeSandbox` | 调用线程 | 其他有 WebAssembly 的地方,在可以接受阻塞调用方时 |

后两个从没有 Node 导入的 `@earendil-works/pi-codemode/portable` 导入。在 Cloudflare 上,`@earendil-works/pi-codemode/cloudflare` 加上可部署的 Durable Object 和由 Wrangler 编译的 QuickJS 模块。

### 为什么要单独的 Worker

QuickJS 同步运行,所以一个在计算的脚本会占住它的线程,直到它 await 一个工具。在 Cloudflare 上测得(2026 年 10 月):一个计算了十秒的脚本,在以下两种部署位置里,把对 session 对象的其他每个请求都整整推迟了十秒:

- 在 session 的 Durable Object 里
- 在该对象加载的 Dynamic Worker 里

在单独部署的 Worker 的一个 Durable Object 里,延迟约 50 ms。因此 `RemoteCodemodeSandbox` 把工具和调用记录留在 session,只把 VM 送到沙箱 Worker。每次工具调用经 Workers RPC 回到 session。

### 部署沙箱 Worker

完整设置见 [`examples/cloudflare`](https://github.com/earendil-works/pi/tree/main/packages/codemode/examples/cloudflare)。沙箱 Worker 就是一个文件:

```ts
// sandbox/src/index.ts
export { CodemodeSandboxDurableObject as CodemodeSandbox } from "@earendil-works/pi-codemode/cloudflare";

export default {
	fetch: () => new Response("Not found", { status: 404 }),
};
```

```jsonc
// sandbox/wrangler.jsonc
{
	"name": "pi-codemode-sandbox",
	"main": "src/index.ts",
	"compatibility_date": "2026-04-22",
	"workers_dev": false,
	"preview_urls": false,
	"migrations": [{ "tag": "v1", "new_sqlite_classes": ["CodemodeSandbox"] }],
	"limits": { "cpu_ms": 60000 }
}
```

在沙箱 Worker 的项目里安装 `@earendil-works/pi-codemode`,然后运行 `npx wrangler deploy`。Wrangler 把 QuickJS(约 640 KB)打包成一个编译好的 WebAssembly 模块。这个对象没有路由、不保存状态,也从不用它的存储。

### 在 agent 的 Worker 里使用

用 `script_name` 绑定这个类。绑定从 agent 自己的 Worker 导出的类会把上面说的阻塞带回来。

```jsonc
// agent/wrangler.jsonc
"durable_objects": {
	"bindings": [
		{ "name": "CODEMODE_SANDBOX", "class_name": "CodemodeSandbox", "script_name": "pi-codemode-sandbox" }
	]
}
```

然后换掉沙箱。工具、除 worker 特有的 `wasm`、`workerUrl`、`acquireWorker` 和 `onWorkerStarted` 之外的选项,以及结果都不变:

```ts
import type { CodemodeSandboxDurableObject } from "@earendil-works/pi-codemode/cloudflare";
import { RemoteCodemodeSandbox } from "@earendil-works/pi-codemode/portable";

interface Env {
	CODEMODE_SANDBOX: DurableObjectNamespace<CodemodeSandboxDurableObject>;
}

// Before: new CodemodeSandbox({ tools, timeoutMs: 60_000 })
const sandbox = new RemoteCodemodeSandbox({
	tools,
	timeoutMs: 60_000,
	remote: () => env.CODEMODE_SANDBOX.getByName(sessionId),
});
const result = await sandbox.execute(code, { signal, store });
```

在 agent 的 Worker 里从 `/portable` 导入沙箱。导入 `/cloudflare` 还会把 QuickJS 打包到那里。`remote` 每次执行调用一次,挑出运行它的 Durable Object。

- **每个 session 一个对象**(`getByName(sessionId)`),把同一 session 的脚本放在一起。同一 session 的两个脚本在一个线程上轮流跑。
- **每次执行一个对象**(`getByName(crypto.randomUUID())`),每个脚本单独运行。

用 `wrangler dev -c agent/wrangler.jsonc -c sandbox/wrangler.jsonc` 在本地跑两个 Worker。

### Cloudflare 上的限制

- **中断预算(interrupt budget)。**脚本在计算而不调用工具时,没有定时器能跑,`Date.now()` 也不前进。从不让出控制权的脚本只受中断预算限制,不受 `timeoutMs` 限制。QuickJS 运行时轮询一个中断处理器,沙箱数这些轮询。超过预算,执行以 `kind: "timeout"` 失败。
   - 默认的 `DEFAULT_INTERRUPT_BUDGET` 为 100,000 次轮询,在 Apple M 系列笔记本上约是紧循环 2 秒,在 Cloudflare 上约 10 秒。
   - 预算保持在 Worker 的 `cpu_ms` 上限(默认 30 秒)以下。碰到那个上限会重置对象,而不是让一个脚本失败。
- **内存。**每个 VM 默认最多用 32 MiB。一个 isolate 里的所有 VM 共享它的 128 MB。
- **改这些限制。**Durable Object 按自己的上限封顶每个请求,不管客户端要什么。要改它们,在沙箱 Worker 里派生子类:

```ts
import { CodemodeSandboxDurableObject } from "@earendil-works/pi-codemode/cloudflare";

export class CodemodeSandbox extends CodemodeSandboxDurableObject {
	protected maxInterruptBudget = 200_000;
	protected maxMemoryLimitBytes = 64 * 1024 * 1024;
}
```

- **中止和超时。**`timeoutMs` 和 `signal` 在调用方立即结束执行,带 `kind: "timeout"` 或 `kind: "aborted"`。远程 VM 在它下一次工具调用时停下。此刻正在计算的远程 VM 继续跑,直到它调用一个工具或用完它的预算。
- **计费。**每次执行是一个 Durable Object 请求。沙箱对象按一次执行运行期间的挂钟时长计费,包括等待工具的时间。

### 在调用线程上

在可以接受阻塞调用方时(比如一个只服务一个请求的无状态 Worker),改为在调用方的线程上运行 VM。不需要多部署任何东西:

```ts
import { createInlineCodemodeSandbox } from "@earendil-works/pi-codemode/cloudflare";

const sandbox = createInlineCodemodeSandbox({ tools, timeoutMs: 60_000, interruptBudget: 50_000 });
const result = await sandbox.execute(code);
```

`createInlineCodemodeSandbox()` 把 Wrangler 编译的 QuickJS 模块传给 `InlineCodemodeSandbox`。用别的打包器时,从 `/portable` 导入 `InlineCodemodeSandbox`,并把你自己的编译模块作为 `wasm` 传入。

- **阻塞。**在计算的脚本阻塞调用方,直到它 await 一个工具或用完它的 `interruptBudget`。
- **栈。**QuickJS 的栈守卫被下调到 `INLINE_MAX_STACK_SIZE`,好让它在调用方更小的栈耗尽之前触发。

## 给模型的声明

工具和全局量可以带 `description`、`inputSchema` 和 `outputSchema`(JSON Schema)。`renderDeclarations()` 把它们变成面向模型的工具描述里的 TypeScript 声明:

```ts
renderDeclarations({ tools: sandbox.tools, globals: sandbox.globals });
// declare const tools: {
//   /** Read a file */
//   read(args: {
//     path: string;
//   }): Promise<string>;
// };
```

属性描述变成 `//` 注释。类型表达不了的约束以标签跟在后面,比如 `// @integer @minimum 1 @default 20`;某个类型超过尺寸限制时它们最先被丢掉。Schema 只塑造声明;值不按它们校验。本地引用(`#/$defs/...`、`#/definitions/...`)被展开;递归和远程引用渲染为 `unknown`。

## 发现

工具很多时,在提示词里列出命名空间,让脚本自己查其余的。`@earendil-works/pi-codemode/discovery` 在工具和命名空间的目录之上回答发现类全局量;把它们注册为 spread 全局量:

```ts
import { DISCOVERY_GLOBALS, discover } from "@earendil-works/pi-codemode/discovery";

const catalog = {
  namespaces: [{ name: "mcp__github", instructions: "Repositories are owner/name." }],
  tools: [{ ...tool, namespace: "mcp__github" }],
};
const globals = DISCOVERY_GLOBALS.map((name) => ({
  name,
  spread: true,
  execute: (args) => discover(catalog, name, args as unknown[]),
}));
```

`api(...args)` 在一次调用里接受命名空间、按名的工具和搜索(`{ query, namespace?, limit? }`),用紧凑的 TypeScript 作答。名字可以任何拼写:`github`、`GitHub` 和 `mcp__github` 指同一个命名空间;`get_me`、`github.get_me` 和 `mcp__github__get_me` 指同一个工具;`notes.list` 和 `list` 在命名空间 `notes` 里找到 `notes__list`,即 `tools.notes.list()` 调用的那个工具(`_` 不是分隔符)。一种拼写匹配多个工具时全部列出。签名超过约 6,000 字符的命名空间以其工具名的索引展示。搜索结果中前两条之外的各占一行,前两条给出最长达 600 字符的完整描述;在小到足以整体展示的命名空间内搜索时把它们整个给出,因为第一句话可能漏掉一次调用必须弄对的东西。带 `title` 的嵌套对象 schema 在每个回答里声明一次,作为命名类型。`searchTools()`、`describeTool()` 和 `describeNamespace()` 照旧作答。`searchCatalog(catalog, query, limit)` 是它们背后的 BM25 搜索,供有自己工具搜索的主机使用。

要把它们告诉模型,用 `CODEMODE_DESCRIPTION` 作为 code mode 工具的描述(追加宿主附加内容,比如一个文档路径),并把 `codemodeSection(catalog, budget, inline?)` 放进名为 `codemode` 的系统提示词段落,描述会指向它:没有命名空间的工具的名字、每个命名空间一行带它的描述,以及到 `budget`(估计 token 数)允许为止的工具声明,`inline` 里的工具名则总是给出。传入模型应当知道的工具和命名空间,比如不含 deferred 工具。

## 与 pi-agent-core 一起使用

要给一个 `Agent` 一个 codemode 工具,把它的其他工具暴露给沙箱,并把 `execute()` 包装成一个 `AgentTool`:

```ts
import type { AgentTool } from "@earendil-works/pi-agent-core";
import {
	type CodemodeJsonSchema,
	CodemodeSandbox,
	type CodemodeTool,
	renderDeclarations,
} from "@earendil-works/pi-codemode";
import { obj, str } from "@earendil-works/pi-schema";

const sandboxTools: CodemodeTool[] = agentTools.map((tool) => ({
	name: tool.name,
	description: tool.description,
	inputSchema: tool.parameters as CodemodeJsonSchema,
	outputSchema: (tool.outputSchema as CodemodeJsonSchema | undefined) ?? { type: "string" },
	execute: async (args, { signal }) => {
		const result = await tool.execute("nested", args as never, signal);
		if (tool.outputSchema && result.structuredContent !== undefined) return result.structuredContent;
		return result.content.map((block) => (block.type === "text" ? block.text : "")).join("\n");
	},
}));

const codemodeTool: AgentTool = {
	name: "codemode",
	label: "Codemode",
	description: `Run JavaScript that calls tools as \`await tools.<name>(args)\`. Output with text() or return.\n\n${renderDeclarations({ tools: sandboxTools })}`,
	parameters: obj({ code: str() }),
	execute: async (_toolCallId, { code }, signal) => {
		const sandbox = new CodemodeSandbox({ tools: sandboxTools });
		try {
			const result = await sandbox.execute(code, { signal });
			const content = [...result.output];
			if (result.ok && result.value !== undefined) content.push({ type: "text", text: JSON.stringify(result.value) });
			if (!result.ok) content.push({ type: "text", text: result.error.stack ?? result.error.message });
			return { content, details: undefined, isError: !result.ok };
		} finally {
			await sandbox.close();
		}
	},
};
```

`result.output` 的项已经是 `@earendil-works/pi-ai` 的 `TextContent` 和 `ImageContent` 的形状。直接调用 `tool.execute()` 会跳过 agent 的 `beforeToolCall` 和 `afterToolCall` 钩子。要对嵌套调用也应用它们,像 [mcp-codemode 示例](https://github.com/earendil-works/pi/tree/main/packages/agent/examples/mcp-codemode)那样,让每次调用经 `@earendil-works/pi-agent-core` 的 `runToolCall()` 运行。那个示例还在脚本内拒绝失败的嵌套调用,并把 codemode 和 MCP 工具结合起来。

## 确定性运行

`sandbox.start(code, options)` 运行一个脚本,使宿主在重启后能再跑它一次并得到相同的行为,比如从它各调用结果的持久日志恢复。`execute()` 不受影响。

VM 只在宿主递给它东西时才运行,没有定时器和 I/O,所以除了从环境读到的内容之外它是确定性的。`start()` 把这点定下来:

- **时间:**`Date.now()` 读 `startedAt`,然后是正在处理的结果的 `now`,从不倒退。`performance.now()` 从 `startedAt` 起计。
- **随机性:**`Math.random()` 和 VM 的其他随机性来自 `seed`。
- **时区:**UTC,不管宿主的是什么。
- **垃圾回收:**`WeakRef` 和 `FinalizationRegistry` 不存在。
- **结果顺序:**宿主用一个结果编号(1、2、…)应答每个调用,VM 严格按该顺序应用结果,不管传输以什么顺序递送它们。

这次运行声明它自己的工具和全局量,宿主亲自应答每个调用:

```ts
const run = sandbox.start(code, {
	startedAt: Date.now(),
	seed: 7,
	tools: [{ name: "read", description: "Read a file" }],
	onStarted: (fingerprint) => {}, // what the VM is: engine versions, prelude hash, limits
	onCall: (call) => {
		// call.id is the VM's own number for the call, in the order the script made them.
		void readFile(call.args).then((text) => run.deliver(nextResult++, Date.now(), call.id, { ok: true, value: text }));
	},
	onIdle: (seq, issued) => {}, // after result `seq` (0: the first run), `issued` calls in total
});
const result = await run.result;
```

一次运行没有截止时间,除非给了 `timeoutMs`。结果编号必须 1、2、… 连续无空洞。同一个脚本、`startedAt`、`seed`、工具(带它们的 `jsName`)、全局量和 store,以同样的结果按同样的顺序应答,在任何有相同 fingerprint 的 VM 上做出相同的调用、带相同的参数并产生相同的输出。要以脚本抓不到的错误结束一次运行,中止它的 `signal`。

## 结果

`execute()` 从不因脚本失败而拒绝。`result.error.kind` 是以下之一:

| kind      | 含义                                                                     |
| --------- | --------------------------------------------------------------------------- |
| `script`  | 脚本抛出或解析失败;`stack` 指向 `codemode.js:<line>` |
| `timeout` | 截止时间到期或中断预算用完;已请求关闭 VM |
| `aborted` | `options.signal` 触发或调用了 `close()`;已请求关闭 VM |
| `sandbox` | VM 或它的传输失败,比如一个 wasm trap、缺失的 worker 文件或失败的远程 |

`result.output` 按脚本产出的顺序保存文本项和图像项,失败的执行也一样。宿主在脚本结束前保留全部输出,所以输出限于 `MAX_OUTPUT_CHARS`(16 Mi)个字符的文本和 base64 图像数据,以及 `MAX_OUTPUT_ITEMS`(100000)个项。超过任一限制,脚本以 `RangeError` 失败,即使它捕获了这个错误。`result.calls` 列出每次工具调用,带 `status: "ok" | "error" | "cancelled"`。脚本返回时仍在运行(未被 await)的调用经工具的 `signal` 中止,并报告为 `cancelled`。

## 工作原理

本节描述 `CodemodeSandbox`。其他沙箱共享同样的宿主侧、prelude 和 VM,只换掉工作线程。见[在 Cloudflare Workers 上使用](#usage-on-cloudflare-workers)。

每次 `execute()` 启动一个工作线程(含创建 VM 约 20 ms),它从编译好的 wasm 模块实例化一个新的 QuickJS VM。VM 是一个独立的 wasm 实例,有自己的线性内存。它的导入只有一个 WASI shim(时钟、随机数,以及 worker 丢弃的 stdout/stderr 写入)和一个宿主调用入口点,所以脚本除经 worker 注册的函数外接触不到宿主。

worker 在 VM 里求值一个 prelude,它把唯一的宿主桥放进一个闭包,并在其上构建 `tools`、`console` 和全局量。脚本被编译为 async 函数的体。

工具调用作为消息中继到宿主线程;宿主运行工具并把 JSON 结果发回。宿主拥有截止时间和中止信号。任一触发时,它设一个 VM 轮询的共享中断标志,然后调用 `worker.terminate()`。在 Bun 上需要这个标志,因为 `terminate()` 停不下在 wasm 里空转的线程(`while (true) {}` 或 `while (true) await null`)。

worker 让脚本运行离开宿主线程:QuickJS 同步运行,所以宿主线程上一个空转的脚本会阻塞它的事件循环。

## 运行时说明

- Node 和 Bun 支持内存限制、中断,以及深递归可捕获的 `RangeError`(QuickJS 的栈守卫开着;没有它 wasm 栈溢出并 trap)。Bun 在不可中断的内置项运行期间可能推迟 worker 退出;结果不等退出。
- 堆栈跟踪用 QuickJS 帧(`at f (codemode.js:2:31)`),像 V8 一样以 `Name: message` 开头。包装器前缀与脚本共享第 1 行,所以行号是精确的;第 1 行上的列号有偏移。
- QuickJS 是一个解释器。胶水和过滤工具结果的代码足够快;重计算比 V8 里慢。
