# @earendil-works/pi-agent-core

[English](README.en.md) | [简体中文](README.md)

有状态的代理,带工具执行和事件流。构建于 `@earendil-works/pi-ai` 之上。

## 安装

```bash
npm install @earendil-works/pi-agent-core
```

## 快速开始

```typescript
import { Agent } from "@earendil-works/pi-agent-core";
import { createModels } from "@earendil-works/pi-ai";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";

const models = createModels();
models.setProvider(anthropicProvider());
const model = models.getModel("anthropic", "claude-sonnet-4-6");
if (!model) throw new Error("Model not found");

const agent = new Agent({
  initialState: {
    systemPrompt: "You are a helpful assistant.",
    model,
  },
  streamFn: models.streamSimple.bind(models),
});

agent.subscribe((event) => {
  if (event.type === "message_update" && event.assistantMessageEvent.type === "text_delta") {
    // Stream just the new text chunk
    process.stdout.write(event.assistantMessageEvent.delta);
  }
});

await agent.prompt("Hello!");
```

## 核心概念

### `AgentMessage` 与 LLM 消息

代理使用 `AgentMessage`,一个灵活的类型,可以包含:
- 标准 LLM 消息(`user`、`assistant`、`toolResult`)
- 通过声明合并(declaration merging)定义的应用专属消息类型

LLM 只理解 `user`、`assistant` 和 `toolResult`。`convertToLlm` 函数在每次 LLM 调用前过滤并转换消息,弥合这个差距。

### 消息流

```
AgentMessage[] → transformContext() → AgentMessage[] → convertToLlm() → Message[] → LLM
                    (optional)                           (required)
```

1. **transformContext**:裁剪旧消息,注入外部上下文
2. **convertToLlm**:过滤掉仅 UI 的消息,把自定义类型转成 LLM 格式

## 事件流

代理发出事件供 UI 更新。理解事件顺序有助于构建响应式界面。

### `prompt()` 事件序列

调用 `prompt("Hello")` 时:

```
prompt("Hello")
├─ agent_start
├─ turn_start
├─ message_start   { message: userMessage }      // Your prompt
├─ message_end     { message: userMessage }
├─ message_start   { message: assistantMessage } // LLM starts responding
├─ message_update  { message: partial... }       // Streaming chunks
├─ message_update  { message: partial... }
├─ message_end     { message: assistantMessage } // Complete response
├─ turn_end        { message, toolResults: [] }
└─ agent_end       { messages: [...] }
```

### 带工具调用

如果助手调用了工具,循环继续:

```
prompt("Read config.json")
├─ agent_start
├─ turn_start
├─ message_start/end  { userMessage }
├─ message_start      { assistantMessage with toolCall }
├─ message_update...
├─ message_end        { assistantMessage }
├─ tool_execution_start  { toolCallId, toolName, args }
├─ tool_execution_update { partialResult }           // If tool streams
├─ tool_execution_end    { toolCallId, result }
├─ message_start/end  { toolResultMessage }
├─ turn_end           { message, toolResults: [toolResult] }
│
├─ turn_start                                        // Next turn
├─ message_start      { assistantMessage }           // LLM responds to tool result
├─ message_update...
├─ message_end
├─ turn_end
└─ agent_end
```

工具执行模式可配置:

- `parallel`(默认):按顺序预检工具调用,并发执行允许的工具,每个工具完成后立即发出 `tool_execution_end`,然后按助手消息中的源顺序发出 toolResult 消息和 `turn_end.toolResults`
- `sequential`:逐个执行工具调用,与历史行为一致

在并行模式下,工具完成事件遵循工具完成的先后顺序,但持久化的 toolResult 消息仍遵循助手消息中的源顺序。

模式可以通过代理配置里的 `toolExecution` 全局设置,也可以通过 `AgentTool` 上的 `executionMode` 按工具设置。如果一批工具调用中任何一个的目标工具设置了 `executionMode: "sequential"`,整批都按顺序执行,不管全局设置是什么。

`beforeToolCall` 钩子在 `tool_execution_start` 和参数校验解析之后运行。它可以阻止执行,并在被阻止的结果上附加 `terminate: true`。`afterToolCall` 钩子在工具执行完成之后、发出 `tool_execution_end` 和最终工具结果消息事件之前运行。

