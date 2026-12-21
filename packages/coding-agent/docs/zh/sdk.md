# SDK

`@earendil-works/pi-coding-agent` 把 Pi 嵌入 Node.js 或 Bun 进程。它提供对命令行应用所用代理、会话、工具、模型和资源的直接 TypeScript 访问。

需要进程内 TypeScript 集成时用 SDK。语言无关或隔离的子进程见 [CLI 集成](cli-integration.md)。

```typescript
import { createAgentSession } from "@earendil-works/pi-coding-agent";

const { session } = await createAgentSession();

try {
  await session.prompt("What files are in the current directory?");
  console.log(session.getLastAssistantText());
} finally {
  session.dispose();
}
```

它使用工作目录、发现到的资源、已存的设置和配置的凭据。`prompt()` 在运行结束时结束。

[完整的最小示例](../../examples/sdk/01-minimal.ts)还会流式输出文本事件。所有 [SDK 示例](../../examples/sdk/)都随仓库一起做类型检查。

<a id="session-management"></a>

## 会话生命周期

`createAgentSession()` 创建一个 `AgentSession`。会话拥有一段对话、它的模型和工具、排队消息、压缩状态,以及扩展运行时。

通过 `session.messages`、`session.model`、`session.thinkingLevel`、`session.systemPrompt` 和 `session.getActiveToolNames()` 读取当前状态。

`session.systemPrompt` 只读,返回当前生效的系统提示词,包括尚未发给模型的变化。工具变化在下一个请求前声明给模型。

<a id="sessionmanager-api"></a>

### 会话存储

会话默认持久化。`SessionManager` 拥有持久化或内存中的条目树,并跟踪其活动叶子。分叉改变该叶子而不删除被放弃的分支。Pi 重建模型上下文时,管理器选择活动分支并应用压缩。

`SessionManager` 是最终模型上下文的权威来源。恢复外部历史时,用包含这些条目的管理器构造会话。给 `session.agent.state.messages` 赋值不会替换持久化的上下文。

宿主不需要会话文件时用内存管理器:

```typescript
import { createAgentSession, SessionManager } from "@earendil-works/pi-coding-agent";

const { session } = await createAgentSession({
  sessionManager: SessionManager.inMemory(),
});
```

创建、打开、继续、列出和分叉会话见纳入检查的[会话示例](../../examples/sdk/11-sessions.ts)。[会话格式](session-format.md)定义持久化的 JSONL 契约,[消息类型](message-types.md)定义对话记录的值。确切的方法和签名,用导出的 TypeScript 声明或 [`session-manager.ts`](../../src/core/session-manager.ts)。

`cwd` 选择用于项目资源发现、上下文文件、会话分组和内置工具路径的工作区。目标与 `process.cwd()` 不同时显式传入。

`session.dispose()` 中止活动工作、让扩展上下文失效、断开与代理的连接并移除事件监听器。会话不再需要时调用它。

`AgentSessionRuntime` 增加 `newSession()`、`switchSession()`、`fork()` 和 `importFromJsonl()`。每个操作替换活动的 `AgentSession`,并为目标工作目录重建服务。被替换的模型运行时会销毁,因此工厂必须每次返回新的一个或始终返回同一个,绝不返回更早的那个。

运行时被替换后,订阅属于旧的 `AgentSession`,必须重新绑定。见[会话运行时示例](../../examples/sdk/13-session-runtime.ts)。

## 提示词

`prompt()` 在普通用户消息进入代理之前处理扩展命令并展开基于文件的提示模板。对于被接受的代理运行,它在运行结束后结束,包括自动重试。

会话已在流式输出时发送的提示词必须指明它应引导当前运行还是跟随其后。不带这个选择的 `prompt()` 调用会拒绝而不是猜测。这也适用于会话空闲时发送的提示词:如果另一个提示词在本条运行其 `input` 处理器或认证检查期间启动了运行,例如同一 tick 内的两次 `prompt()` 调用,它会被排入那次运行,或以同样方式被拒绝。

引导消息在当前助手轮次及其工具调用之后进入。跟进消息在当前运行完成待处理工作之后进入。`steer()` 和 `followUp()` 直接暴露这些行为:输入被排队时返回 `"queued"`(包括扩展转换它之后),被扩展消费时返回 `"handled"`。

`abort()` 停止活动操作并等待会话空闲。`waitForIdle()` 只等待,不中止。

## 订阅事件

宿主需要流式输出时在发送提示词前订阅:

```typescript
const unsubscribe = session.subscribe((event) => {
  if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
    process.stdout.write(event.assistantMessageEvent.delta);
  }
});

try {
  await session.prompt("Explain this repository");
} finally {
  unsubscribe();
}
```

会话事件报告消息更新、工具执行、队列、压缩、重试和运行生命周期变化。

`message_end` 包含权威的已完成消息。`agent_end` 标记一次底层代理运行的结束,但自动恢复或排队的工作仍可能跟随。

宿主需要知道 Pi 不会自动继续时用 `agent_settled`。

## 配置会话

