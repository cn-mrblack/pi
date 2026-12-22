# @earendil-works/pi-mcp

[English](README.en.md) | [简体中文](README.md)

一个小型、独立的 Model Context Protocol(MCP)客户端。它不依赖官方 MCP SDK 或其他 pi 包。

本包提供与传输无关的客户端核心、stdio 和 Streamable HTTP 传输、一个经管道连到别处启动的程序(比如另一台机器上的程序)的 stdio 传输,以及一个内存中的测试传输。

## 用法

```typescript
import { McpClient, StdioTransport } from "@earendil-works/pi-mcp";

const transport = new StdioTransport({
	command: "npx",
	args: ["-y", "@modelcontextprotocol/server-filesystem", "/workspace"],
});
const client = new McpClient({
	name: "my-client",
	version: "1.0.0",
	roots: [{ uri: "file:///workspace", name: "workspace" }],
});

await client.connect(transport);
const tools = await client.listTools();
const result = await client.callTool("search", { query: "MCP" });
await client.close();
```

远程服务器用 `new StreamableHttpTransport({ url, headers })`。Fetch 可以注入,用于代理或自定义网络。

MCP 传输拥有分帧和 I/O。它把单条 JSON-RPC 消息交给 `McpClient`;客户端拥有请求关联、初始化、超时、取消、服务器请求和协议层辅助函数。

<a id="protocol-versions"></a>

### 协议版本

MCP `2026-07-28` 是无状态修订:没有 `initialize` 握手,也没有会话,每个请求都在 `_meta` 里携带协议版本和客户端的信息与能力。更早的修订以 `initialize` 开始。

`McpClient` 先发 `initialize`,所以每种更早修订的服务器看到的都是它们一直看到的东西。两种修订都说的服务器会应答它并留在更早的那个上。只有当服务器拒绝 `initialize`(以 JSON-RPC 错误,或经 HTTP 以状态 400)时,客户端才发 `server/discover`,并在服务器列出 `2026-07-28` 时说那个修订。`server/discover` 也失败时,`connect()` 以 `McpInitializeRejectedError` 失败(`rejection`、`discoverError`)。一些只说 `2026-07-28` 的 stdio 服务器在拒绝 `initialize` 后退出,或在那个进程上拒绝 `server/discover`;用 `protocol: "2026-07-28"` 连接的新进程和它们能用,pi 的编码代理就是这样。`protocol: "2026-07-28"` 跳过 `initialize`,只说无状态修订,对两种修订都说的服务器也一样。

在无状态修订上,客户端:

- 用输入请求的方法的处理器(`roots` 里的 `roots/list`,或用 `setRequestHandler` 注册的)应答要求输入的结果(`resultType: "input_required"`),并带着答案再发一次该请求。没有处理器可应的输入让请求失败。
- 经 HTTP(带 `sendsHeaders` 的传输)发送工具的 `x-mcp-header` 注解要求的 `Mcp-Method`、`Mcp-Name` 和 `Mcp-Param-*` 头,略去注解无效的工具(经 `onError` 报告),并在服务器报告头部不匹配时再列一次工具。
- 设置了该选项时,每个请求都按 `logLevel` 索要日志消息。
- 用 `server/discover` ping,因为该修订没有 `ping`。

#### 扩展

MCP 扩展(比如用于文件上传的 `io.modelcontextprotocol/files`)声明在 `capabilities.extensions` 里,随每个请求发出;`serverCapabilities.extensions` 放着服务器支持的内容。扩展自己的结果类型的结果会让请求失败,除非请求指名 `onExtensionResult`。它的处理器收到整个结果,做扩展要求的事,并返回用来继续的 `requestState`;客户端带着那个 `requestState` 再发一次同样的请求(参数和头部相同,id 新)。处理器抛出,或后续尝试失败时,什么都不再发送。