工具、被阻止的 `beforeToolCall` 结果和 `afterToolCall` 覆盖都可以返回 `terminate: true`,提示应跳过后续的自动 LLM 调用。只有当一批中每个已完成的工具结果都设置了 `terminate: true` 时,循环才会提前停止。混合的批次正常继续。

使用 `Agent` 类时,助手消息的 `message_end` 处理被视为工具预检开始前的屏障。这意味着 `beforeToolCall` 看到的代理状态已经包含请求该工具调用的助手消息。

### 请求准备与回合收尾

`prepareRequest` 在每次对话式提供商请求之前立即运行,包括第一次。用它在外发待处理输入之后装入规范化的持久上下文:

```typescript
agent.prepareRequest = async ({ context }) => ({
  context: { ...context, messages: await session.loadModelContext() },
});
```

`prepareRequest` 不轮询队列。它运行期间排入的引导消息等待下一次正常的引导轮询。

`finishTurn` 在助手消息和所有工具结果都完成之后、`turn_end` 之前运行。它对正常、错误和中止的响应都运行:

```typescript
agent.finishTurn = async ({ message }) => {
  if (message.stopReason === "error" || message.stopReason === "aborted") return;
  if (shouldEndRun(message)) return { action: "end" };
  return needsAnotherResponse(message) ? { action: "continue" } : undefined;
};
```

返回 `undefined` 保持正常调度。`{ action: "end" }` 在 `turn_end` 之后立即停止,不轮询引导或跟进队列,也不准备下一次请求。对正常响应,`{ action: "continue" }` 保证一次下一次提供商请求。如果工具结果、引导消息或跟进工作已经导致了那次请求,它们就满足这个决定,不再额外发请求;否则循环发起一次只带上下文的请求。错误和中止的响应仍是硬性退出,它们的决定被忽略。下一次请求之后 `finishTurn` 会再次运行,所以无条件返回 `{ action: "continue" }` 会造成死循环。

从已移除的 `shouldStopAfterTurn` 迁移时,返回 `{ action: "end" }`。给错误和中止的响应加守卫,以保持旧钩子只对正常响应调用的语义——尤其是当判定函数有副作用或假设响应成功时:

```typescript
finishTurn: async (turn, signal) => {
  if (turn.message.stopReason === "error" || turn.message.stopReason === "aborted") return;
  return (await shouldStop(turn, signal)) ? { action: "end" } : undefined;
},
```

每个提供商回合遵循这个生命周期:

```text
selected input events
→ prepareRequest
→ provider response
→ tool results
→ finishTurn
→ turn_end
→ existing continuation scheduling or agent_end
```

### `continue()` 与排队的输入

`continue()` 保留其现有的队列行为。空转录和只有系统消息的转录在消费队列之前就被拒绝。非助手结尾从现有上下文继续:启动时轮询引导消息,而跟进输入等到响应自然停止后才处理。

```typescript
agent.followUp({ role: "user", content: "After the retry", timestamp: Date.now() });
await agent.continue(); // The first request retries the existing user/toolResult tail.
```

助手结尾不能直接发送,所以 `continue()` 先回退到一批排队的引导消息,再回退到一批排队的跟进消息。队列模式仍然决定选中的那批是一条消息还是全部消息:

```typescript
agent.steer({ role: "user", content: "Continue from here", timestamp: Date.now() });
await agent.continue(); // Uses the queued message only because the tail is assistant.
```

### 事件类型

| 事件 | 描述 |
|-------|-------------|
| `agent_start` | 代理开始处理 |
| `agent_end` | 本次运行的最终事件。该事件被 await 的订阅者仍计入结算 |
| `turn_start` | 新回合开始(一次 LLM 调用加工具执行) |
| `turn_end` | 回合完成,带助手消息和工具结果 |
| `message_start` | 任意消息开始(user、assistant、toolResult) |
| `message_update` | **仅助手。**包含带增量的 `assistantMessageEvent` |
| `message_end` | 消息完成 |
| `tool_execution_start` | 工具开始 |
| `tool_execution_update` | 工具流式报告进度 |
| `tool_execution_end` | 工具完成 |

`Agent.subscribe()` 的监听器按注册顺序被 await。`agent_end` 意味着不会再发出更多循环事件,但 `await agent.waitForIdle()` 和 `await agent.prompt(...)` 要等被 await 的 `agent_end` 监听器结束后才结算。