没有覆盖项时,工厂创建 `ModelRuntime`、基于文件的 `SettingsManager`、持久化 `SessionManager`、`DefaultResourceLoader`,以及配置的默认工具。

每个边界都可以显式提供:

- `modelRuntime`、`model`、`thinkingLevel` 和 `scopedModels` 控制模型访问和选择。
- `settingsManager` 提供合并后的设置或内存配置。
- `sessionManager` 提供持久化或内存中的对话历史。
- `resourceLoader` 提供扩展、技能、提示模板、主题和上下文文件。
- `tools`、`noTools`、`excludeTools` 和 `customTools` 控制活动工具集。

想要标准发现加选定的覆盖项时用 `DefaultResourceLoader`。宿主完全拥有资源的存储和发现时,提供自定义的 `ResourceLoader`。

<a id="inlineextension"></a>

内联扩展工厂可以通过 `DefaultResourceLoader` 提供。只有当某个内联扩展需要在诊断和启动输出中有稳定名称时,才给它一个 `InlineExtension` 名。带 `replaceable: true` 的具名内联扩展,如果在加载期间另一个扩展注册了同名的工具、命令或标志,就会被略过,而不是两个都加载并冲突。CLI 内置的 codemode、tool search 和 MCP 扩展是可替换的。带 `builtin: true` 的条目不是内联扩展:它提供 `builtin:<name>` 扩展的代码,像配置的扩展文件一样加载。它默认加载,列在 `pi config` 中,可通过 `extensions` 设置里的 `-builtin:<name>` 或 `noExtensions` 禁用;`additionalExtensionPaths: ["builtin:<name>"]` 显式加载它。它在项目信任解析之后加载,因此不能处理 `project_trust`。CLI 的内置扩展使用它。

<a id="codemode-mcp"></a>

CLI 把 `codemode`、`tool_search` 和 MCP 作为内置扩展加载。SDK 会话不会;把它们加入 `DefaultResourceLoader` 的 `extensionFactories`:`createCodemodeExtension()`、`createToolSearchExtension()` 和 `createMcpExtension()`。`codemode` 和 `tool_search` 注册时是非活动的:通过 `defaultTools` 设置启用(`["+codemode", "+tool_search"]` 保留其他默认工具),或让 MCP 扩展激活它们:暴露方式为 `codemode` 的服务器激活 `codemode`,暴露方式为 `deferred` 的激活 `tool_search`。MCP 扩展在 `session_start` 连接它的服务器,因此调用 `session.bindExtensions()`。见 [Codemode 与 MCP](../../examples/sdk/14-codemode-mcp.ts)。

各专项示例:[模型](../../examples/sdk/02-custom-model.ts)、[工具](../../examples/sdk/05-tools.ts)、[扩展](../../examples/sdk/06-extensions.ts)和[完全控制](../../examples/sdk/12-full-control.ts)。

## 示例

| 示例 | 用途 |
|---|---|
| [最小](../../examples/sdk/01-minimal.ts) | 创建、提示、观察并销毁会话 |
| [自定义模型](../../examples/sdk/02-custom-model.ts) | 选择模型和思考等级 |
| [系统提示词](../../examples/sdk/03-custom-prompt.ts) | 替换或追加系统提示词 |
| [技能](../../examples/sdk/04-skills.ts) | 发现、过滤并添加技能 |
| [工具](../../examples/sdk/05-tools.ts) | 选择内置工具及其工作目录 |
| [扩展](../../examples/sdk/06-extensions.ts) | 加载基于文件和内联的扩展 |
| [上下文文件](../../examples/sdk/07-context-files.ts) | 添加或替换项目指令 |
| [提示模板](../../examples/sdk/08-prompt-templates.ts) | 添加文件式提示模板 |
| [凭据](../../examples/sdk/09-api-keys-and-oauth.ts) | 配置凭据和模型存储 |
| [设置](../../examples/sdk/10-settings.ts) | 提供基于文件或内存的设置 |
| [会话](../../examples/sdk/11-sessions.ts) | 控制会话持久化和恢复 |
| [完全控制](../../examples/sdk/12-full-control.ts) | 替换默认发现和状态服务 |
| [会话运行时](../../examples/sdk/13-session-runtime.ts) | 安全地替换活动会话 |
| [Codemode 与 MCP](../../examples/sdk/14-codemode-mcp.ts) | 添加 `codemode`、`tool_search` 和 MCP 扩展 |

<a id="exports"></a>

## 相关资源

- [选择模型](models.md)讲模型选择和兼容端点;[提供商](providers.md)讲凭据和提供商专属设置。
- [配置](configuration.md)解释常规发现和设置;[设置参考](settings.md)列出每个设置。
- [会话与上下文](sessions.md)解释会话行为;[会话格式](session-format.md)定义持久化条目;[消息类型](message-types.md)定义共享的对话记录值。
- [扩展](extensions.md)、[技能](skills.md)和[提示模板](prompt-templates.md)记录通过 `ResourceLoader` 提供的资源。
- [CLI 集成](cli-integration.md)覆盖 print、JSON 和 RPC,作为进程内 SDK 集成的替代方案。