```typescript
const client = new McpClient({
	name: "my-app",
	version: "1.0.0",
	capabilities: { extensions: { "io.modelcontextprotocol/files": { upload: {} } } },
});
await client.connect(transport);
const result = await client.callTool("save_to_folder", args, {
	onExtensionResult: async ({ resultType, uploads, requestState }, { signal }) => {
		if (resultType !== "upload_required" || typeof requestState !== "string") throw new Error("Unexpected result");
		await uploadFiles(uploads, signal); // the host checks the targets and sends the bytes
		return { requestState };
	},
});
```

`listen(filter)` 打开一个 `subscriptions/listen` 流,这类服务器靠它把 `notifications/tools/list_changed` 等通知送给 `onNotification` 监听器。它在服务器确认该流后解析,附上它同意的通知类型;`closed` 在流结束时敲定,`close()` 结束它。

### 在别处启动的 stdio 服务器

`PipeTransport` 在由别的程序启动的程序(比如在另一台机器上)之上说 MCP 的 stdio 分帧。`open` 启动该程序,把它的 stdout 和 stderr 连到给定的处理器,并返回一个 `McpPipe`(`write`、`closeStdin`、杀掉用的 `close`,以及一个 `exited` promise)。`@earendil-works/pi-env` 的 `openProcess()` 不用适配器就返回一个:

```typescript
import { openProcess } from "@earendil-works/pi-env";
import { PipeTransport } from "@earendil-works/pi-mcp";

const transport = new PipeTransport({
	open: (handlers) => openProcess(connection, { cwd, argv, ...handlers }),
});
await client.connect(transport);
```

关闭传输会关掉程序的 stdin,并在它经过 `closeTimeoutMs`(默认 2000)还没退出时杀掉它。程序结束时传输也关闭。

### 给 LLM 的工具

`toLlmContent(result)` 把 `CallToolResult` 转成给模型的文本和图像内容,形状同 `@earendil-works/pi-ai` 的 `TextContent` 和 `ImageContent`。文本和图像原样通过,内嵌的文本和图像资源被解开,音频、资源链接和二进制资源变成简短的文本占位符。没有内容块但有 `structuredContent` 的结果变成它的 JSON。

把一个 MCP 工具包装成 `pi-agent-core` 的 `AgentTool`:

```typescript
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { toLlmContent } from "@earendil-works/pi-mcp";

const tools: AgentTool[] = (await client.listTools()).map((tool) => ({
	// Providers allow at most 64 characters of [A-Za-z0-9_-].
	name: `mcp_${tool.name}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64),
	label: tool.title ?? tool.name,
	description: tool.description ?? tool.name,
	// Providers require an object schema, and some reject one without `properties`.
	parameters: { ...tool.inputSchema, type: "object", properties: tool.inputSchema.properties ?? {} },
	execute: async (_toolCallId, params, signal) => {
		const result = await client.callTool(tool.name, params as Record<string, unknown>, { signal });
		// MCP reports tool failures in the result instead of as a protocol error.
		return { content: toLlmContent(result), details: undefined, isError: result.isError === true };
	},
}));
```

给像 pi 的编码代理那样命名工具的应用:`createMcpToolName(server, tool, isTaken)` 构造 `mcp__<server>__<tool>`,限制在提供商接受的字符和 64 字符长度内,长名字以及 `isTaken` 报告已被别的工具占用的名字带哈希后缀。`mcpNamespace(server)` 是一个服务器工具名的前缀。`normalizeMcpInputSchema()` 把输入 schema 变成带 `properties` 的对象 schema,`limitMcpContent(content, saveOutput)` 通过裁掉中间部分把面向模型的文本保持在 `MCP_OUTPUT_MAX_BYTES`(20KB)以内;给了 `saveOutput` 时,它存下完整文本并返回模型可以从中读取的路径。`toMcpModelContent(server, result, { saveOutput, readResourceTool })` 像 pi 那样把结果的块转成给模型的内容:文本 blob 作为文本,二进制资源经 `saveOutput` 保存,资源链接指名 `readResourceTool`。`createMcpResultSchema(tool.outputSchema)` 是给拿到工具完整 `CallToolResult` 的程序(比如 code mode 脚本)用的输出 schema,把工具自己的输出 schema 作为 `structuredContent`。

[mcp-codemode 示例](https://github.com/earendil-works/pi/tree/main/packages/agent/examples/mcp-codemode)还转发进度、透传 `structuredContent`,并让 `@earendil-works/pi-codemode` 脚本调用这些工具。

### OAuth

`@earendil-works/pi-mcp/oauth` 在不依赖官方 SDK 的情况下提供 MCP OAuth 客户端子集:

```typescript
import { McpClient, StreamableHttpTransport } from "@earendil-works/pi-mcp";
import {
	adaptOAuthProvider,
	authorizeMcp,
	McpOAuthAuthorizationRequiredError,
	McpOAuthProvider,
	OAuthCallbackServer,
} from "@earendil-works/pi-mcp/oauth";