## 代理选项

```typescript
const agent = new Agent({
  // Initial state. systemPrompt and tools become the leading system message
  // unless messages already starts with one.
  initialState: {
    systemPrompt: string,
    model: Model<any>,
    thinkingLevel: "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max",
    tools: AgentTool<any>[],
    messages: AgentMessage[],
  },

  // Convert AgentMessage[] to LLM Message[] (required for custom message types)
  convertToLlm: (messages) => messages.filter(...),

  // Transform context before convertToLlm (for pruning, compaction)
  transformContext: async (messages, signal) => pruneOldMessages(messages),

  // Steering mode: "one-at-a-time" (default) or "all"
  steeringMode: "one-at-a-time",

  // Follow-up mode: "one-at-a-time" (default) or "all"
  followUpMode: "one-at-a-time",

  // Required stream function. Receives a TranscriptContext: the prompt and tools
  // are in the transcript's system messages, not on the context.
  streamFn: models.streamSimple.bind(models),

  // Session ID for provider caching
  sessionId: "session-123",

  // How requests identify the app to providers (pi-ai ClientIdentity), merged over
  // DEFAULT_AGENT_IDENTITY ({ attribution: PI_ATTRIBUTION, client: "pi-agent-core" }: provider attribution headers name pi).
  // Pass your app's attribution, or null to send none.
  identity: { attribution: { name: "my-app", url: "https://my-app.example" } },

  // Dynamic API key resolution (for expiring OAuth tokens)
  getApiKey: async (provider) => refreshToken(),

  // Tool execution mode: "parallel" (default) or "sequential"
  toolExecution: "parallel",

  // Preflight each tool call after args are validated. Can block execution.
  beforeToolCall: async ({ toolCall, args, context }) => {
    if (toolCall.name === "bash") {
      return { block: true, reason: "bash is disabled", terminate: true };
    }
  },

  // Postprocess each tool result before final tool events are emitted.
  afterToolCall: async ({ toolCall, result, isError, context }) => {
    if (toolCall.name === "notify_done" && !isError) {
      return { terminate: true };
    }
    if (!isError) {
      return { details: { ...result.details, audited: true } };
    }
  },

  // Error text for a call of a tool not in context.tools (default: "Tool <name> not found").
  missingToolError: (toolCall) =>
    scriptOnly.has(toolCall.name) ? `Call ${toolCall.name} from a script instead` : undefined,

  // Rebuild finalized context immediately before every provider request.
  prepareRequest: async ({ context }, signal) => {
    return { context: { ...context, messages: await loadCanonicalMessages(signal) } };
  },

  // Finalize a completed turn before turn_end is emitted.
  // `continue` ensures one next request; existing tool/queue scheduling can satisfy it.
  // `end` ends this run after turn_end without polling queues.
  finishTurn: async ({ message, toolResults }, signal) => {
    return shouldContinue(message, toolResults) ? { action: "continue" } : undefined;
  },

  // Custom thinking budgets for token-based providers
  thinkingBudgets: {
    minimal: 128,
    low: 512,
    medium: 1024,
    high: 2048,
  },
});
```

## 代理状态

```typescript
interface AgentState {
  model: Model<any>;
  thinkingLevel: ThinkingLevel;
  tools: AgentTool<any>[];
  messages: AgentMessage[];
  readonly isStreaming: boolean;
  readonly streamingMessage?: AgentMessage;
  readonly pendingToolCalls: ReadonlySet<string>;
  readonly errorMessage?: string;
}
```

通过 `agent.state` 访问状态。

赋值 `agent.state.tools = [...]` 或 `agent.state.messages = [...]` 会在存储前复制顶层数组。修改返回的数组会改动当前代理状态。

转录拥有系统提示词和工具声明:开头的系统消息就是提示词,后面的系统消息对它做补丁(见 pi-ai 的 `SystemMessage`)。`agent.state.systemPrompt` 是只读的,重放转录的内容。`agent.state.tools` 是可执行的工具清单;每次请求前,循环把它与转录声明的工具做对比,不同的话就在一条系统消息里宣布变化(已有待处理系统消息时并入其中)。pi-ai 的 `getCurrentSystemMessage(messages)` 对任意消息数组返回重放的头部(含声明的工具),包括带自定义消息角色的代理转录。

要在对话中途改提示词,追加一条带 `content`(附加说明)或 `sections`(具名替换)的系统消息:

```typescript
await agent.prompt([
  { role: "system", content: "", sections: { skills: "<skills>...</skills>" }, timestamp: Date.now() },
  { role: "user", content: "Continue", timestamp: Date.now() },
]);
```

流式输出期间,`agent.state.streamingMessage` 包含当前的部分助手消息。

`agent.state.isStreaming` 保持 `true`,直到整个运行完全结束,包括被 await 的 `agent_end` 订阅者。

## 方法

### 提示词

```typescript
// Text prompt
await agent.prompt("Hello");

// With images
await agent.prompt("What's in this image?", [
  { type: "image", data: base64Data, mimeType: "image/jpeg" }
]);

// AgentMessage directly
await agent.prompt({ role: "user", content: "Hello", timestamp: Date.now() });

// Continue existing non-assistant input; an assistant tail may use queued input as fallback
await agent.continue();
```

### 状态管理

```typescript
agent.state.model = getModel("openai", "gpt-4o");
agent.state.thinkingLevel = "medium";
agent.state.tools = [myTool];
agent.toolExecution = "sequential";
agent.beforeToolCall = async ({ toolCall }) => undefined;
agent.afterToolCall = async ({ toolCall, result }) => undefined;
agent.prepareRequest = async ({ context }) => ({
  context: { ...context, messages: await loadCanonicalMessages() },
});
agent.finishTurn = async () => undefined;
agent.state.messages = newMessages; // top-level array is copied
agent.state.messages.push(message);
const nextQueuedMessages = agent.peekQueuedMessages(); // respects queue modes; does not consume
agent.reset();
```

### 会话与思考预算

```typescript
agent.sessionId = "session-123";

agent.thinkingBudgets = {
  minimal: 128,
  low: 512,
  medium: 1024,
  high: 2048,
};
```

### 控制

```typescript
agent.abort();           // Cancel current operation
await agent.waitForIdle(); // Wait for completion
```

### 事件

```typescript
const unsubscribe = agent.subscribe(async (event, signal) => {
  if (event.type === "agent_end") {
    // Final barrier work for the run
    await flushSessionState(signal);
  }
});
unsubscribe();
```

## 引导与跟进

引导消息让代理在运行工具时可以被你打断。跟进消息让你在代理本来要停下之后继续排队工作。

```typescript
agent.steeringMode = "one-at-a-time";
agent.followUpMode = "one-at-a-time";

// While agent is running tools
agent.steer({
  role: "user",
  content: "Stop! Do this instead.",
  timestamp: Date.now(),
});

// After the agent finishes its current work
agent.followUp({
  role: "user",
  content: "Also summarize the result.",
  timestamp: Date.now(),
});

const steeringMode = agent.steeringMode;
const followUpMode = agent.followUpMode;

agent.clearSteeringQueue();
agent.clearFollowUpQueue();
agent.clearAllQueues();
```

用 clearSteeringQueue、clearFollowUpQueue 或 clearAllQueues 丢弃排队的消息。

回合完成后检测到引导消息时:
1. 当前助手消息里的所有工具调用都已结束
2. 注入引导消息
3. LLM 在下一个回合响应

跟进消息只在没有更多工具调用且没有引导消息时才检查。如果有排队的,就注入它们并再跑一个回合。

## 自定义消息类型

通过声明合并扩展 `AgentMessage`:

```typescript
declare module "@earendil-works/pi-agent-core" {
  interface CustomAgentMessages {
    notification: { role: "notification"; text: string; timestamp: number };
  }
}

// Now valid
const msg: AgentMessage = { role: "notification", text: "Info", timestamp: Date.now() };
```

在 `convertToLlm` 里处理自定义类型:

```typescript
const agent = new Agent({
  streamFn: models.streamSimple.bind(models),
  convertToLlm: (messages) => messages.flatMap(m => {
    if (m.role === "notification") return []; // Filter out
    return [m];
  }),
});
```

## 工具

用 `AgentTool` 定义工具。`parameters` 是任意 JSON Schema 对象;用 `@earendil-works/pi-schema` 的构建器构造时,它还会给 `params` 定类型(其它 schema 给 `unknown`,`AgentTool<any>` 给 `any`):