const serverUrl = "https://mcp.example.com/mcp";
const callback = await OAuthCallbackServer.listen();
let authorizationUrl: URL | undefined;
const oauth = new McpOAuthProvider({
	serverUrl,
	redirectUrl: callback.redirectUrl,
	clientMetadata: { client_name: "My MCP client" },
	onRedirect: (url) => {
		authorizationUrl = url;
	},
});

const connect = () => {
	const client = new McpClient({ name: "my-client", version: "1.0.0" });
	return {
		client,
		connected: client.connect(
			new StreamableHttpTransport({ url: serverUrl, authProvider: adaptOAuthProvider(oauth) }),
		),
	};
};

const first = connect();
try {
	await first.connected;
} catch (error) {
	if (!(error instanceof McpOAuthAuthorizationRequiredError)) throw error;
	const state = await oauth.state();
	const result = callback.waitForCallback(state);
	// Open authorizationUrl in the user's browser here.
	const { code } = await result;
	await authorizeMcp(oauth, { serverUrl, authorizationCode: code });
}

const { client, connected } = connect();
await connected;
```

把 `McpOAuthStateStore` 注入 `McpOAuthProvider` 以获得持久凭据。本包不打开浏览器,也不选择凭据存在哪里。

#### 分成两段的登录

`startMcpSignIn()` 和 `completeMcpSignIn()` 运行 pi 使用的登录,拆成两半,好让第二半在另一个请求里用同一个 state store(`McpOAuthServerStore`:带刷新锁的 state store)运行。调用方选重定向 URI:回环的,或它自己的 https 回调路由。`startMcpSignIn()` 先在 store 的刷新锁下尝试刷新已存的 token,所以绝不要在持有该锁时调用它;它的 `redirect` 结果是纯数据,应用可以一直保存到响应到达。给 `completeMcpSignIn()` 传同样的选项,包括你选的重定向 URI(不是 `started.redirectUrl`,它可能是 MCP 服务器特有的变体)。

```typescript
import { completeMcpSignIn, responseFromRedirectUrl, startMcpSignIn } from "@earendil-works/pi-mcp/oauth";

const signIn = { serverUrl, store, settings: {}, redirectUrl: "https://app.example/mcp/callback", clientName: "My app" };
const started = await startMcpSignIn(signIn);
if (started.kind === "redirect") {
	// Send the browser to started.authorizationUrl; keep `started` until the response arrives.
	// Later, a callback route builds { code, state, iss } from its query; a pasted URL goes through:
	const response = responseFromRedirectUrl(pastedUrl, started);
	await completeMcpSignIn({ ...signIn, authorization: started, response });
}
```

对同一台机器上的浏览器,`listenForLoopbackSignIn()` 启动一个回环回调服务器并返回它的重定向 URI,`waitForLoopbackSignIn()` 在它上面等待响应或等待粘贴的重定向 URL。`clientMetadataDocuments` 让支持 Client ID Metadata Documents 的授权服务器用应用发布的一个文档来识别它,而不是注册客户端。`createMcpAuthProvider()` 是给连接用的配套 `AuthProvider`:它刷新已存的 token,并在用户必须登录时抛出 `McpOAuthAuthorizationRequiredError`。

OAuth 实现改编自 MIT 许可的 Model Context Protocol TypeScript SDK v1.29.0。它的许可证收在 `THIRD_PARTY_NOTICES/` 下。

### 配置

`validateMcpServerConfig(name, entry, options)` 校验 MCP 客户端共用的 `mcpServers` 形状中的一项:stdio 服务器(`command`、`args`、`env`、`cwd`)、Streamable HTTP 服务器(`url`、`headers`、`oauth`),以及 `enabled`、`description`、`timeout` 和 `protocol`。它返回 `{ kind: "stdio" | "http", config }` 或 `{ kind: "invalid", error }`。它不认识的字段留在 `config` 里,类型为 `unknown`,供应用之后检查,要紧时依 `kind` 而定。解析 `${VAR}` 引用和相对路径留给应用。`oauth.clientRegistration: "cimd"` 只在带 `options.checkMetadataDocumentCallback` 时被接受,它检查应用的 Client ID Metadata Documents 是否列出了该回调。

```typescript
import { validateMcpServerConfig } from "@earendil-works/pi-mcp";