```typescript
import { obj, str } from "@earendil-works/pi-schema";

const readFileParameters = obj({
  path: str({ description: "File path" }),
});

const readFileTool: AgentTool<typeof readFileParameters> = {
  name: "read_file",
  label: "Read File",  // For UI display
  description: "Read a file's contents",
  parameters: readFileParameters,
  // Override execution mode for this tool (optional).
  // "sequential" forces the entire batch to run one at a time.
  // "parallel" allows concurrent execution with other tool calls.
  // If omitted, the global toolExecution config applies.
  executionMode: "sequential",
  execute: async (toolCallId, params, signal, onUpdate) => {
    const content = await fs.readFile(params.path, "utf-8");

    // Optional: stream progress
    onUpdate?.({ content: [{ type: "text", text: "Reading..." }], details: {} });

    // Optional: add `terminate: true` here to skip the automatic follow-up LLM call
    // when every finalized tool result in the batch does the same.
    return {
      content: [{ type: "text", text: content }],
      details: { path: params.path, size: content.length },
    };
  },
};

agent.state.tools = [readFileTool];
```

### 错误处理

工具失败时**抛出错误**。不要把错误消息当作内容返回。

```typescript
execute: async (toolCallId, params, signal, onUpdate) => {
  if (!fs.existsSync(params.path)) {
    throw new Error(`File not found: ${params.path}`);
  }
  // Return content only on success
  return { content: [{ type: "text", text: "..." }] };
}
```

抛出的错误由代理捕获,并以 `isError: true` 的工具错误报告给 LLM。

从 `execute()`、被阻止的 `beforeToolCall` 或 `afterToolCall` 返回 `terminate: true`,提示代理应在当前工具批次后停止。只有当一批中每个已完成的工具结果都在终止时才生效。这个提示只在运行时有效;发出的 `toolResult` 转录消息仍是标准的 LLM 工具结果。

### MCP 与 Codemode

`@earendil-works/pi-mcp` 连接 MCP 服务器,`@earendil-works/pi-codemode` 运行模型编写的、会调用工具的 JavaScript。[examples/mcp-codemode](examples/mcp-codemode) 把两者包装成 `AgentTool`:每个 MCP 工具对应一个工具,还有一个 `codemode` 工具,它的脚本通过 `runToolCall()` 调用代理的工具,因此 `beforeToolCall` 和 `afterToolCall` 对这些调用同样生效。

## 代理用法(Proxy)

适用于经后端代理的浏览器应用:

```typescript
import { Agent, streamProxy } from "@earendil-works/pi-agent-core";

const agent = new Agent({
  streamFn: (model, context, options) =>
    streamProxy(model, context, {
      ...options,
      authToken: "...",
      proxyUrl: "https://your-server.com",
    }),
});
```

## 底层 API

不用 `Agent` 类直接控制:

```typescript
import { agentLoop, agentLoopContinue } from "@earendil-works/pi-agent-core";

const context: AgentContext = {
  messages: [{ role: "system", content: "You are helpful.", timestamp: Date.now() }],
  tools: [],
};

const config: AgentLoopConfig = {
  model: getModel("openai", "gpt-4o"),
  convertToLlm: (msgs) => msgs.filter(m => ["user", "assistant", "toolResult"].includes(m.role)),
  toolExecution: "parallel",  // overridden by per-tool executionMode if set
  beforeToolCall: async ({ toolCall, args, context }) => undefined,
  afterToolCall: async ({ toolCall, result, isError, context }) => undefined,
};

const userMessage = { role: "user", content: "Hello", timestamp: Date.now() };

const streamFn = models.streamSimple.bind(models);
for await (const event of agentLoop([userMessage], context, config, undefined, streamFn)) {
  console.log(event.type);
}

// Continue from existing context
for await (const event of agentLoopContinue(context, config, undefined, streamFn)) {
  console.log(event.type);
}
```

这些底层流是观察性的。它们保留事件顺序,但不会等你异步的事件处理结束就继续后续的生产者阶段。如果需要消息处理充当工具预检前的屏障,用 `Agent` 类而不是裸的 `agentLoop()` 或 `agentLoopContinue()`。

## 许可

MIT