for (const [name, entry] of Object.entries(file.mcpServers)) {
	const result = validateMcpServerConfig(name, entry);
	if (result.kind === "invalid") errors.push(result.error);
	else if (result.config.shared !== undefined && typeof result.config.shared !== "boolean") {
		errors.push(`server "${name}": shared must be a boolean`);
	} else servers.set(name, result);
}
```

`isMcpServerOverride(entry)` 对没有 `command`、`url` 或 `type` 的项为真,应用把它们当作覆盖另一个文件里定义的服务器的几个字段。

`@earendil-works/pi-mcp/config-schema` 用 [`@earendil-works/pi-schema`](../schema/README.md) 构建出同样的形状,作为 JSON Schema;上面的配置类型由它派生。`McpStdioServerSchema` 和 `McpHttpServerSchema` 是封闭的条目 schema,比如用于配置文件的编辑器 schema。添加自己字段的应用用同一份 pi-schema 副本、从属性映射(`mcpStdioServerProperties`、`mcpHttpServerProperties`、`mcpServerBaseProperties`、`mcpOAuthProperties`)构建它的条目。它不表达跨字段规则(传输选择、端口一致、`cimd`):对已加载的文件,检查仍是 `validateMcpServerConfig`。

```typescript
import { mcpServerBaseProperties, mcpStdioServerProperties } from "@earendil-works/pi-mcp/config-schema";
import { bool, obj, opt } from "@earendil-works/pi-schema";

const StdioEntrySchema = obj({ ...mcpStdioServerProperties, ...mcpServerBaseProperties, shared: opt(bool()) });
```

## 支持的协议功能

- MCP 协议版本 `2025-11-25`,接受协商到 `2025-06-18`、`2025-03-26` 或 `2024-11-05` 的服务器
- 供拒绝 `initialize` 的服务器用的无状态修订 `2026-07-28`(见[协议版本](#protocol-versions)),带 `server/discover`、多轮往返请求和 `Mcp-*` HTTP 头
- 初始化和 `notifications/initialized`
- ping
- 分页的 `tools/list`
- `tools/call`,包括结构化内容
- 进度通知和超时续期
- 请求取消
- Streamable HTTP 会话、带重连的服务器到客户端 GET 流,以及用 `Last-Event-ID` 恢复掉线的响应流
- 按规范的 stdio 关闭(关 stdin,然后 SIGTERM,再 SIGKILL),作用于服务器的整个进程组
- 经调用方提供的管道的 stdio(`PipeTransport`)
- 服务器的 `ping` 和 `roots/list` 请求
- 经通用通知 API 的日志和工具列表变更通知
- OAuth 受保护资源和授权服务器发现
- PKCE 授权码流程、动态客户端注册、token 刷新(并发的 401 共享一次刷新),以及针对 `insufficient_scope` 的升级授权

批量 JSON-RPC 消息、旧式 HTTP+SSE、servers、sampling(采样)和 tasks(任务)在初始核心之外。

## 测试

`@earendil-works/pi-mcp/testing` 导出 `createInMemoryTransportPair()`,供客户端和适配器测试用。
