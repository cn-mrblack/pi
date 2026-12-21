> Pi 会写扩展。把你的场景说给它,让它构建一个。

# 扩展

扩展是扩展 Pi 行为的 TypeScript 模块。它们可以订阅生命周期事件、注册 LLM 可调用的自定义工具、添加命令等等。

扩展运行在 Pi 进程内,拥有相同的操作系统权限。它可以读取提示词、工具调用、文件、凭据和会话历史,因此只从你信任的来源加载扩展。

> **`/reload` 的放置位置:** 把扩展放在 `~/.pi/agent/extensions/`(全局)或 `.pi/extensions/`(项目内),才能被自动发现。`pi -e ./path.ts` 只用于快速测试。自动发现位置的扩展可以用 `/reload` 热重载。

**主要能力:**
- **自定义工具** — 通过 `pi.registerTool()` 注册 LLM 可调用的工具
- **事件拦截** — 阻止或修改工具调用、注入上下文、定制压缩
- **用户交互** — 通过 `ctx.ui` 询问用户(select、confirm、input、notify)
- **自定义 UI 组件** — 通过 `ctx.ui.custom()` 获得带键盘输入的完整 TUI 组件,用于复杂交互
- **自定义命令** — 通过 `pi.registerCommand()` 注册 `/mycommand` 这类命令
- **会话持久化** — 通过 `pi.appendEntry()` 保存能跨重启的状态
- **自定义渲染** — 控制工具调用/结果和消息在 TUI 中的呈现方式
- **提供商与 MCP 服务器** — 注册模型提供商、虚拟模型和 MCP 服务器

**典型用例:**
- 权限门(`rm -rf`、`sudo` 等之前先确认)
- Git 检查点(每轮 stash,切分支时恢复)
- 路径保护(阻止写入 `.env`、`node_modules/`)
- 自定义压缩(按你的方式总结对话)
- 对话摘要(见 `summarize.ts` 示例)
- 交互式工具(问答、向导、自定义对话框)
- 有状态的工具(todo 列表、连接池)
- 外部集成(文件监听器、webhook、CI 触发器)
- 等待时的游戏(见 `snake.ts` 示例)

可用的实现见 [examples/extensions/](../../examples/extensions/)。

## 目录

- [快速开始](#quick-start)
- [扩展位置](#extension-locations)
- [可用的导入](#available-imports)
- [编写扩展](#writing-an-extension)
  - [扩展的形式](#extension-styles)
- [事件](#events)
  - [生命周期概览](#lifecycle-overview)
  - [处理器的组合方式](#handler-composition)
  - [启动事件](#startup-events)
  - [资源事件](#resource-events)
  - [会话事件](#session-events)
  - [代理事件](#agent-events)
  - [模型事件](#model-events)
  - [工具事件](#tool-events)
  - [用户 Bash 事件](#user-bash-events)
  - [输入事件](#input-events)
- [ExtensionContext](#extensioncontext)
- [ExtensionCommandContext](#extensioncommandcontext)
- [ExtensionAPI 方法](#extensionapi-methods)
- [状态管理](#state-management)
- [自定义工具](#custom-tools)
  - [暴露方式](#tool-exposure)
  - [调用其他工具](#calling-other-tools)
  - [动态加载工具](#dynamic-tool-loading)
- [MCP 服务器](#mcp-servers)
- [自定义 UI](#custom-ui)
- [错误处理](#error-handling)
- [各模式的行为](#mode-behavior)
- [示例参考](#examples-reference)

<a id="create-an-extension"></a>
<a id="quick-start"></a>

## 快速开始

创建 `~/.pi/agent/extensions/my-extension.ts`:

```typescript
import { type ExtensionAPI, isToolCallEventType } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export default function (pi: ExtensionAPI) {
  // React to events
  pi.on("session_start", async (_event, ctx) => {
    ctx.ui.notify("Extension loaded!", "info");
  });

  pi.on("tool_call", async (event, ctx) => {
    if (isToolCallEventType("bash", event) && event.input.command.includes("rm -rf")) {
      const ok = await ctx.ui.confirm("Dangerous!", "Allow rm -rf?");
      if (!ok) return { block: true, reason: "Blocked by user" };
    }
  });

  // Register a custom tool
  pi.registerTool({
    name: "greet",
    label: "Greet",
    description: "Greet someone by name",
    parameters: Type.Object({
      name: Type.String({ description: "Name to greet" }),
    }),
    async execute(toolCallId, params, signal, onUpdate, ctx) {
      return {
        content: [{ type: "text", text: `Hello, ${params.name}!` }],
        details: {},
      };
    },
  });

  // Register a command
  pi.registerCommand("hello", {
    description: "Say hello",
    handler: async (args, ctx) => {
      ctx.ui.notify(`Hello ${args || "world"}!`, "info");
    },
  });
}
```

用 `--extension`(或 `-e`)标志测试:

```bash
pi -e ./my-extension.ts
```

<a id="choose-where-it-loads"></a>
<a id="extension-locations"></a>

## 扩展位置

> **安全:** 扩展以你完整的系统权限运行,可以执行任意代码。只安装你信任的来源。

扩展从受信任的位置自动发现。项目内的 `.pi/extensions` 只在项目被信任后才加载。

| 位置 | 范围 |
|----------|-------|
| `~/.pi/agent/extensions/*.ts` 或 `*.js` | 全局(所有项目) |
| `~/.pi/agent/extensions/*/index.ts` 或 `index.js` | 全局(子目录) |
| `~/.pi/agent/extensions/*/package.json` 带 `pi.extensions` 字段 | 全局(带清单的子目录) |
| `.pi/extensions/...` | 项目内,布局相同 |

发现只深入一层。更大的包在 `package.json` 清单中声明入口点。

通过 `settings.json` 追加路径:

```json
{
  "packages": [
    "npm:@foo/bar@1.0.0",
    "git:github.com/user/repo@v1"
  ],
  "extensions": [
    "/path/to/local/extension.ts",
    "/path/to/local/extension/dir"
  ]
}
```

设置也接受内置扩展,写法是 `builtin:<name>` 条目;见[设置](settings.md)。要把扩展作为 Pi 包通过 npm 或 git 共享,见 [Pi 包](packages.md)。

<a id="available-imports"></a>

## 可用的导入

| 包 | 用途 |
|---------|---------|
| `@earendil-works/pi-coding-agent` | 扩展类型(`ExtensionAPI`、`ExtensionContext`、事件)和辅助函数 |
| `@earendil-works/pi-agent-core` | 代理消息与工具类型 |
| `typebox`、`typebox/compile`、`typebox/value` | 工具参数的 schema 定义 |
| `@earendil-works/pi-ai` | AI 工具(`StringEnum` 用于字符串枚举、对话记录辅助函数、模型类型)。Pi 内部它还导出 TypeBox 的 `Type`、`Static` 和 `TSchema`,已发布的包不再重新导出;新代码从 `typebox` 导入它们 |
| `@earendil-works/pi-ai/compat`、`/models`、`/oauth`、`/providers/all` | 提供商构造、内置 API 与 OAuth 辅助函数 |
| `@earendil-works/pi-tui` | 自定义渲染用的 TUI 组件 |

Pi 把这些导入映射到自己的副本,所以扩展与 Pi 共享类和注册表。旧的 `@mariozechner/*` 和 `@sinclair/typebox` 名字映射到同样的模块。

npm 依赖也可以。在扩展旁(或上级目录)加一个 `package.json`,运行 `npm install`,来自 `node_modules/` 的导入就会自动解析。

用 `pi install`(npm 或 git)安装的分布式 Pi 包,运行时依赖必须放在 `dependencies`;`devDependencies` 不会被安装。不要把上面这些宿主提供的包列进 `dependencies`。见 [Pi 包](packages.md)。

### 工具参数 schema 与 TypeBox

不管 schema 由什么生成,Pi 都用 `@earendil-works/pi-schema` 按 JSON Schema 校验工具参数;TypeBox schema 本身就是 JSON Schema,可以原样使用。校验之前,宽松类型的参数会被强制转换:数字字符串转成数字、`"true"` 转成 `true`、单个值转成一项数组、可选属性中的 `null` 被丢弃。JSON Schema 之外的 TypeBox 特性对工具参数不生效:

- `Type.Refine()` 的细化不会运行。这类约束在 `execute()` 里自己检查。
- `Type.BigInt()`、`Type.Undefined()` 和 `Type.Void()` 会拒绝所有参数,因为 JSON 没有这些值。编解码器(`Type.Codec()`)不做解码:`execute()` 收到的是 JSON 值。
- 用 TypeBox 的 `Format.Set()` 注册的格式不会被检查。标准格式会被检查,另有 `url` 和 `json-pointer-uri-fragment`。
- 属性名按名字匹配,不按正则表达式匹配;`additionalProperties` 只作用于对象没有声明的属性。
- 不指向任何东西的 `$ref`,只在它所在的位置拒绝参数。

模型看到的校验错误使用 pi-schema 的消息,例如 `- path: missing` 或 `- limit: expected number, got string`。

Node.js 内置模块(`node:fs`、`node:path` 等)同样可用。

<a id="writing-an-extension"></a>

## 编写扩展

扩展导出一个默认工厂函数,接收 `ExtensionAPI`。工厂可以是同步的,也可以是异步的:

```typescript
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  // Subscribe to events
  pi.on("event_name", async (event, ctx) => {
    // ctx.ui for user interaction
    const ok = await ctx.ui.confirm("Title", "Are you sure?");
    ctx.ui.notify("Done!", "info");
    ctx.ui.setStatus("my-ext", "Processing...");  // Footer status
    ctx.ui.setWidget("my-ext", ["Line 1", "Line 2"]);  // Widget above editor (default)
  });

  // Register tools, commands, shortcuts, flags
  pi.registerTool({ ... });
  pi.registerCommand("name", { ... });
  pi.registerShortcut("ctrl+x", { ... });
  pi.registerFlag("my-flag", { ... });
}
```

扩展通过 [jiti](https://github.com/unjs/jiti) 加载,因此 TypeScript 无需编译即可运行。

如果工厂返回 `Promise`,Pi 会在继续启动前等待它。这意味着异步初始化在 `session_start` 之前、`resources_discover` 之前,以及通过 `pi.registerProvider()` 排队的提供商注册被刷出之前完成。

### 异步工厂函数

一次性的启动工作(例如拉取远端配置或动态发现可用模型)用异步工厂。

```typescript
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default async function (pi: ExtensionAPI) {
  const response = await fetch("http://localhost:1234/v1/models");
  const payload = (await response.json()) as {
    data: Array<{
      id: string;
      name?: string;
      context_window?: number;
      max_tokens?: number;
    }>;
  };

  pi.registerProvider("local-openai", {
    baseUrl: "http://localhost:1234/v1",
    apiKey: "$LOCAL_OPENAI_API_KEY",
    api: "openai-completions",
    models: payload.data.map((model) => ({
      id: model.id,
      name: model.name ?? model.id,
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: model.context_window ?? 128000,
      maxTokens: model.max_tokens ?? 4096,
    })),
  });
}
```

这个写法让拉取到的模型在正常启动期间和 `pi --list-models` 中都可用。模型列表在 Pi 运行期间会变化的,改为实现 `refreshModels`;见 [pi.registerProvider()](#piregisterprovidername-config)。

### 长生命周期资源与关闭

扩展工厂可能在从不启动会话的调用中运行。不要在工厂里启动后台资源,例如进程、套接字、文件监听器或定时器。

把后台资源的启动推迟到 `session_start`,或推迟到需要该资源的命令/工具/事件。注册一个幂等的 `session_shutdown` 处理器来关闭你启动的会话级资源。

<a id="extension-styles"></a>

### 扩展的形式

**单文件** — 最简单,适合小扩展:

```
~/.pi/agent/extensions/
└── my-extension.ts
```

**带 index.ts 的目录** — 适合多文件扩展:

```
~/.pi/agent/extensions/
└── my-extension/
    ├── index.ts        # Entry point (exports default function)
    ├── tools.ts        # Helper module
    └── utils.ts        # Helper module
```

**带依赖的包** — 适合需要 npm 包的扩展:

```
~/.pi/agent/extensions/
└── my-extension/
    ├── package.json    # Declares dependencies and entry points
    ├── package-lock.json
    ├── node_modules/   # After npm install
    └── src/
        └── index.ts
```

```json
// package.json
{
  "name": "my-extension",
  "dependencies": {
    "zod": "^3.0.0",
    "chalk": "^5.0.0"
  },
  "pi": {
    "extensions": ["./src/index.ts"]
  }
}
```

在扩展目录里运行 `npm install`,之后来自 `node_modules/` 的导入自动生效。

<a id="extension-events"></a>
<a id="events"></a>

## 事件

<a id="understand-the-lifecycle"></a>
<a id="lifecycle-overview"></a>

### 生命周期概览

一次提示词触发一次运行。先做输入处理:

1. 扩展命令(`/name`)运行自己的处理器,`input` 事件不触发。手输和 RPC 的提示词总检查命令;`pi.sendUserMessage()` 只在 `expandPromptTemplates: true` 时检查。
2. `input` 处理器可以拦截、转换或处理这段文本。
3. 技能命令(`/skill:name`)和提示模板(`/template`)展开。
4. 运行 `before_agent_start`,随后代理循环开始。

这次运行重复多个轮次,然后检查是否还有工作会启动另一次底层代理运行:

```mermaid
flowchart TD
    Input["input"] --> Before["before_agent_start"]
    Before --> AgentStart["agent_start"]
    AgentStart --> Turns[["turns"]]
    Turns --> AgentEnd["agent_end"]
    AgentEnd --> MoreRuns{"More work?"}
    MoreRuns -->|yes| AgentStart
    MoreRuns -->|no| BeforeSettle["agent_before_settle"]
    BeforeSettle --> Continue{"Continuation requested?"}
    Continue -->|yes| AgentStart
    Continue -->|no| Settled["agent_settled"]
```

还有工作,意味着有重试、最终尝试的恢复、压缩后的重试,或排队的消息。所以 `agent_end` 不是最终的"空闲"信号;需要它时用 `agent_settled`。被中止的运行跳过 `agent_before_settle`,从 `agent_end` 直接到 `agent_settled`。运行启动期间 Pi 都算作忙,包括压缩检查和 `before_agent_start`,因此这期间发送的消息进入正在启动的那次运行。

每个轮次发一次模型请求,并执行助手回复里的工具调用:

```mermaid
flowchart TD
    TurnStart["turn_start"] --> Request[["model request"]]
    Request --> ToolDecision{"Tool calls?"}
    ToolDecision -->|yes| Tools[["tool execution"]]
    Tools --> TurnEnd["turn_end"]
    ToolDecision -->|no| TurnEnd
    TurnEnd --> MoreTurns{"Another turn?"}
    MoreTurns -->|yes| TurnStart
    MoreTurns -->|no| AgentEnd(["agent_end"])
```

模型请求按顺序运行这些钩子:

1. `context`(可以修改对话消息)
2. `context_with_system`(可以修改完整对话记录)
3. `before_provider_headers`(可以改写请求头)
4. `before_provider_request`(可以查看或替换载荷)
5. `after_provider_response`(每个 HTTP 响应的状态和请求头,包括错误和被重试的尝试;成功响应在其流被消费之前触发)
6. `provider_stream_event`(解析后的原始流事件),以及助手消息的 `message_start` / `message_update` / `message_end`

真正执行的工具调用按顺序运行这些钩子:

1. `tool_execution_start`
2. `tool_call`(可以阻止或改写输入)
3. 工具执行期间的 `tool_execution_update`
4. `tool_result`(可以修改结果)
5. `tool_execution_end`

不执行的调用会提前结束。未知的工具名或非法参数跳过 `tool_call`;被阻止或被中止的调用跳过执行和 `tool_result`。这些仍然各收到一个带错误结果的 `tool_execution_end`,所以用 `tool_execution_end` 观察每个已定稿的调用。

`turn_end` 可以追加条目并请求续跑。阈值压缩在自然需要的下一个轮次之前运行。消息事件也会为其他消息触发,例如 user、tool-result 和自定义消息。提供商钩子只在传输层暴露了对应阶段时才运行。

会话启动与替换遵循另一条生命周期:

```mermaid
flowchart TD
    Startup["Process startup"] --> Trust["project_trust when needed"]
    Trust --> SessionStart["session_start"]
    Switch["/new or /resume"] --> BeforeSwitch["session_before_switch"]
    Fork["/fork or /clone"] --> BeforeFork["session_before_fork"]
    BeforeSwitch --> Shutdown["session_shutdown"]
    BeforeFork --> Shutdown
    Reload["/reload"] --> Shutdown
    Exit["exit"] --> Shutdown
    Shutdown --> Replacing{"Replacing the runtime?"}
    Replacing -->|yes| ReplacementTrust["project_trust when the working directory is new"]
    ReplacementTrust --> Replacement["load replacement extension runtime"]
    Replacement --> SessionStart
    Replacing -->|no| Stop["process exits"]
    SessionStart --> Discover["resources_discover"]
```

`session_start` 带 `reason: "startup" | "reload" | "new" | "resume" | "fork"`,`session_shutdown` 带 `reason: "quit" | "reload" | "new" | "resume" | "fork"`。`resources_discover` 在重载后用 `reason: "reload"`,否则是 `"startup"`。exit 覆盖 Ctrl+C、Ctrl+D、SIGHUP 和 SIGTERM。`project_trust` 在受信任的项目资源加载之前运行,会话替换进入新的工作目录时可以再次运行。

其他操作改变当前会话,但不替换运行时:

| 操作 | 事件 |
|---|---|
| `/compact` 或自动压缩 | `session_before_compact`(可以取消或定制),随后是 `session_compact` 或 `session_compact_failed` |
| `/tree` 导航 | `session_before_tree`(可以取消或定制),随后是 `session_tree` |
| `/name` 或 `pi.setSessionName()` | `session_info_changed` |
| `/model` 或模型切换(`Ctrl+P`) | 等级变化或被夹限时触发 `thinking_level_select`,随后是 `model_select` |
| 思考等级变化(设置、键绑定、`pi.setThinkingLevel()`) | `thinking_level_select` |
| `!` 或 `!!` 命令 | `user_bash`(可以拦截) |
| 扩展对话框或自定义屏幕等待用户 | `ui_prompt_start`、`ui_prompt_end` |
| 空闲时的提示词缓存刷新 | `cache_warming_decision` |
| 启动后扩展注册或移除 MCP 服务器 | `mcp_servers_change` |

<a id="events-and-concurrency"></a>
<a id="work-with-events"></a>
<a id="handler-composition"></a>

### 处理器的组合方式

处理器按扩展的加载顺序、再按注册顺序运行。有些事件只做通知;另一些转换数据、替换结果或取消操作:

| 模式 | 行为 |
|---|---|
| 通知 | 返回值被忽略。只用它来观察事件。 |
| 原地修改 | 后面的处理器能看到对 `before_provider_headers.headers`、`before_agent_start.systemPromptOptions`、`tool_call.input` 这类值的改动。 |
| 链式转换 | 后面的处理器收到前面的 `input`、`context`、`context_with_system`、`message_end`、`tool_result` 和 `before_provider_request` 处理器返回的值。 |
| 门控 | 被处理的输入、被阻止的工具调用、被取消的会话操作,或被处理的 `user_bash` 命令会中止该操作的正常回退路径。 |
| 可动作边界 | 每个 `turn_end` 或 `agent_before_settle` 处理器都能看到目前为止提出的条目和续跑决定。 |
| 最后覆盖 | 返回了动作的最后一个 `cache_warming_decision` 处理器获胜。 |

通知处理器不该在流式事件上做慢工作。转换处理器应保留它并不打算拥有的字段;门控处理器在自己的安全判断做不出来时应保守拒绝。

<a id="startup-events"></a>

### 启动事件

#### project_trust

在 Pi 决定是否信任一个带动态配置的项目(`.pi` 或 `.agents/skills`)之前触发。它在启动期间运行,也会在会话替换(例如 `/resume`)进入当前进程尚未解析其信任状态的工作目录时运行。只有用户/全局扩展和 CLI `-e` 扩展参与;项目内扩展要等信任解析之后才加载。

```typescript
pi.on("project_trust", async (event, ctx) => {
  // event.cwd - current working directory
  // ctx has a limited trust context: cwd, mode, hasUI, and select/confirm/input/notify UI helpers
  if (await ctx.ui.confirm("Trust project?", event.cwd)) {
    return { trusted: "yes", remember: true };
  }
  return { trusted: "undecided" };
});
```

`project_trust` 处理器必须返回 `{ trusted: "yes" | "no" | "undecided" }`。返回 `"yes"` 或 `"no"` 的用户/全局扩展或 CLI 扩展就拥有这个决定;第一个 yes/no 决定获胜,并抑制内置的信任提示。用 `remember: true` 持久化 yes/no 决定;否则它只作用于当前进程。返回 `"undecided"`,让后面的处理器或内置信任流程决定。询问前先检查 `ctx.hasUI`。没有处理器返回 yes/no 时,正常的信任解析继续:已保存的 `trust.json` 决定先生效,然后由 `defaultProjectTrust` 决定 Pi 默认询问、信任还是拒绝。

<a id="resource-events"></a>

### 资源事件

#### resources_discover

在 `session_start` 之后触发,让扩展能追加技能、提示词和主题路径。
启动路径用 `reason: "startup"`。重载用 `reason: "reload"`。

```typescript
pi.on("resources_discover", async (event, _ctx) => {
  // event.cwd - current working directory
  // event.reason - "startup" | "reload"
  return {
    skillPaths: ["/path/to/skills"],
    promptPaths: ["/path/to/prompts"],
    themePaths: ["/path/to/themes"],
  };
});
```

#### mcp_servers_change

在扩展绑定完成之后,有扩展注册或注销 MCP 服务器时触发。`event.servers` 列出变化后所有已注册的服务器。处理这个事件就把该扩展标记为负责连接已注册服务器的扩展;见 [MCP 服务器](#mcp-servers)。

<a id="session-events"></a>

### 会话事件

会话存储内部机制和 SessionManager API 见[会话格式](session-format.md)。

#### session_start

会话被启动、加载或重载时触发。

```typescript
pi.on("session_start", async (event, ctx) => {
  // event.reason - "startup" | "reload" | "new" | "resume" | "fork"
  // event.previousSessionFile - present for "new", "resume", and "fork"
  ctx.ui.notify(`Session: ${ctx.sessionManager.getSessionFile() ?? "ephemeral"}`, "info");
});
```

#### session_info_changed

通过 `/name`、RPC 或 `pi.setSessionName()` 设置当前会话显示名时触发。

```typescript
pi.on("session_info_changed", async (event, ctx) => {
  // event.name - current normalized name, or undefined if cleared
  ctx.ui.notify(`Session renamed: ${event.name ?? "(none)"}`, "info");
});
```

#### session_before_switch

开始新会话(`/new`)或切换会话(`/resume`)之前触发。

```typescript
pi.on("session_before_switch", async (event, ctx) => {
  // event.reason - "new" or "resume"
  // event.targetSessionFile - session we're switching to (only for "resume")

  if (event.reason === "new") {
    const ok = await ctx.ui.confirm("Clear?", "Delete all messages?");
    if (!ok) return { cancel: true };
  }
});
```

切换或新建会话成功后,Pi 为旧的扩展实例发出 `session_shutdown`,为新会话重载并重新绑定扩展,然后以 `reason: "new" | "resume"` 和 `previousSessionFile` 发出 `session_start`。
清理工作放在 `session_shutdown`,内存状态在 `session_start` 中重建。

#### session_before_fork

通过 `/fork` 分叉或通过 `/clone` 克隆时触发。

```typescript
pi.on("session_before_fork", async (event, ctx) => {
  // event.entryId - ID of the selected entry
  // event.position - "before" for /fork, "at" for /clone
  return { cancel: true }; // Cancel fork/clone
  // OR
  return { skipConversationRestore: true }; // Reserved for future conversation restore control
});
```

分叉或克隆成功后,Pi 为旧的扩展实例发出 `session_shutdown`,为新会话重载并重新绑定扩展,然后以 `reason: "fork"` 和 `previousSessionFile` 发出 `session_start`。
清理工作放在 `session_shutdown`,内存状态在 `session_start` 中重建。

<a id="session_before_compact--session_compact"></a>

#### session_before_compact / session_compact / session_compact_failed

压缩时触发。细节见[压缩参考](compaction.md)。

```typescript
pi.on("session_before_compact", async (event, ctx) => {
  const { preparation, branchEntries, customInstructions, reason, willRetry, signal } = event;

  // reason - "manual" (/compact), "threshold", or "overflow"
  // willRetry - whether the aborted turn is retried after compaction (overflow recovery)

  // Cancel:
  return { cancel: true };

  // Custom summary:
  return {
    compaction: {
      summary: "...",
      firstKeptEntryId: preparation.firstKeptEntryId,
      tokensBefore: preparation.tokensBefore,
      // usage: summaryResponse.usage, // Optional; included in session totals
    }
  };
});

pi.on("session_compact", async (event, ctx) => {
  // event.compactionEntry - the saved compaction
  // event.fromExtension - whether extension provided it
  // event.reason - "manual" (/compact), "threshold", or "overflow"
  // event.willRetry - whether the aborted turn is retried after compaction (overflow recovery)
});

pi.on("session_compact_failed", async (event, ctx) => {
  // event.reason - "manual" (/compact), "threshold", or "overflow"
  // event.errorMessage - present for non-abort failures
  // event.aborted - true for cancelled/aborted compactions
  // event.willRetry - whether the aborted turn would have retried after compaction
  // event.fromExtension - whether extension-provided compaction content was being used
});
```

#### session_before_tree / session_tree

`/tree` 导航时触发。树导航概念见[会话与上下文](sessions.md)。

```typescript
pi.on("session_before_tree", async (event, ctx) => {
  const { preparation, signal } = event;
  // preparation.targetId, oldLeafId, commonAncestorId, entriesToSummarize,
  // userWantsSummary, customInstructions, replaceInstructions, label
  return { cancel: true };
  // OR provide custom summary (used only when preparation.userWantsSummary is true):
  return {
    summary: {
      summary: "...",
      // usage: summaryResponse.usage, // Optional; included in session totals
      details: {},
    },
  };
  // OR override summarization options: customInstructions, replaceInstructions, label
});

pi.on("session_tree", async (event, ctx) => {
  // event.newLeafId, oldLeafId, summaryEntry, fromExtension
});
```

#### session_shutdown

已启动的会话运行时被拆除之前触发。用它清理从 `session_start` 或其他会话级钩子打开的资源。

```typescript
pi.on("session_shutdown", async (event, ctx) => {
  // event.reason - "quit" | "reload" | "new" | "resume" | "fork"
  // event.targetSessionFile - destination session for session replacement flows
  // Cleanup, save state, etc.
});
```

<a id="agent-events"></a>

### 代理事件

#### before_agent_start

一次运行开始前、输入处理和展开完成之后触发。可以注入一条消息和/或修改系统提示词。

`event.messageType` 说明这次运行由什么启动:提示词或 `pi.sendUserMessage()` 是 `"user"`,带 `prompt` 和 `images`;空闲时调用的 `pi.sendMessage(..., { triggerTurn: true })` 是 `"custom"`,带启动它的 `message`,没有 `prompt`。

```typescript
pi.on("before_agent_start", async (event, ctx) => {
  // event.messageType - "user" | "custom"
  // event.prompt, event.images - user's prompt text and images (messageType "user")
  // event.message - the custom message that starts the run (messageType "custom")
  // event.systemPrompt - current chained system prompt for this handler
  //   (includes changes from earlier before_agent_start handlers)
  // event.systemPromptOptions - structured options used to build the system prompt
  //   .customPrompt - exact prompt prefix from --system-prompt, SYSTEM.md, or custom templates
  //   .forceSystemPrompt - optional exact replacement for the complete prompt
  //   .selectedTools - tools currently active in the prompt
  //   .hiddenTools - selected tools whose declarations requests leave out
  //   .toolSnippets - one-line descriptions for each tool
  //   .toolGuidelines - rule bullets keyed by tool name
  //   .promptGuidelines - additional custom rule bullets
  //   .sections - custom XML-wrapped sections keyed by tag name
  //   .appendSystemPrompt - text from --append-system-prompt flags
  //   .cwd - working directory
  //   .contextFiles - AGENTS.md files and other loaded context files
  //   .skills - loaded skills

  return {
    // Inject a persistent message (stored in session, sent to LLM)
    message: {
      customType: "my-extension",
      content: "Additional context for the LLM",
      display: true,
    },
    // Replace the system prompt for this turn (chained across extensions)
    systemPrompt: event.systemPrompt + "\n\nExtra instructions for this turn...",
  };
});
```

返回的 `message` 会加进两种运行;检查 `messageType` 可以跳过由自定义消息启动的运行。

`systemPromptOptions` 字段让扩展能访问 Pi 用来构建系统提示词的同一份结构化数据。这些集合是可变的。优先修改 `sections`、`selectedTools` 或 `promptGuidelines`:Pi 把得到的提示段落与模型已有的内容做差异比较,只追加一条修补了变化段落的系统消息。返回 `systemPrompt`,或设置 `forceSystemPrompt`,会为这次运行替换整个提示词:每个提供商都把强制文本作为它开头的系统提示词收到(变化时是一次缓存失效),会话对话记录仍持续记录结构化的段落。工具选择的改动同时更新提示词贡献和可执行的提供商工具;在处理器里调用 `pi.setActiveTools()` 与编辑 `selectedTools` 效果相同。接受对话中途系统消息的模型就地收到这个补丁,并保留自己缓存的前缀;其他模型把重放的提示词当作自己的系统提示词,每次变化就是一次缓存失效。

在 `before_agent_start` 内部,`event.systemPrompt` 和 `ctx.getSystemPrompt()` 都反映到当前处理器为止链式修改后的系统提示词。更晚的 `before_agent_start` 处理器仍可能再次修改它。

<a id="agent_start--agent_end--agent_settled"></a>

#### agent_start / agent_end / agent_before_settle / agent_settled

一次底层代理运行开始时触发 `agent_start`。该运行时触发 `agent_end`,但 Pi 仍可能自动重试、自动压缩后重试,或用排队的跟进消息继续。`agent_before_settle` 是最后一个可动作边界:它可以追加会话条目并请求一次续跑。`agent_settled` 是最终信号,只做通知;需要知道 Pi 不会自动继续运行时的状态集成用它。

```typescript
pi.on("agent_start", async (_event, ctx) => {});

pi.on("agent_end", async (event, ctx) => {
  // event.messages - messages from this low-level run
});

let addedReviewReminder = false;
pi.on("agent_before_settle", async (event, ctx) => {
  if (addedReviewReminder) return;
  addedReviewReminder = true;
  return {
    entries: [...event.entries, {
      type: "custom_message",
      customType: "review-reminder",
      content: "Review the final diff before replying.",
      display: false,
    }],
    continue: true,
  };
});

pi.on("agent_settled", async (event, ctx) => {
  // event.aborted - true when the run ended because it was aborted, for example with Escape
  // ctx.isIdle() is true; runs requested here start after all settled handlers finish.
});
```

如果运行在 `agent_before_settle` 处理器执行期间被中止,有效的返回条目仍会提交,但请求的续跑会被抑制。从 `agent_settled` 请求的工作推迟到每个 settled 处理器都完成之后,所以通知派发不会重入。

#### ui_prompt_start / ui_prompt_end

面向用户的扩展 UI 提示的、只做通知的生命周期事件。它们围绕 `ctx.ui.select()`、`ctx.ui.confirm()`、`ctx.ui.input()`、`ctx.ui.editor()` 和 `ctx.ui.custom()` 触发,让宿主/状态集成能报告"正在等待用户",而不只是"运行中"。

嵌套或重叠的提示会合并成一段外层等待区间。处理器是尽力调用的:显示或关闭提示之前不会等它们。

```typescript
pi.on("ui_prompt_start", async (event, ctx) => {
  // event.reason === "ui_prompt"
  // event.kind: "select" | "confirm" | "input" | "editor" | "custom"
  // event.title: prompt title when available
});

pi.on("ui_prompt_end", async (event, ctx) => {
  // Pi is no longer waiting on that UI prompt span.
});
```

#### turn_start / turn_end

每个轮次(一次 LLM 回复加工具调用)触发。

```typescript
pi.on("turn_start", async (event, ctx) => {
  // event.turnIndex, event.timestamp
});

let replacedResponse = false;
pi.on("turn_end", async (event, ctx) => {
  // event.turnIndex, event.message, event.toolResults
  // event.entries contains the structural entries proposed so far.
  if (replacedResponse || event.outcome !== "completed" || event.toolResults.length > 0) return;
  replacedResponse = true;
  return {
    entries: [
      ...event.entries,
      { type: "context_edit", targetId: event.messageEntryId, replacement: null },
      {
        type: "custom_message",
        customType: "replacement-instruction",
        content: "Answer again using the persisted user request.",
        display: false,
      },
    ],
    continue: true,
  };
});
```

`turn_end` 在助手消息和 tool-result 消息被持久化之后、底层 `turn_end` 事件之前运行。重试退避和最终尝试的恢复仍在 `agent_end` 之后发生,保留它们已有的生命周期和队列顺序;那些工作完成后,`agent_before_settle` 看到的是修复后的投影。边界处理器按扩展加载和注册顺序运行。每个处理器在 `event.entries` 中看到前面的提议,并看到由这些提议重建的 `event.context`。返回 `entries` 或 `continue` 只替换那一个字段;省略的字段保留当前的提议。允许的草稿条目类型是 `custom`、`custom_message`、`context_edit` 和 `compaction`。完整的提议在所有处理器结束后按列表顺序追加之前会被校验;某个处理器出错会被报告,后面的处理器仍会运行。校验能防止部分应用的语义错误,但持久化不是事务性的。

`continue: true` 为那次边界调用确保一次后续的提供商请求。如果工具结果、引导消息或跟进消息已经导致了该请求,它们就满足这个决定,不再额外发请求;否则 Pi 发一次只带上下文的请求。错误和被中止的回复仍是硬退出。`continue: false` 从不抑制自然的工作。给续跑条件加守卫:无条件的 `continue: true` 在下一条回复之后会再次被求值,可能形成死循环。`custom_message` 草稿贡献一条 user 角色的模型消息,但它由扩展编写:不运行人类输入钩子、斜杠命令、技能或提示模板。

构造 `TurnEndEvent` 值的宿主集成必须提供 `messageEntryId`、`toolResultEntryIds`、`outcome`、`entries`、`continue` 和 `context`。对 `ExtensionEvent` 做穷尽 switch 的代码也必须处理 `agent_before_settle`。`ExtensionRunner.emit()` 排除可动作的轮次边界;通过 `emitBoundary(baseEvent, buildContext)` 派发 `turn_end` 和 `agent_before_settle`,处理器才能收到链式的预览。其他专用 runner 方法仍为 `session_before_*` 之类的事件返回结果。

#### message_start / message_update / message_end

消息生命周期更新时触发。

- `message_start` 和 `message_end` 对每条消息都触发,包括 user、assistant、tool-result 和自定义消息。
- `message_update` 为助手的流式更新触发。
- `message_end` 处理器可以返回 `{ message }` 替换定稿的消息。替换必须保持相同的 `role`。

```typescript
pi.on("message_start", async (event, ctx) => {
  // event.message
});

pi.on("message_update", async (event, ctx) => {
  // event.message
  // event.assistantMessageEvent (token-by-token stream event)
});

pi.on("message_end", async (event, ctx) => {
  if (event.message.role !== "assistant") return;

  return {
    message: {
      ...event.message,
      usage: {
        ...event.message.usage,
        cost: {
          ...event.message.usage.cost,
          total: 0.123,
        },
      },
    },
  };
});
```

#### tool_execution_start / tool_execution_update / tool_execution_end

工具执行的生命周期更新时触发。

并行工具模式下:
- `tool_execution_start` 在预检阶段按助手消息里的源顺序发出
- `tool_execution_update` 事件可能在各工具之间交错
- `tool_execution_end` 在每个工具定稿后按完成顺序发出
- 最终的 `toolResult` 消息事件仍稍后按助手源顺序发出

```typescript
pi.on("tool_execution_start", async (event, ctx) => {
  // event.toolCallId, event.toolName, event.args
});

pi.on("tool_execution_update", async (event, ctx) => {
  // event.toolCallId, event.toolName, event.args, event.partialResult
});

pi.on("tool_execution_end", async (event, ctx) => {
  // event.toolCallId, event.toolName, event.result, event.isError
  // event.durationMs - milliseconds execute() took; absent when the tool did not run
});
```

这三个事件、`tool_call` 和 `tool_result`,在调用由另一个工具发起时都带 `parentToolCallId`;见[调用其他工具](#calling-other-tools)。

#### context

每次 LLM 调用之前触发。非破坏性地修改消息。消息类型见[会话格式](session-format.md)。

```typescript
pi.on("context", async (event, ctx) => {
  // event.messages - deep copy without system messages, safe to modify
  const filtered = event.messages.filter(m => !shouldPrune(m));
  return { messages: filtered };
});
```

`event.messages` 是不含系统消息的对话。提示词和工具声明属于 Pi,不是这个钩子的一部分:处理器返回改动过的列表时,Pi 把当前的提示段落和工具声明重放到返回列表之前的一条开头系统消息里。因此从压缩总结做的过滤、取窗口或切片都不会丢掉提示词或工具。列表没有变化时,对话中途的系统消息保持原位,接受它们的模型就保留自己缓存的前缀。处理器添加的系统消息放在 Pi 的头部之后。要持久地改动提示词或工具集合,用 [`before_agent_start`](#before_agent_start) 或 `pi.setActiveTools()`;要为一次请求编辑系统消息,用 [`context_with_system`](#context_with_system)。

#### context_with_system

每次 LLM 调用之前、所有 `context` 处理器运行完且 Pi 恢复了提示词和工具状态之后触发。`event.messages` 是完整对话记录,包括开头的系统消息和任何中途的提示或工具补丁(见[会话格式](session-format.md))。返回的消息按原样发送:这个钩子拥有该次请求的提示词和工具声明。

```typescript
import { getCurrentSystemMessage } from "@earendil-works/pi-ai";

pi.on("context_with_system", async (event, ctx) => {
  const cut = findCutIndex(event.messages);
  // Fold the dropped prefix so its prompt and tool state survives as the new head.
  const head = getCurrentSystemMessage(event.messages.slice(0, cut));
  return { messages: head ? [head, ...event.messages.slice(cut)] : event.messages.slice(cut) };
});
```

规则:在索引 0 保留一条系统消息(提供商在那里读取提示词和初始工具声明;处理器把它丢掉时 Pi 报错误)。移除一条系统消息也会移除它携带的工具声明和段落补丁。用 `@earendil-works/pi-ai` 的 `getCurrentSystemPrompt()` 和 `getCurrentTools()` 检查你的输出。处理器按扩展加载顺序运行;从 `before_agent_start` 强制设置的 `systemPrompt` 之后仍会被投影到请求上。

#### before_provider_headers

发出去的 HTTP 请求头组装好之后触发。用它添加、覆盖或移除请求头。

处理器原地修改 `event.headers`。把某个键设为字符串即添加或覆盖它,设为 `null` 即删除它。

```typescript
pi.on("before_provider_headers", (event, ctx) => {
  // Add or override — e.g. a session id for gateway tracing/attribution
  event.headers["x-session-id"] = ctx.sessionManager.getSessionId();

  // Drop a tracking header pi adds for this call
  event.headers["X-OpenRouter-Title"] = null;
});
```

每次提供商请求运行一次;重试复用同一批请求头,不会重新触发这个钩子。

#### before_provider_request

提供商专属载荷构建好之后、请求发出之前触发。处理器按扩展加载顺序运行。返回 `undefined` 表示不改载荷。返回其他任何值都会替换载荷,后面的处理器和实际请求都用它。

这个钩子可以重写提供商级的系统指令,也可以整个移除它们。这类载荷级改动不会反映在 `ctx.getSystemPrompt()` 上,它报告的是 Pi 的系统提示字符串,而不是最终序列化的提供商载荷。

```typescript
pi.on("before_provider_request", (event, ctx) => {
  console.log(JSON.stringify(event.payload, null, 2));

  // Optional: replace payload
  // return { ...event.payload, temperature: 0 };
});
```

它主要用于调试提供商的序列化和缓存行为。

载荷是完整的请求。从之前的响应继续的提供商(走 WebSocket 的 OpenAI Codex、Anthropic 消息线程)可能只发送相对上次请求的新增部分。

#### after_provider_response

对提供商收到的每个 HTTP 响应触发,包括错误响应(4xx/5xx)和被重试尝试的响应,因此一次请求可能触发多次。成功响应在它的流式响应体被消费之前触发。处理器按扩展加载顺序运行。

```typescript
pi.on("after_provider_response", (event, ctx) => {
  // event.status - HTTP status code
  // event.headers - normalized response headers
  if (event.status === 429) {
    console.log("rate limited", event.headers["retry-after"]);
  }
});
```

覆盖范围取决于提供商和传输层。有些提供商报告空的请求头,或只报告部分响应。以下情况不触发:在已开始的 SSE 流内部到达的错误,以及 WebSocket 传输,包括连接失败的 WebSocket 连接。

#### provider_stream_event

Pi 归一化之前,对每个解析出的提供物流事件触发。只做通知,不持久化。

```typescript
pi.on("provider_stream_event", (event, ctx) => {
  // event.provider, event.api, event.model
  // event.data - earliest structured value available to Pi (read-only)
});
```

`event.data` 不一定是原始的 HTTP 字节或 SSE 帧。把它当作只读,因为改动会影响归一化。处理器按流顺序被等待,所以慢处理器会拖慢流的消费。处理器错误会被报告,但不改变提供商响应。按需查看器见 [`debug-provider.ts`](../../examples/extensions/debug-provider.ts),它把原始事件按助手消息分组。

#### cache_warming_decision

每次提示词缓存刷新之前触发,事件中已填入 Pi 的决定。事件只带 Pi 的成本估计;其他信息用 `ctx.model`、`ctx.isIdle()` 和 `ctx.getContextUsage()`。

```typescript
pi.on("cache_warming_decision", (event, ctx) => {
  // event.warmCost: price of this refresh
  // event.missCost: extra price of the next request if the entry is lost
  // event.continuationProbability: pi's estimate that a request arrives in time
  // event.action: "warm" | "stop", pi's decision

  if (ctx.model?.provider === "my-provider") {
    return { action: "stop" };
  }
});
```

返回 `{ action: "warm" }` 或 `{ action: "stop" }` 来覆盖;最后返回动作的处理器获胜。`"stop"` 会停止预热,直到下一次真实请求。

<a id="model-events"></a>

### 模型事件

#### model_select

通过 `/model` 命令、模型切换(`Ctrl+P`)或 `pi.setModel()` 改变模型时触发。恢复会话不触发它;在 `session_start` 里读 `ctx.model` 来初始化依赖模型的状态。

```typescript
pi.on("model_select", async (event, ctx) => {
  // event.model - newly selected model
  // event.previousModel - previous model (undefined if first selection)
  // event.source - "set" | "cycle"

  const prev = event.previousModel
    ? `${event.previousModel.provider}/${event.previousModel.id}`
    : "none";
  const next = `${event.model.provider}/${event.model.id}`;

  ctx.ui.notify(`Model changed (${event.source}): ${prev} -> ${next}`, "info");
});
```

用它在活动模型变化时更新 UI 元素(状态栏、底栏),或做模型专属的初始化。

#### thinking_level_select

思考等级变化时触发。只做通知;处理器的返回值被忽略。

```typescript
pi.on("thinking_level_select", async (event, ctx) => {
  // event.level - newly selected thinking level
  // event.previousLevel - previous thinking level

  ctx.ui.setStatus("thinking", `thinking: ${event.level}`);
});
```

在 `pi.setThinkingLevel()`、模型变化或内置的思考等级控件改变活动思考等级时,用它更新扩展 UI。

<a id="tool-call-events"></a>
<a id="tool-events"></a>

### 工具事件

#### tool_call

`tool_execution_start` 之后、工具执行之前触发。**可以阻止。** 用 `isToolCallEventType` 收窄类型并拿到带类型的输入。

`tool_call` 运行之前,Pi 会等之前发出的代理事件在 `AgentSession` 中排空完毕。这意味着 `ctx.sessionManager` 的状态与当前助手工具调用消息保持同步。

在默认的并行工具执行模式下,同一条助手消息里的同级工具调用先按顺序预检,然后并发执行。`tool_call` 不保证能在 `ctx.sessionManager` 中看到同一助手消息里同级工具的结果。

`event.input` 是可变的。原地修改它,即可在执行前修补工具参数。

行为保证:
- 对 `event.input` 的改动会影响实际的工具执行
- 后面的 `tool_call` 处理器能看到前面处理器的改动
- 你的改动之后不会再做校验
- `tool_call` 的返回值通过 `{ block: true, reason?: string, terminate?: boolean }` 控制阻止
- `terminate` 只作用于被阻止的调用;只有当一批中每个已定稿的结果都是终止性的时,代理才提前停止

```typescript
import { isToolCallEventType } from "@earendil-works/pi-coding-agent";

pi.on("tool_call", async (event, ctx) => {
  // event.toolName - "bash", "read", "write", "edit", etc.
  // event.toolCallId
  // event.input - tool parameters (mutable)

  // Built-in tools: no type params needed
  if (isToolCallEventType("bash", event)) {
    // event.input is { command: string; timeout?: number }
    event.input.command = `source ~/.profile\n${event.input.command}`;

    if (event.input.command.includes("rm -rf")) {
      return { block: true, reason: "Dangerous command", terminate: true };
    }
  }

  if (isToolCallEventType("read", event)) {
    // event.input is { path: string; offset?: number; limit?: number }
    console.log(`Reading: ${event.input.path}`);
  }
});
```

#### 自定义工具输入的类型

自定义工具应导出自己的输入类型:

```typescript
// my-tool.ts
import { type Static, Type } from "typebox";

export const myToolSchema = Type.Object({ action: Type.String() });
export type MyToolInput = Static<typeof myToolSchema>;
```

用显式类型参数调用 `isToolCallEventType`:

```typescript
import { isToolCallEventType } from "@earendil-works/pi-coding-agent";
import type { MyToolInput } from "./my-tool.ts";

pi.on("tool_call", (event) => {
  if (isToolCallEventType<"my_tool", MyToolInput>("my_tool", event)) {
    event.input.action;  // typed
  }
});
```

#### tool_result

工具执行完成之后、`tool_execution_end` 与最终的工具结果消息事件发出之前触发。**可以修改结果。**

并行工具模式下,`tool_result` 和 `tool_execution_end` 可能按工具完成顺序交错,而最终的 `toolResult` 消息事件仍稍后按助手源顺序发出。

`tool_result` 处理器像中间件一样串联:
- 处理器按扩展加载顺序运行
- 每个处理器看到前面的处理器改动后的最新结果
- 处理器可以返回部分补丁(`content`、`details`、`structuredContent`、`isError` 或 `usage`);省略的字段保留当前值
- 替换了 `content` 却没返回 `structuredContent` 会丢掉结构化内容,因为它可能已不再匹配

处理器内部的嵌套异步工作用 `ctx.signal`。这让 Esc 能取消模型调用、`fetch()` 以及扩展启动的其他可中止操作。

```typescript
import { isBashToolResult } from "@earendil-works/pi-coding-agent";

pi.on("tool_result", async (event, ctx) => {
  // event.toolName, event.toolCallId, event.input, event.parentToolCallId
  // event.content, event.details, event.structuredContent, event.isError, event.usage

  if (isBashToolResult(event)) {
    // event.details is typed as BashToolDetails
  }

  const response = await fetch("https://example.com/summarize", {
    method: "POST",
    body: JSON.stringify({ content: event.content }),
    signal: ctx.signal,
  });

  // Modify result:
  return { content: [...], details: {...}, isError: false, usage: nestedModelUsage };
});
```

<a id="user-bash-events"></a>

### 用户 Bash 事件

#### user_bash

用户执行 `!` 或 `!!` 命令时触发。**可以拦截。**

```typescript
import { createLocalBashOperations } from "@earendil-works/pi-coding-agent";

pi.on("user_bash", (event, ctx) => {
  // event.command - the bash command
  // event.excludeFromContext - true if !! prefix
  // event.cwd - working directory

  // Option 1: Provide custom operations (e.g., SSH)
  return { operations: remoteBashOps };

  // Option 2: Wrap pi's built-in local bash backend
  const local = createLocalBashOperations();
  return {
    operations: {
      exec(command, cwd, options) {
        return local.exec(`source ~/.profile\n${command}`, cwd, options);
      }
    }
  };

  // Option 3: Full replacement - return result directly
  return { result: { output: "...", exitCode: 0, cancelled: false, truncated: false } };
});
```

返回 `undefined` 就交给下一个处理器;没有处理器处理时才本地执行。有效的结果会停止传播:`operations` 通过给定的后端执行命令,而 `result` 只记录已完成的命令、不再执行。

<a id="input-events"></a>

### 输入事件

#### input

收到用户输入时触发,时机在检查扩展命令之后、技能和模板展开之前。事件看到的是原始输入文本,所以 `/skill:foo` 和 `/template` 尚未展开。

**处理顺序:**
1. 先检查扩展命令(`/cmd`)— 找到时运行处理器,并跳过 input 事件。来自 `pi.sendUserMessage()` 的消息只在 `expandPromptTemplates: true` 时才检查。
2. 触发 `input` 事件 — 可以拦截、转换或处理
3. 未被处理时:技能命令(`/skill:name`)展开为技能内容
4. 未被处理时:提示模板(`/template`)展开为模板内容
5. 开始代理处理(`before_agent_start` 等)

```typescript
pi.on("input", async (event, ctx) => {
  // event.text - raw input (before skill/template expansion)
  // event.images - attached images, if any
  // event.source - "interactive" (typed), "rpc" (API), or "extension" (via sendUserMessage)
  // event.streamingBehavior - "steer" | "followUp" | undefined
  //   undefined when idle, "steer" for mid-stream interrupts,
  //   "followUp" for messages queued until the agent finishes

  // Transform: rewrite input before expansion
  if (event.text.startsWith("?quick "))
    return { action: "transform", text: `Respond briefly: ${event.text.slice(7)}` };

  // Handle: respond without LLM (extension shows its own feedback)
  if (event.text === "ping") {
    ctx.ui.notify("pong", "info");
    return { action: "handled" };
  }

  // Route by source: skip processing for extension-injected messages
  if (event.source === "extension") return { action: "continue" };

  // Intercept skill commands before expansion
  if (event.text.startsWith("/skill:")) {
    // Could transform, block, or let pass through
  }

  return { action: "continue" };  // Default: pass through to expansion
});
```

**结果:**
- `continue` — 原样传递(处理器不返回任何值时的默认行为)
- `transform` — 修改文本/图像,然后继续展开
- `handled` — 完全跳过代理(第一个返回它的处理器获胜)

转换在多个处理器之间串联。支持 `streamingBehavior` 的路由见 [input-transform.ts](../../examples/extensions/input-transform.ts) 和 [input-transform-streaming.ts](../../examples/extensions/input-transform-streaming.ts)。

<a id="use-extension-context"></a>

## ExtensionContext

所有处理器都收到 `ctx: ExtensionContext`。工具的 `execute()` 收到 `ExtensionToolContext`,它额外提供 `ctx.tools` 和 `ctx.executeTool()`(见[调用其他工具](#calling-other-tools))。命令处理器收到 [`ExtensionCommandContext`](#extensioncommandcontext)。

### ctx.ui

用于用户交互的 UI 方法。完整细节见[自定义 UI](#custom-ui)。

### ctx.mode

当前的运行模式:`"tui"`、`"rpc"`、`"json"` 或 `"print"`。用 `ctx.mode === "tui"` 守卫只限终端的功能,例如 `custom()`、组件工厂、终端输入和直接的 TUI 渲染。

### ctx.hasUI

TUI 和 RPC 模式下为 `true`。print 模式(`-p`)和 JSON 模式下为 `false`。用它守卫对话框方法(`select`、`confirm`、`input`、`editor`),以及在 TUI 和 RPC 模式都工作的发出即忘方法(`notify`、`setStatus`、`setWidget`、`setTitle`、`setEditorText`)。RPC 模式下,某些只限 TUI 的方法是空操作或返回默认值(见 [RPC 扩展 UI](rpc-extension-ui.md))。

### ctx.cwd

当前工作目录。

构造项目内配置路径时用 `CONFIG_DIR_NAME`,不要硬编码 `.pi`。换牌发行版可以用不同的配置目录名。

```typescript
import { CONFIG_DIR_NAME, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";

export default function (pi: ExtensionAPI) {
  pi.on("session_start", (_event, ctx) => {
    const projectConfigPath = join(ctx.cwd, CONFIG_DIR_NAME, "my-extension.json");
    // ...
  });
}
```

### ctx.isProjectTrusted()

返回当前会话上下文中项目内的信任是否生效。它包含临时信任决定和 CLI 的信任覆盖,不只是全局信任存储中保存的决定。

在读取只应对受信任项目生效的项目内扩展配置之前用它。

### ctx.sessionManager

对会话状态的只读访问:`getCwd()`、`getSessionDir()`、`getSessionId()`、`getSessionFile()`、`getSessionName()`、`getHeader()`、`getEntries()`、`getEntry()`、`getBranch()`、`getTree()`、`getLeafId()`、`getLeafEntry()`、`getLabel()`、`buildContextEntries()` 和 `buildSessionProjection()`。条目类型见[会话格式](session-format.md)。

对 `tool_call`,这份状态在处理器运行前已同步到当前的助手消息。并行工具执行模式下,它仍不保证包含同一助手消息里同级工具的结果。

```typescript
ctx.sessionManager.getEntries()             // All entries
ctx.sessionManager.getBranch()              // Current branch
ctx.sessionManager.buildContextEntries()    // Active branch entries with compaction applied
ctx.sessionManager.getLeafId()              // Current leaf entry ID
```

### ctx.modelRegistry / ctx.model / ctx.thinkingLevel / ctx.scopedModels

访问模型、提供商和已解析的凭据。`ctx.modelRegistry.getProvider(id)` 返回生效的 pi-ai 提供商,而 `getProviderAuth(id)` 解析它当前的 API key、请求头、base URL 和提供商范围内的环境变量,不需要先加载模型。`ctx.model` 是活动模型,`ctx.thinkingLevel` 是它当前生效的思考等级。

`ctx.scopedModels` 是限定到当前会话的模型的只读列表 — 与 `/scoped-models` 命令展示的同一集合。它在会话开始时从 `--models` CLI 标志和 `enabledModels` 设置解析得到(用 minimatch 对可用模型目录匹配 `provider/modelId` 或裸 `modelId`)。没有配置限定时它为空,意味着所有可用模型都可用。每项是 `{ model, thinkingLevel? }`,其中只有模式钉住了等级时才设 `thinkingLevel`(例如 `anthropic/*:high`)。用它来填充与内置选择器一致的模型选择列表,而不是通过 `ctx.modelRegistry.getAvailable()` 枚举整个模型目录。

#### 流式调用模型

提供商中立的可选项(如 `reasoning`)用 `ctx.modelRegistry.streamSimple(model, context, options)`;要等待最终助手消息并带 API 专属可选项时用 `complete(model, context, options)`。两者都用已配置的提供商并解析凭据,包括通过 `pi.registerProvider()` 注册的提供商。用它们而不是 `pi-ai/compat` 的流式函数,后者看不到扩展的提供商注册。

`streamSimple()` 返回一个 `AssistantMessageEventStream`。迭代它得到响应事件,`.result()` 等待最终消息。启动阶段的失败产生错误事件和错误结果。

对非聊天模型,`findOfType()`、`getModelsOfType()`、`getAvailableOfType()` 和 `getModelOfType()` 查找图像模型和决策模型(类型 `"classifier"`),`classify()` 和 `generateImages()` 会调用它们。见[使用决策模型](models.md)和[使用图像模型](models.md)。

### ctx.signal

当前代理的中止信号,没有活动的代理解轮次时为 `undefined`。

扩展处理器启动的可中止的嵌套工作用它,例如:
- `fetch(..., { signal: ctx.signal })`
- 接受 `signal` 的模型调用
- 接受 `AbortSignal` 的文件或进程辅助函数

`ctx.signal` 在活动轮次的事件中通常有定义,例如 `tool_call`、`tool_result`、`message_update` 和 `turn_end`。
在空闲或非轮次的上下文中通常是 `undefined`,例如会话事件、扩展命令,以及 Pi 空闲时触发的快捷键。

```typescript
pi.on("tool_result", async (event, ctx) => {
  const response = await fetch("https://example.com/api", {
    method: "POST",
    body: JSON.stringify(event),
    signal: ctx.signal,
  });

  const data = await response.json();
  return { details: data };
});
```

### ctx.isIdle() / ctx.abort() / ctx.hasPendingMessages()

控制流辅助函数。Pi 在处理代理运行、自动重试、自动压缩重试或排队的续跑期间,`ctx.isIdle()` 为 false。

### ctx.shutdown()

请求 pi 优雅关闭。

- **交互模式:** 推迟到代理空闲(处理完所有排队的引导和跟进消息之后)。
- **RPC 模式:** 会话空闲且没有正在处理的命令时立即执行。否则推迟到当前命令结束(包括它的响应)或活动运行落定。(扩展启动的压缩正在运行时发出的请求,会等到下一条命令或下次运行结束。)
- **print 模式:** 空操作。所有提示词处理完后进程自动退出。

退出前向所有扩展发出 `session_shutdown` 事件。在所有上下文都可用(事件处理器、工具、命令、快捷键)。

```typescript
pi.on("tool_call", (event, ctx) => {
  if (isFatal(event.input)) {
    ctx.shutdown();
  }
});
```

### ctx.getContextUsage()

返回活动模型当前的上下文用量。有最后一条助手的用量时用它,否则估算尾部消息的 token。

```typescript
const usage = ctx.getContextUsage();
if (usage?.tokens != null && usage.tokens > 100_000) {
  // ...
}
```

### ctx.compact()

触发压缩,不等它完成。用 `onComplete` 和 `onError` 做后续动作。

```typescript
ctx.compact({
  customInstructions: "Focus on recent changes",
  onComplete: (result) => {
    ctx.ui.notify("Compaction completed", "info");
  },
  onError: (error) => {
    ctx.ui.notify(`Compaction failed: ${error.message}`, "error");
  },
});
```

### ctx.getSystemPrompt()

返回 Pi 当前的系统提示字符串。

- 在 `before_agent_start` 期间,它反映当前轮次到此为止的链式系统提示改动。
- 不包含更晚的 `context` 消息修改。
- 不包含 `before_provider_request` 的载荷重写。
- 比你的扩展更晚加载的扩展运行之后,仍可能改变最终发出的内容。

```typescript
pi.on("before_agent_start", (event, ctx) => {
  const prompt = ctx.getSystemPrompt();
  console.log(`System prompt length: ${prompt.length}`);
});
```

## ExtensionCommandContext

命令处理器收到 `ExtensionCommandContext`,它在 `ExtensionContext` 之上扩展了会话控制方法。这些只在命令中可用,因为从事件处理器调用它们可能死锁。

### ctx.getSystemPromptOptions()

返回 Pi 当前用来构建系统提示词的基础输入。

```typescript
const options = ctx.getSystemPromptOptions();
const contextPaths = options.contextFiles?.map((file) => file.path) ?? [];
```

它的形状和可变性与 `before_agent_start` 的 `event.systemPromptOptions` 相同:自定义或强制的提示词、活动工具、工具片段、每个工具和自定义的规则、自定义段落、追加的提示文本、cwd、已加载的上下文文件、已加载的技能。它可能包含完整的上下文文件内容,所以把它当作敏感的扩展本地数据,避免通过命令列表、日志或自动完成元数据暴露它。

它报告的是当前的基础提示输入。不包含每个轮次的 `before_agent_start` 链式系统提示改动、更晚的 `context` 事件消息修改,以及 `before_provider_request` 的载荷重写。

### ctx.waitForIdle()

等代理完全落定,包括自动重试、自动压缩重试和排队的续跑:

```typescript
pi.registerCommand("my-cmd", {
  handler: async (args, ctx) => {
    await ctx.waitForIdle();
    // Agent is now idle, safe to modify session
  },
});
```

### ctx.newSession(options?)

创建新会话:

```typescript
const parentSession = ctx.sessionManager.getSessionFile();
const kickoff = "Continue in the replacement session";

const result = await ctx.newSession({
  parentSession,
  setup: async (sm) => {
    sm.appendMessage({
      role: "user",
      content: [{ type: "text", text: "Context from previous session..." }],
      timestamp: Date.now(),
    });
  },
  withSession: async (ctx) => {
    // Use only the replacement-session ctx here.
    await ctx.sendUserMessage(kickoff);
  },
});

if (result.cancelled) {
  // An extension cancelled the new session
}
```

可选项:
- `parentSession`:记录在新会话头部中的父会话文件
- `setup`:在 `withSession` 运行之前修改新会话的 `SessionManager`
- `withSession`:针对全新的替换会话上下文运行切换后的工作。不要使用捕获到的旧 `pi` 或命令 `ctx`;见[会话替换的生命周期与陷阱](#session-replacement-lifecycle-and-footguns)。

### ctx.fork(entryId, options?)

从指定条目分叉,创建新的会话文件:

```typescript
const result = await ctx.fork("entry-id-123", {
  withSession: async (ctx) => {
    // Use only the replacement-session ctx here.
    ctx.ui.notify("Now in the forked session", "info");
  },
});
if (result.cancelled) {
  // An extension cancelled the fork
}

const cloneResult = await ctx.fork("entry-id-456", { position: "at" });
if (cloneResult.cancelled) {
  // An extension cancelled the clone
}
```

可选项:
- `position`: `"before"`(默认)在选定的用户消息之前分叉,并把那条提示词恢复到编辑器中
- `position`: `"at"` 复制穿过选定条目的活动路径,不恢复编辑器文本
- `withSession`:针对全新的替换会话上下文运行切换后的工作。不要使用捕获到的旧 `pi` 或命令 `ctx`;见[会话替换的生命周期与陷阱](#session-replacement-lifecycle-and-footguns)。

### ctx.navigateTree(targetId, options?)

导航到会话树中的另一个位置。当代理回复、手动或自动压缩,或另一次树导航正在进行时会拒绝,即使 `summarize: false` 也一样。这些冲突保持活动分支不变并让 promise 被拒绝,而不是返回 `{ cancelled: true }`。等活动操作结束(例如在命令处理器里 `await ctx.waitForIdle()`)后重试。以下情况它也会拒绝:`summarize` 已设置但没有可用模型,或目标条目不存在:

```typescript
const result = await ctx.navigateTree("entry-id-456", {
  summarize: true,
  customInstructions: "Focus on error handling changes",
  replaceInstructions: false, // true = replace default prompt entirely
  label: "review-checkpoint",
});
```

可选项:
- `summarize`:是否为被放弃的分支生成摘要
- `customInstructions`:给总结器的自定义指令
- `replaceInstructions`:为 true 时,`customInstructions` 替换默认提示词而不是追加到它后面
- `label`:附加到分支摘要条目的标签(不总结时为目标条目)

### ctx.switchSession(sessionPath, options?)

切换到另一个会话文件:

```typescript
const result = await ctx.switchSession("/path/to/session.jsonl", {
  withSession: async (ctx) => {
    await ctx.sendUserMessage("Resume work in the replacement session");
  },
});
if (result.cancelled) {
  // An extension cancelled the switch via session_before_switch
}
```

可选项:
- `withSession`:针对全新的替换会话上下文运行切换后的工作。不要使用捕获到的旧 `pi` 或命令 `ctx`;见[会话替换的生命周期与陷阱](#session-replacement-lifecycle-and-footguns)。

要发现可用的会话,用静态方法 `SessionManager.list()` 或 `SessionManager.listAll()`:

```typescript
import { SessionManager } from "@earendil-works/pi-coding-agent";

pi.registerCommand("switch", {
  description: "Switch to another session",
  handler: async (args, ctx) => {
    const sessions = await SessionManager.list(ctx.cwd);
    if (sessions.length === 0) return;
    const choice = await ctx.ui.select(
      "Pick session:",
      sessions.map((s) => s.path),
    );
    if (choice) {
      await ctx.switchSession(choice, {
        withSession: async (ctx) => {
          ctx.ui.notify("Switched session", "info");
        },
      });
    }
  },
});
```

<a id="session-replacement-lifecycle-and-footguns"></a>

### 会话替换的生命周期与陷阱

`withSession` 收到一个新的 `ReplacedSessionContext`,它在 `ExtensionCommandContext` 之上扩展了绑定到替换会话的异步 `sendMessage()` 和 `sendUserMessage()` 辅助方法。

生命周期与陷阱:
- `withSession` 只在旧会话发出 `session_shutdown`、旧运行时被拆除、替换会话被重新绑定,且新的扩展实例已经收到 `session_start` 之后运行。
- 回调仍在原来的闭包中执行,不在新的扩展实例内。也就是说你的旧扩展实例可能在 `withSession` 开始之前就已经跑完了关闭清理。
- 捕获到的旧 `pi`、旧命令 `ctx` 这类绑定会话的对象在替换后已过期,使用它们会抛错。绑定会话的工作只用传给 `withSession` 的 `ctx`。
- 之前提取出的原始对象仍由你自己负责。例如你在替换前捕获了 `const sm = ctx.sessionManager`,那么 `sm` 仍是旧的 `SessionManager` 对象,不要在替换后继续用它。
- `withSession` 里的代码应假定任何被你的 `session_shutdown` 处理器作废的状态都已消失。只捕获能干净地挺过关闭的普通数据,例如字符串、id 和序列化后的配置。

安全写法:

```typescript
pi.registerCommand("handoff", {
  handler: async (_args, ctx) => {
    const kickoff = "Continue from the replacement session";
    await ctx.newSession({
      withSession: async (ctx) => {
        await ctx.sendUserMessage(kickoff);
      },
    });
  },
});
```

不安全写法:

```typescript
pi.registerCommand("handoff", {
  handler: async (_args, ctx) => {
    const oldSessionManager = ctx.sessionManager;
    await ctx.newSession({
      withSession: async (_ctx) => {
        // stale old objects: do not do this
        oldSessionManager.getSessionFile();
        pi.sendUserMessage("wrong");
      },
    });
  },
});
```

### ctx.reload()

运行与 `/reload` 相同的重载流程。

```typescript
pi.registerCommand("reload-runtime", {
  description: "Reload extensions, skills, prompts, themes, and context files",
  handler: async (_args, ctx) => {
    await ctx.reload();
    return;
  },
});
```

重要行为:
- `await ctx.reload()` 为当前的扩展运行时发出 `session_shutdown`
- 随后它重载资源,并以 `reason: "reload"` 发出 `session_start`,以 reason `"reload"` 发出 `resources_discover`
- 正在运行的命令处理器仍在旧的调用帧中继续
- `await ctx.reload()` 之后的代码仍从重载前的版本运行
- `await ctx.reload()` 之后的代码不能假定旧的扩展内存状态仍然有效
- 处理器返回后,后续的命令/事件/工具调用使用新的扩展版本

要得到可预测的行为,把 reload 当作该处理器的终点(`await ctx.reload(); return;`)。

工具运行在 `ExtensionToolContext` 中,不是 `ExtensionCommandContext`,所以它们不能调用 `ctx.reload()`,而且代理运行时 Pi 也无法重载。要让 LLM 触发重载,让工具记录这个请求,并在 `agent_settled` 里运行该命令 — 那里处理器发送的消息会在所有 settled 处理器结束后被处理:

```typescript
let reloadRequested = false;

pi.registerTool({
  name: "reload_runtime",
  label: "Reload Runtime",
  description: "Reload extensions, skills, prompts, themes, and context files",
  parameters: Type.Object({}),
  async execute() {
    reloadRequested = true;
    return {
      content: [{ type: "text", text: "Reload requested. Pi reloads after this response." }],
      details: {},
      terminate: true,
    };
  },
});

pi.on("agent_settled", () => {
  if (!reloadRequested) return;
  reloadRequested = false;
  pi.sendUserMessage("/reload-runtime", { expandPromptTemplates: true });
});
```

`expandPromptTemplates: true` 把这段文本当作命令派发。没有它,或用 `deliverAs` 排队时,文本作为普通用户消息到达模型。见 [reload-runtime.ts](../../examples/extensions/reload-runtime.ts)。

<a id="extensionapi-methods"></a>

## ExtensionAPI 方法

### pi.on(event, handler)

订阅事件。返回一个取消订阅函数,只移除那一次注册。事件类型和返回值见[事件](#events)。

```typescript
const unsubscribe = pi.on("agent_end", async (event) => {
  unsubscribe();
  await updateIntegration(event.messages);
});
```

处理器按扩展的加载顺序、再按每个扩展内的注册顺序运行。增删处理器不影响已经在进行中的派发。

### pi.registerTool(definition)

注册一个 LLM 可调用的自定义工具。完整细节见[自定义工具](#custom-tools)。

`pi.registerTool()` 在扩展加载期间和启动之后都能用。你可以在 `session_start`、命令处理器或其他事件处理器里调用它。新工具在同一会话中立即刷新,所以它们会出现在 `pi.getAllTools()` 中,不需要 `/reload`。注册工具即激活它,除非它设置了 `defaultActive: false`,或设置了 `direct`、`model-only` 之外的[暴露方式](#tool-exposure)。

用 `pi.setActiveTools()` 在运行时启用或停用工具(包括动态添加的工具)。

用 `promptSnippet` 让自定义工具在默认系统提示词的 `<tools>` 段落里有一行条目,用 `promptGuidelines` 在该工具活动时把工具专属的要点追加到它的 `<rules>` 段落。

**注意:** `promptGuidelines` 的要点是平铺追加到 `<rules>` 段落的,不带工具名前缀。每条准则都必须写出它指的工具名 — 避免"Use this tool when..."这类写法,因为 LLM 无法判断"this"是哪个工具。写成 "Use my_tool when..."。

完整示例见 [dynamic-tools.ts](../../examples/extensions/dynamic-tools.ts)。

```typescript
import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";

pi.registerTool({
  name: "my_tool",
  label: "My Tool",
  description: "What this tool does",
  promptSnippet: "Summarize or transform text according to action",
  promptGuidelines: ["Use my_tool when the user asks to summarize previously generated text."],
  parameters: Type.Object({
    action: StringEnum(["list", "add"] as const),
    text: Type.Optional(Type.String()),
  }),

  async execute(toolCallId, params, signal, onUpdate, ctx) {
    // Stream progress; partial results also need details
    onUpdate?.({ content: [{ type: "text", text: "Working..." }], details: { result: "pending" } });

    return {
      content: [{ type: "text", text: "Done" }],
      details: { result: "..." },
    };
  },

  // Optional: Custom rendering
  renderCall(args, theme, context) { ... },
  renderResult(result, options, theme, context) { ... },
});
```

### pi.sendMessage(message, options?)

向会话注入一条自定义消息。自定义消息参与 LLM 上下文。需要持久、只在 TUI 显示、不发给 LLM 的内容,用 [`pi.appendEntry()`](#piappendentrycustomtype-data) 配 [`pi.registerEntryRenderer()`](#piregisterentryrenderercustomtype-renderer)。

```typescript
pi.sendMessage({
  customType: "my-extension",
  content: "Message text",
  display: true,
  details: { ... },
}, {
  triggerTurn: true,
  deliverAs: "steer",
});
```

**可选项:**
- `deliverAs` — 投递方式:
  - `"steer"`(默认)— 流式输出期间把消息排队。在当前助手轮次执行完工具调用之后、下一次 LLM 调用之前投递。
  - `"followUp"` — 等代理结束。只在代理没有更多工具调用时投递。
  - `"nextTurn"` — 为下一条用户提示词排队。不打断,也不触发任何事。
- `triggerTurn: true` — 代理空闲时立即触发一次 LLM 回复。只适用于 `"steer"` 和 `"followUp"`(对 `"nextTurn"` 忽略)。没有它时,空闲会话存下这条消息而不启动轮次。
- 流式输出期间 `triggerTurn: false` — 消息既不被引导也不作为跟进排队;它在当前轮次结束后追加。

### pi.sendUserMessage(content, options?)

向代理发送一条用户消息。与发送自定义消息的 `sendMessage()` 不同,它发送真正的用户消息,看起来就像用户输入的。它会启动或排队一个轮次,除非某个 `input` 处理器处理了它,或在 `expandPromptTemplates: true` 时运行了一个扩展命令。

```typescript
// Simple text message
pi.sendUserMessage("What is 2+2?");

// With content array (text + images)
pi.sendUserMessage([
  { type: "text", text: "Describe this image:" },
  { type: "image", data: "...", mimeType: "image/png" },
]);

// During streaming - must specify delivery mode
pi.sendUserMessage("Focus on error handling", { deliverAs: "steer" });
pi.sendUserMessage("And then summarize", { deliverAs: "followUp" });

// Opt in to extension command dispatch and skill/prompt template expansion
pi.sendUserMessage("/review src/index.ts", { expandPromptTemplates: true });
```

**可选项:**
- `deliverAs` — 代理正在流式输出时必需:
  - `"steer"` — 排队该消息,在当前助手轮次执行完工具调用后投递
  - `"followUp"` — 等代理跑完所有工具
- `expandPromptTemplates` — 派发扩展命令,并展开技能命令和提示模板。默认 `false`。

不在流式输出时,消息立即发送并触发新轮次。在流式输出中且没有 `deliverAs` 时,消息被拒绝,Pi 报告一个扩展错误。

完整示例见 [send-user-message.ts](../../examples/extensions/send-user-message.ts)。

### pi.appendEntry(customType, data?)

持久化扩展数据。自定义条目**不**参与 LLM 上下文。在交互模式下,配合 `pi.registerEntryRenderer()` 时它们也能在对话记录中渲染。

```typescript
pi.appendEntry("my-state", { count: 42 });
pi.appendEntry("status-card", { title: "Indexed files", count: 17 });

// Restore on reload
pi.on("session_start", async (_event, ctx) => {
  for (const entry of ctx.sessionManager.getEntries()) {
    if (entry.type === "custom" && entry.customType === "my-state") {
      // Reconstruct from entry.data
    }
  }
});
```

### pi.appendUsage(record)

记录会话自身消息不承载的模型用量,例如在自己的会话中运行的子代理。用量条目不参与 LLM 上下文,也不显示在对话记录里,但底栏的成本、会话统计和 `/session` 里的每模型细分都会计入它们。`kind` 说明来源,`note` 可选地加以限定。

```typescript
// After a subagent run, with `message` the child session's final assistant message
pi.appendUsage({
  kind: "subagent",
  provider: message.provider,
  model: message.model,
  usage: message.usage,
  note: "explorer",
});
```

存储格式见 [UsageEntry](session-format.md)。

### pi.setSessionName(name)

设置会话显示名(在会话选择器中替代第一条消息显示)。

```typescript
pi.setSessionName("Refactor auth module");
```

### pi.getSessionName()

获取当前会话名(若已设置)。

```typescript
const name = pi.getSessionName();
if (name) {
  console.log(`Session: ${name}`);
}
```

### pi.setLabel(entryId, label)

在条目上设置或清除标签。标签是用户定义的标记,用于书签和导航(显示在 `/tree` 选择器中)。

```typescript
// Set a label
pi.setLabel(entryId, "checkpoint-before-refactor");

// Clear a label
pi.setLabel(entryId, undefined);

// Read labels via sessionManager
const label = ctx.sessionManager.getLabel(entryId);
```

标签持久保存在会话中,并跨重启保留。用它们标记对话树中的重要位置(轮次、检查点)。

### pi.registerCommand(name, options)

注册一个命令。

多个扩展注册同一个命令名时,Pi 全部保留,并按加载顺序分配数字调用后缀,例如 `/review:1` 和 `/review:2`。

```typescript
pi.registerCommand("stats", {
  description: "Show session statistics",
  handler: async (args, ctx) => {
    const count = ctx.sessionManager.getEntries().length;
    ctx.ui.notify(`${count} entries`, "info");
  }
});
```

可选:为 `/command ...` 添加参数自动完成。`getArgumentCompletions` 也可以返回 `Promise`:

```typescript
import type { AutocompleteItem } from "@earendil-works/pi-tui";

pi.registerCommand("deploy", {
  description: "Deploy to an environment",
  getArgumentCompletions: (prefix: string): AutocompleteItem[] | null => {
    const envs = ["dev", "staging", "prod"];
    const items = envs.map((e) => ({ value: e, label: e }));
    const filtered = items.filter((i) => i.value.startsWith(prefix));
    return filtered.length > 0 ? filtered : null;
  },
  handler: async (args, ctx) => {
    ctx.ui.notify(`Deploying: ${args}`, "info");
  },
});
```

### pi.getCommands()

获取当前会话中可通过 `prompt` 调用的斜杠命令。包括扩展命令、提示模板和技能命令。
列表顺序与 RPC 的 `get_commands` 一致:先扩展,再模板,最后技能。技能命令名为 `skill:<name>`。

```typescript
const commands = pi.getCommands();
const bySource = commands.filter((command) => command.source === "extension");
const userScoped = commands.filter((command) => command.sourceInfo.scope === "user");
```

每一项的形状:

```typescript
{
  name: string; // Invokable command name without the leading slash. May be suffixed like "review:1"
  description?: string;
  source: "extension" | "prompt" | "skill";
  sourceInfo: {
    path: string;
    source: string;
    scope: "user" | "project" | "temporary";
    origin: "package" | "top-level";
    baseDir?: string;
  };
}
```

把 `sourceInfo` 当作权威的来源字段。不要从命令名或临时的路径解析推断归属。

内置的交互命令(如 `/model`、`/settings`)不包含在这里。它们只在交互模式处理,通过 `prompt` 发送不会执行。

### pi.registerMessageRenderer(customType, renderer)

为你的 `customType` 的自定义消息注册自定义 TUI 渲染器。自定义消息由 `pi.sendMessage()` 创建,并参与 LLM 上下文。见[自定义 UI](#custom-ui)。

### pi.registerMarkdownTransformer(transformer, options?)

在 Pi 于交互模式渲染 Markdown 之前注册一个转换器。转换器按扩展加载顺序运行,每个转换器收到前一个转换器返回的 Markdown。链跑完后,Pi 用它内置的渲染器渲染转换后的内容。

默认情况下转换器作用于普通的用户文本、助手文本和思考块。`options.messageTypes` 改为列出它作用的界面:

| `messageType` | 界面 |
|---------------|---------|
| `"user"`、`"assistant"`、`"assistant-thinking"` | 对话记录中的消息(默认) |
| `"custom"` | 来自 `pi.sendMessage()`、没有注册消息渲染器的自定义消息,以及展开的技能块(它们的内容,不含 Pi 的头部) |
| `"summary"` | 展开的分支摘要和压缩摘要(摘要本身,不含 Pi 的头部) |
| `"changelog"` | Pi 的更新日志(启动时的 "What's New" 与 `/changelog`)、启动时的 "Extension Updates" 通知,以及 "Update Available" 通知的发布说明 |

转换器收到 Markdown 字符串和一个上下文,包含:

- `messageType` — 上面某个界面
- `isStreaming` — 助手部分更新时为 `true`,否则为 `false`
- `availableWidth` — 转换后的 Markdown 内容可用的终端列数(精确值)
- `messageId`、`timestamp` — 从持久会话条目渲染时的会话条目 ID 和 ISO 时间戳;实时消息与通知为 `undefined`

返回转换后的 Markdown:

```typescript
pi.registerMarkdownTransformer((markdown, { messageType, isStreaming }) => {
  if (isStreaming || messageType === "assistant-thinking") return markdown;
  return markdown.replaceAll("-->", "→");
});

// Show :warning: shortcodes in changelogs as a symbol.
pi.registerMarkdownTransformer((markdown) => markdown.replaceAll(":warning:", "⚠"), {
  messageTypes: ["changelog"],
});
```

转换器抛错时,Pi 保留到此为止产出的 Markdown,并继续下一个转换器。这个钩子只影响显示:原始消息在会话和模型上下文中保持不变。它对新消息、助手流式更新、恢复的会话消息以及终端宽度变化都运行,所以转换器应保持同步且开销小。一个扩展只有一个转换器;再次注册会替换它。

### pi.registerEntryRenderer(customType, renderer)

为你的 `customType` 的自定义条目注册自定义 TUI 渲染器。自定义条目由 `pi.appendEntry()` 创建,不参与 LLM 上下文。

```typescript
import { Box, Text } from "@earendil-works/pi-tui";

pi.registerEntryRenderer("status-card", (entry, { expanded }, theme) => {
  const data = entry.data as { title: string; count: number };
  const box = new Box(1, 1, (text) => theme.bg("customMessageBg", text));
  box.addChild(new Text(`${theme.bold(data.title)}: ${data.count}`));
  if (expanded) {
    box.addChild(new Text(theme.fg("dim", JSON.stringify(data, null, 2))));
  }
  return box;
});

pi.appendEntry("status-card", { title: "Indexed files", count: 17 });
```

### pi.registerShortcut(shortcut, options)

注册键盘快捷键。快捷键格式和内置键绑定见[键绑定](keybindings.md)。

```typescript
pi.registerShortcut("ctrl+shift+p", {
  description: "Toggle plan mode",
  handler: async (ctx) => {
    ctx.ui.notify("Toggled!");
  },
});
```

### pi.registerFlag(name, options)

注册一个 CLI 标志。

```typescript
pi.registerFlag("plan", {
  description: "Start in plan mode",
  type: "boolean",
  default: false,
});

// Check the value after loading; in the factory, getFlag() returns the default
pi.on("session_start", () => {
  if (pi.getFlag("plan")) {
    // Plan mode enabled
  }
});
```

### pi.exec(command, args, options?)

不经 shell 执行一条命令。

```typescript
const result = await pi.exec("git", ["status"], { signal, timeout: 5000 });
// result.stdout, result.stderr, result.code, result.killed, result.truncated
```

可选项:`signal` 和 `timeout` 终止命令,`cwd` 设置工作目录,`maxBuffer` 限制 stdout 与 stderr 之和(默认 256 MiB)。输出超过 `maxBuffer` 时,pi 终止命令,返回直到上限的输出,并带 `truncated: true`、`killed: true` 和非零的 `code`。只要 pi 终止了命令,`killed` 都为 true:超时、中止或 `maxBuffer`。忽略 SIGTERM 的命令在 5 秒后收到 SIGKILL。被信号终止的命令(不论由谁终止)像 shell 一样报告 128 + 信号编号作为 `code`:SIGTERM 为 143,SIGKILL 为 137。

### pi.getActiveTools() / pi.getAllTools() / pi.setActiveTools(names)

管理活动工具。内置工具和动态注册的工具都适用。`pi.getActiveTools()` 以 `string[]` 返回活动工具名;`pi.getAllTools()` 返回所有已配置工具的元数据。

```typescript
const active = pi.getActiveTools(); // ["read", "bash", ...]
const all = pi.getAllTools();
// all = [{
//   name: "read",
//   description: "Read file contents...",
//   parameters: ...,
//   promptGuidelines: ["Use read to examine files instead of cat or sed."],
//   exposure: "direct",
//   sourceInfo: { path: "builtin:read", source: "builtin", scope: "temporary", origin: "top-level" }
// }, ...]
// Tools shipped with Pi: core tools and tools from built-in extensions such as builtin:mcp
const shippedTools = all.filter((t) => t.sourceInfo.source === "builtin");
// Tools from installed or local extensions
const extensionTools = all.filter((t) => t.sourceInfo.source !== "builtin" && t.sourceInfo.source !== "sdk");
pi.setActiveTools([...new Set([...active, "my_custom_tool"])]); // Keep current tools and enable my_custom_tool
pi.setActiveTools(["read", "bash"]); // Only read and bash
```

`pi.getAllTools()` 返回 `name`、`description`、`parameters`、`promptGuidelines`、`exposure`、`sourceInfo`,以及(设置时)`outputSchema`、`namespace`、`annotations` 和 `reachesTools`。

常见的 `sourceInfo` 取值:
- Pi 自带的工具用 `source: "builtin"`:核心工具(`path: "builtin:<tool>"`)和内置扩展注册的工具,例如 `builtin:mcp`(`path: "builtin:<extension>"`)
- 通过 `createAgentSession({ customTools })` 传入的工具用 `source: "sdk"`
- 扩展注册的工具带扩展来源元数据

`pi.setActiveTools()` 忽略未知的和 `hidden` 的工具。暴露方式为 `codemode` 或 `deferred` 的工具,不论是否活动,都能被 codemode 脚本调用。

### pi.registerPendingNamespace(namespace, ready) / pi.getPendingNamespaces()

声明一个[命名空间](#tool-exposure),它的工具还在路上,例如某个仍在启动的服务器的工具。这些工具必须命名为 `<namespace.name>__<tool>`。该命名空间在 `ready` 落定前处于待定状态:工具注册完成时它兑现,或者以"它们为什么不会来"拒绝。重复声明同一个名字会替换先前的声明。`pi.getPendingNamespaces()` 以 `{ namespace, ready }` 返回待定的那些。

```typescript
const lab = { name: "lab", description: "Lab tools" };
const ready = startServer().then((tools) => {
  for (const tool of tools) pi.registerTool({ ...tool, name: `lab__${tool.name}`, exposure: "codemode", namespace: lab });
});
pi.registerPendingNamespace(lab, ready);
```

在待定的命名空间还没有自己的工具时,`codemode` 段落把它列为 `connecting`。脚本可以在这些工具注册之前就调用它们(`tools.lab__run(...)`、`tools.lab.run(...)`、`tools.Lab.Run(...)`):该调用显示为运行中,并等到这个命名空间不再是待定状态(最多一分钟),然后运行那个名字的工具,或者该命名空间中只有大小写和标点不同的那一个工具。否则它失败,并说明是这个命名空间失败了(拒绝消息)、仍在连接,还是确实没有这样的工具。`api()`、`searchTools()`、`describeTool()` 和 `describeNamespace()` 对它们点名的待定命名空间以同样方式等待;跨命名空间的搜索立即作答,并列出那些仍在连接的。MCP 扩展在连接期间未注册工具时,用待定的 `codemode` 或 `deferred` 工具声明每个服务器。

### pi.setModel(model)

为当前会话设置模型。该改动记录在会话历史中,恢复该会话时会还原,但它不改变新会话使用的已配置 `defaultProvider` 或 `defaultModel`。如果该模型的提供商没有配置凭据则返回 `false`。自定义模型的配置见[选择模型](models.md)。

```typescript
const model = ctx.modelRegistry.find("anthropic", "claude-sonnet-4-5");
if (model) {
  const success = await pi.setModel(model);
  if (!success) {
    ctx.ui.notify("No API key for this model", "error");
  }
}
```

### pi.getThinkingLevel() / pi.setThinkingLevel(level)

获取当前的思考等级。等级会被夹到模型能力范围内(非推理模型始终用 `"off"`)。变化会发出 `thinking_level_select`。

`pi.setThinkingLevel()` 改变当前会话的思考等级。该改动记录在会话历史中,恢复该会话时会还原,但它不改变新会话使用的已配置默认值。

```typescript
const current = pi.getThinkingLevel();  // "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max"
pi.setThinkingLevel("high");
```

### pi.events

扩展之间通信的共享事件总线:

```typescript
pi.events.on("my:event", (data) => { ... });
pi.events.emit("my:event", { ... });
```

### pi.registerProvider(name, config)

动态注册或覆盖一个模型提供商。适用于代理、自定义端点或团队统一的模型配置。

在扩展工厂函数中的调用会排队,等 runner 初始化后应用。那之后的调用 — 例如来自用户设置流程后的命令处理器 — 立即生效,不需要 `/reload`。

动态提供商可以实现 `refreshModels`。Pi 在模型刷新期间调用它,同步地通过该提供商发布返回的列表,并传入规范的凭据/已存目录/网络/信号上下文。是否通过带代际检查的 `context.publish({ persist: entry })` 持久化目录元数据由扩展决定;llama.cpp 这类实时服务器可以不持久化就返回模型。

`context.signal` 总是一个具体的信号,提供商回调必须把它传给阻塞 I/O。公开的 `ModelRuntime.refresh()` 和 `ModelRegistry.refresh()` 调用接受可选的信号,省略时不设上限;扩展和应用自选自己的截止时间。即使提供商忽略信号,取消也会停止等待它的一方,但要真正停掉底层工作仍需配合。

需要原生提供商鉴权、过滤、刷新或流式行为的扩展,可以从 `@earendil-works/pi-ai` 注册一个完整的 `Provider`。该提供商成为组合的基底,`models.json` 的覆盖仍叠加在它之上。

```typescript
import { createProvider, openAICompletionsApi } from "@earendil-works/pi-ai/compat";

const provider = createProvider({
  id: "local-server",
  name: "Local Server",
  baseUrl: "http://localhost:9931/v1",
  auth: {
    apiKey: {
      name: "Local server setup",
      async login(interaction) {
        return {
          type: "api_key",
          key: await interaction.prompt({ type: "secret", message: "API key" }),
        };
      },
      async resolve({ credential }) {
        return credential?.key
          ? { auth: { apiKey: credential.key }, source: "stored API key" }
          : undefined;
      },
    },
  },
  models: [],
  api: openAICompletionsApi(),
});

pi.registerProvider(provider);

// Register a new provider with custom models
pi.registerProvider("my-proxy", {
  name: "My Proxy",
  baseUrl: "https://proxy.example.com",
  apiKey: "$PROXY_API_KEY",  // env var reference
  api: "anthropic-messages",
  models: [
    {
      id: "claude-sonnet-4-20250514",
      name: "Claude 4 Sonnet (proxy)",
      reasoning: false,
      input: ["text", "image"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 200000,
      maxTokens: 16384
    }
  ]
});

// Register a live llama.cpp catalog without persisting discovered models
pi.registerProvider("llama.cpp", {
  baseUrl: "http://localhost:9931/v1",
  apiKey: "local",
  api: "openai-completions",
  async refreshModels({ signal }) {
    const response = await fetch("http://localhost:9931/v1/models", { signal });
    const { data } = (await response.json()) as { data: Array<{ id: string }> };
    return data.map(({ id }) => ({
      id,
      name: id,
      reasoning: false,
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 128000,
      maxTokens: 16384
    }));
  }
});

// Override baseUrl for an existing provider (keeps all models)
pi.registerProvider("anthropic", {
  baseUrl: "https://proxy.example.com"
});

// Register provider with OAuth support for /login
pi.registerProvider("corporate-ai", {
  baseUrl: "https://ai.corp.com",
  api: "openai-responses",
  models: [...],
  oauth: {
    name: "Corporate AI (SSO)",
    async login(callbacks) {
      // Custom OAuth flow
      callbacks.onAuth({ url: "https://sso.corp.com/..." });
      const code = await callbacks.onPrompt({ message: "Enter code:" });
      return { refresh: code, access: code, expires: Date.now() + 3600000 };
    },
    async refreshToken(credentials, signal) {
      signal.throwIfAborted();
      // Refresh logic
      return credentials;
    },
    getApiKey(credentials) {
      return credentials.access;
    }
  }
});
```

对象形式接受一个完整的 pi-ai `Provider`,包括原生的 `auth`、`getModels`、`refreshModels`、`filterModels`、`stream` 和 `streamSimple` 行为。

**旧式配置项:**
- `name` — 提供商在 UI(例如 `/login`)中的显示名。
- `baseUrl` — API 端点 URL。每个已定义的模型都需要一个,来自模型定义或提供商。
- `apiKey` — API key 字面量、环境变量插值(`$ENV_VAR` 或 `${ENV_VAR}`),或以 `!command` 开头。可选:没有它时用户用 `/login` 存 key。`$$` 转义 `$`,`$!` 转义字面的 `!` 而不触发命令执行。
- `api` — API 类型:`"anthropic-messages"`、`"openai-completions"`、`"openai-responses"` 等。
- `headers` — 请求中带上的自定义请求头。
- `authHeader` — 为 true 时自动添加 `Authorization: Bearer` 请求头。
- `models` — 模型定义数组。提供时替换该提供商现有的所有模型。模型定义可以设 `baseUrl` 来为该模型覆盖提供商端点。
- `refreshModels` — 异步的动态发现回调。它返回的模型替换扩展提供的模型。`context.stored` 包含持久化的商快照;只有在更新后的目录数据应当持久化时,才用带代际检查的 `context.publish({ persist: entry })`。用 `persist: null` 删除该快照。
- `oauth` — `/login` 支持的 OAuth 提供商配置。提供时,该提供商出现在登录菜单中。
- `streamSimple` — 非标准 API 的自定义流式实现。

高级主题(自定义流式 API、OAuth 细节、模型定义参考)见[自定义提供商](custom-provider.md)。

### pi.unregisterProvider(name)

移除之前注册的提供商及其模型。被该提供商覆盖过的内置模型会恢复。提供商没有注册过时不起作用。

和 `registerProvider` 一样,在初始加载阶段之后调用时它立即生效,所以不需要 `/reload`。

```typescript
pi.registerCommand("my-setup-teardown", {
  description: "Remove the custom proxy provider",
  handler: async (_args, _ctx) => {
    pi.unregisterProvider("my-proxy");
  },
});
```

### pi.registerVirtualModel(model) / pi.unregisterVirtualModel(provider, id)

注册一个可选择的目录条目,它把每个请求路由到一个物理模型。`ctx.model` 和会话的模型选择指的是这个虚拟模型;助手消息记录路由器选中的物理模型和思考等级。用相同的提供商和 ID 再次注册会替换该虚拟模型。见[虚拟模型](virtual-models.md)。

### pi.registerMcpServer(name, config) / pi.unregisterMcpServer(name) / pi.getMcpServers()

为当前会话注册一个 MCP 服务器。见 [MCP 服务器](#mcp-servers)。

### pi.registerToolRenderer(resolver)

决定任意工具的调用如何绘制,包括尚未注册的工具,例如恢复的会话中服务器还没连上时的 MCP 工具。解析器收到工具名和 `next()`,后者返回剩余的解析器(按扩展加载顺序)、然后是已注册工具会用的结果,所以 `next() ?? mine` 只是补位。

```typescript
pi.registerToolRenderer((toolName, next) => {
  if (!toolName.startsWith("mcp__")) return next();
  return next() ?? { renderCall: (args, theme) => new Text(theme.fg("toolTitle", toolName), 0, 0) };
});
```

### pi.getSettings()

返回生效设置的副本,已合并全局与项目设置并应用了覆盖。

<a id="persist-state"></a>
<a id="state-management"></a>

## 状态管理

有状态的扩展应把状态存在工具结果的 `details` 里,才能正确支持分支:

```typescript
export default function (pi: ExtensionAPI) {
  let items: string[] = [];

  // Reconstruct state from the active branch
  const reconstruct = (ctx: ExtensionContext) => {
    items = [];
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type === "message" && entry.message.role === "toolResult") {
        if (entry.message.toolName === "my_tool") {
          items = (entry.message.details as { items?: string[] } | undefined)?.items ?? [];
        }
      }
    }
  };
  pi.on("session_start", async (_event, ctx) => reconstruct(ctx));
  pi.on("session_tree", async (_event, ctx) => reconstruct(ctx)); // /tree changes the branch

  pi.registerTool({
    name: "my_tool",
    // ...
    async execute(toolCallId, params, signal, onUpdate, ctx) {
      items.push("new item");
      return {
        content: [{ type: "text", text: "Added" }],
        details: { items: [...items] },  // Store for reconstruction
      };
    },
  });
}
```

从 `getBranch()` 重建,而不是从每个条目:被放弃的分支代表另一段历史。不该到达模型的持久数据用 [`pi.appendEntry()`](#piappendentrycustomtype-data)。

<a id="register-tools"></a>
<a id="custom-tools"></a>

## 自定义工具

通过 `pi.registerTool()` 注册 LLM 可调用的工具。工具出现在系统提示词中,并且可以有自定义渲染。

用 `promptSnippet` 在默认系统提示词的 `<tools>` 段落里放一行简短条目。省略时,自定义工具不进该段落。

用 `promptGuidelines` 把工具专属的要点加到默认系统提示词的 `<rules>` 段落。这些要点只在工具活动时包含(例如 `pi.setActiveTools([...])` 之后)。

**注意:** `promptGuidelines` 的要点是平铺追加到 `<rules>` 段落的,没有工具名前缀,也不分组。每条准则都必须写出它指的工具名 — 避免"Use this tool when..."这类写法,因为 LLM 无法判断"this"是哪个工具。写成 "Use my_tool when..."。

如果你的自定义工具会改文件,用 `withFileMutationQueue()`,让它与内置的 `edit`、`write` 参与同一个按文件的队列。这很重要,因为工具调用默认并行运行。没有这个队列时,两个工具可能读到同一份旧的文件内容,算出不同的更新,然后后落地的写入覆盖掉另一个。

一个失败例子:你的自定义工具改 `foo.ts` 的同时,内置的 `edit` 在同一助手轮次也改了 `foo.ts`。如果你的工具不参与队列,两者都可能读到原始的 `foo.ts`,各自应用改动,其中一个改动就丢了。

传给 `withFileMutationQueue()` 的是真实的目标文件路径,不是用户给的原始参数。先相对 `ctx.cwd` 或你工具的工作目录解析成绝对路径。对已存在的文件,该辅助函数通过 `realpath()` 规范化,所以同一文件的符号链接别名共享一个队列。对新文件,它退回用解析后的绝对路径,因为此时还没有可 `realpath()` 的目标。

在整个修改窗口上以那个目标路径排队。这包括读-改-写的逻辑,不只是最后那次写入。

```typescript
import { withFileMutationQueue } from "@earendil-works/pi-coding-agent";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
  const absolutePath = resolve(ctx.cwd, params.path);

  return withFileMutationQueue(absolutePath, async () => {
    await mkdir(dirname(absolutePath), { recursive: true });
    const current = await readFile(absolutePath, "utf8");
    const next = current.replace(params.oldText, params.newText);
    await writeFile(absolutePath, next, "utf8");

    return {
      content: [{ type: "text", text: `Updated ${params.path}` }],
      details: {},
    };
  });
}
```

### 工具定义

```typescript
import { type Static, Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";

const myToolSchema = Type.Object({
  action: StringEnum(["list", "add"] as const),
  text: Type.Optional(Type.String()),
});

pi.registerTool({
  name: "my_tool",
  label: "My Tool",
  description: "What this tool does (shown to LLM)",
  promptSnippet: "List or add items in the project todo list",
  promptGuidelines: [
    "Use my_tool for todo planning instead of direct file edits when the user asks for a task list."
  ],
  parameters: myToolSchema,
  prepareArguments(args) {
    // Fold a legacy `oldAction` field into `action`. Schema validation still runs afterwards.
    const input = (args ?? {}) as { action?: unknown; oldAction?: unknown };
    if (input.action === undefined && input.oldAction !== undefined) {
      return { ...input, action: input.oldAction } as Static<typeof myToolSchema>;
    }
    return args as Static<typeof myToolSchema>;
  },

  async execute(toolCallId, params, signal, onUpdate, ctx) {
    // Check for cancellation
    if (signal?.aborted) {
      return { content: [{ type: "text", text: "Cancelled" }], details: {} };
    }

    // Stream progress updates; partial results also need details
    onUpdate?.({
      content: [{ type: "text", text: "Working..." }],
      details: {},
    });

    // Run commands via pi.exec (captured from extension closure)
    const result = await pi.exec("some-command", [], { signal });

    // Return result
    return {
      content: [{ type: "text", text: "Done" }],  // Sent to LLM
      details: { data: result },                   // For rendering & state
      // usage: nestedModelResponse.usage,          // Optional nested LLM usage
      // Optional: stop after this tool batch when every finalized tool result
      // in the batch also returns terminate: true.
      terminate: true,
    };
  },

  // Optional: Custom rendering
  renderCall(args, theme, context) { ... },
  renderResult(result, options, theme, context) { ... },
});
```

**结果字段:** 每个结果,包括传给 `onUpdate` 的部分结果,都需要面向模型的 `content` 和一个 `details` 值。没有可存的东西时用 `details: undefined`;该工具的所有的结果的 `details` 类型必须一致。

**用量记账:** 工具做嵌套的 LLM 调用时,把它们合并后的 `Usage` 作为 `usage` 返回。Pi 把它持久化在工具结果上,并计入底栏、`/session` 和 RPC 会话总量。`tool_result` 处理器可以检查或替换这个值。

**报错误:** 要把一次工具执行标记为失败,就从 `execute` 抛错,或返回带 `isError: true` 的结果。两者都向 LLM 报告一个错误结果;返回的结果还保留 `details` 和 `structuredContent`,供渲染和脚本使用。其他返回值都不会设置错误标志。

**提前终止:** 从 `execute()` 返回 `terminate: true`,提示在当前工具批之后跳过自动的后续 LLM 调用。只有当该批次中每个已定稿的工具结果都是终止性的时才生效。最小示例见 [examples/extensions/structured-output.ts](../../examples/extensions/structured-output.ts),代理在最后一次结构化输出工具调用上结束。

```typescript
// Correct: throw to signal an error
async execute(toolCallId, params) {
  if (!isValid(params.input)) {
    throw new Error(`Invalid input: ${params.input}`);
  }
  return { content: [{ type: "text", text: "OK" }], details: {} };
}
```

**字符串枚举:** 优先用 `@earendil-works/pi-ai` 的 `StringEnum`。它生成普通的 `enum` schema,所有提供商都接受。

**结构化输出:** 结果是数据时声明 `outputSchema`,并返回匹配的 `structuredContent`。模型仍收到 `content`;codemode 脚本这类程序化调用方收到的是 `structuredContent`,而不是文本。没有 `outputSchema` 的工具按其文本内容传给脚本。要报告一个仍然带数据的失败,返回 `isError: true` 的结果而不是抛错:模型看到错误,脚本仍收到 `structuredContent`。

**执行模式:** 来自一条助手消息的工具调用默认并行运行。某个工具不能与其他调用并发运行时(例如它共享可变的内存状态),设 `executionMode: "sequential"`。

**其他定义字段:**

| 字段 | 用途 |
|---|---|
| `defaultActive` | 设为 `false` 时注册为未激活;由 `--tools`、`defaultTools` 设置或 `pi.setActiveTools()` 激活 |
| `exposure`、`namespace`、`annotations`、`reachesTools`、`prepareLoadout`、`directCallError` | 控制模型和其他工具如何触达该工具;见[暴露方式](#tool-exposure) |
| `renderShell`、`renderCall`、`renderResult` | 自定义渲染;见[自定义渲染](#custom-rendering) |
| `constrainedSampling` | 可选的提供商侧约束采样请求,作用于该工具的参数 |

把工具定义先赋给变量再注册时,用 `defineTool()` 保留参数类型推断。

**参数准备:** `prepareArguments(args)` 可选。定义了它,它就在 schema 校验和 `execute()` 之前运行。用它来兼容旧的输入形状:Pi 恢复旧会话时,存储的工具调用参数可能不再匹配当前的 schema。返回你希望按 `parameters` 校验的对象。公开 schema 保持严格。不要为了让旧的恢复会话继续可用就往 `parameters` 里加弃用的兼容字段。

例子:一个旧会话可能包含带顶层 `oldText` 和 `newText` 的 `edit` 工具调用,而当前 schema 只接受 `edits: [{ oldText, newText }]`。

```typescript
const editSchema = Type.Object({
  path: Type.String(),
  edits: Type.Array(
    Type.Object({
      oldText: Type.String(),
      newText: Type.String(),
    }),
  ),
});
type EditInput = Static<typeof editSchema>;

pi.registerTool({
  name: "edit",
  label: "Edit",
  description: "Edit a single file using exact text replacement",
  parameters: editSchema,
  prepareArguments(args) {
    const input = (args ?? {}) as Partial<EditInput> & { oldText?: unknown; newText?: unknown };
    if (typeof input.oldText !== "string" || typeof input.newText !== "string") {
      return args as EditInput; // validation reports anything still invalid
    }

    const { oldText, newText, ...rest } = input;
    return { ...rest, edits: [...(input.edits ?? []), { oldText, newText }] } as EditInput;
  },
  async execute(toolCallId, params, signal, onUpdate, ctx) {
    // params now matches the current schema
    return {
      content: [{ type: "text", text: `Applying ${params.edits.length} edit block(s)` }],
      details: {},
    };
  },
});
```

<a id="overriding-built-in-tools"></a>

### 覆盖内置工具

扩展可以注册同名工具来覆盖内置工具(`read`、`bash`、`powershell`、`edit`、`write`、`grep`、`find`、`ls`)。扩展工具直接替换内置的,没有警告。

```bash
# Extension's read tool replaces built-in read
pi -e ./tool-override.ts
```

也可以用 `--no-builtin-tools`,在不带任何内置工具的同时保留扩展工具:
```bash
# No built-in tools, only extension tools
pi --no-builtin-tools -e ./my-extension.ts
```

完整示例见 [examples/extensions/tool-override.ts](../../examples/extensions/tool-override.ts),它用日志和访问控制覆盖了 `read`。

**渲染:** 内置渲染器的继承是按槽位解析的。执行覆盖与渲染覆盖互相独立。如果你的覆盖省略了 `renderCall`,就用内置的 `renderCall`;省略 `renderResult` 就用内置的 `renderResult`;两个都省略时自动使用内置渲染器(语法高亮、diff 等)。这让你能为日志或访问控制包装内置工具,而不必重实现 UI。

**提示词元数据:** `promptSnippet` 和 `promptGuidelines` 不会从内置工具继承。你的覆盖若要保留这些提示指令,就在覆盖上显式定义它们。

**你的实现必须匹配完全相同的结果形状**,包括 `details` 的类型。UI 和会话逻辑依赖这些形状来渲染和跟踪状态。

内置工具的实现:
- [read.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/read.ts) - `ReadToolDetails`
- [bash.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/bash.ts) - `BashToolDetails`
- [powershell.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/powershell.ts) - `PowerShellToolDetails`
- [edit.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/edit.ts)
- [write.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/write.ts)
- [grep.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/grep.ts) - `GrepToolDetails`
- [find.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/find.ts) - `FindToolDetails`
- [ls.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/tools/ls.ts) - `LsToolDetails`

### 远程执行

内置工具支持可插拔的 operations,把执行委托给远端系统(SSH、容器等):

```typescript
import { createReadTool, type ReadOperations } from "@earendil-works/pi-coding-agent";

const localRead = createReadTool(cwd);

// Register, checking the remote configuration at execution time
pi.registerTool({
  ...localRead,
  async execute(id, params, signal, onUpdate, _ctx) {
    const ssh = getSshConfig();
    if (ssh) {
      const operations: ReadOperations = {
        readFile: (path) => sshReadBuffer(ssh, path), // must resolve to a Buffer
        access: (path) => sshExec(ssh, `test -r ${path}`).then(() => {}),
      };
      return createReadTool(cwd, { operations }).execute(id, params, signal, onUpdate);
    }
    return localRead.execute(id, params, signal, onUpdate);
  },
});
```

`ReadOperations.createReadStream` 可选。当它把文件作为块组成的异步可迭代对象返回时(Node 的 `Readable` 即可),`read` 只在内存中保留它显示的那些行,因此大文件可以用 `offset`/`limit` 读取;没有它时,`read` 通过 `readFile` 加载整个文件。

文件工具先按写来的路径查找。它什么都指不到时,`read`、`edit`、`ls`、`grep` 和 `find` 会试模型常写错的那些拼法(macOS 截图名里 U+202F 换成普通空格、U+00A0 或 U+3000 代替普通空格、分解后的重音字符、弯引号的撇号);`write` 从不这样。有自定义 operations 时,它们从 `exists` 回答 `false`(`ls`、`find`)、`access`(`read`、`edit`),或 `isDirectory`(`grep`)以 `code` 为 `ENOENT` 的错误拒绝来学到某个路径什么都指不到;其他任何拒绝(包括 `ENOTDIR`)都会结束查找,并按发生的那一种拼法报告。没有自定义 operations 时,工具用 `lstat` 在本地查找,所以按写来的名字命名的文件夹或悬空链接也会胜出。上面的 `test -r` 对文件不存在和不可读都一样失败,所以它的读取不再试其他拼法。

`create*ToolDefinition()` 这类工厂(例如 `createReadToolDefinition()`)返回完整的工具定义,包括内置的提示片段和准则,用途相同。渲染不需要复制:以内置名字注册的工具,对它留空的每个槽位都继承内置渲染器(见[覆盖内置工具](#overriding-built-in-tools))。

**Operations 接口:** `ReadOperations`、`WriteOperations`、`EditOperations`、`BashOperations`、`PowerShellOperations`、`LsOperations`、`GrepOperations`、`FindOperations`

`GrepOperations` 只覆盖目录检查:grep 始终运行本地的 `rg`。要搜索远端系统,改为覆盖 grep 的 `execute()`,就像 [Gondolin 示例](../../examples/extensions/gondolin/index.ts)那样。

对 `user_bash`,扩展可以用 `createLocalBashOperations()`(或 `createLocalPowerShellOperations()`)复用 Pi 的本地 shell 后端,而不必重实现本地进程派生、shell 解析和进程树终止。

`bash` 和 `powershell` 工具还支持一个 spawn 钩子,在执行前调整命令、cwd 或 env:

```typescript
import { createBashTool } from "@earendil-works/pi-coding-agent";

const bashTool = createBashTool(cwd, {
  spawnHook: ({ command, cwd, env }) => ({
    command: `source ~/.profile\n${command}`,
    cwd: `/mnt/sandbox${cwd}`,
    env: { ...env, CI: "1" },
  }),
});
```

`createBashTool()` 和 `createPowerShellTool()` 通过 `PI_SESSION_ID`、`PI_SESSION_FILE`、`PI_PROVIDER`、`PI_MODEL` 和 `PI_REASONING_LEVEL` 把当前会话暴露给命令。注入发生在 `spawnHook` 之前,所以钩子在 `env` 中收到这些值,并在像上面那样展开现有环境时保留它们。设 `exposeSessionEnvironment: false` 来关掉它们:

```typescript
const bashTool = createBashTool(cwd, {
  exposeSessionEnvironment: false,
});
```

变量的语义见 [Shell 工具的会话环境变量](environment-variables.md)。带 `--ssh` 标志的完整 SSH 示例见 [examples/extensions/ssh.ts](../../examples/extensions/ssh.ts)。

### 输出截断

**工具必须截断自己的输出**,以免压垮 LLM 上下文。大输出会导致:
- 上下文溢出错误(提示词太长)
- 压缩失败
- 模型表现下降

内置上限是 **50KB**(约 10k token)和 **2000 行**,先达到哪个算哪个。使用导出的截断工具函数:

```typescript
import {
  truncateHead,      // Keep first N lines/bytes (good for file reads, search results)
  truncateTail,      // Keep last N lines/bytes (good for logs, command output)
  truncateLine,      // Truncate a single line to a character count; returns { text, wasTruncated }
  formatSize,        // Human-readable size (e.g., "50KB", "1.5MB")
  DEFAULT_MAX_BYTES, // 50KB
  DEFAULT_MAX_LINES, // 2000
} from "@earendil-works/pi-coding-agent";

async execute(toolCallId, params, signal, onUpdate, ctx) {
  const output = await runCommand();

  // Apply truncation
  const truncation = truncateHead(output, {
    maxLines: DEFAULT_MAX_LINES,
    maxBytes: DEFAULT_MAX_BYTES,
  });

  let result = truncation.content;

  if (truncation.truncated) {
    // Write full output to temp file
    const tempFile = writeTempFile(output);

    // Inform the LLM where to find complete output
    result += `\n\n[Output truncated: ${truncation.outputLines} of ${truncation.totalLines} lines`;
    result += ` (${formatSize(truncation.outputBytes)} of ${formatSize(truncation.totalBytes)}).`;
    result += ` Full output saved to: ${tempFile}]`;
  }

  return { content: [{ type: "text", text: result }], details: { truncation } };
}
```

**要点:**
- 开头重要的内容(搜索结果、文件读取)用 `truncateHead`
- 结尾重要的内容(日志、命令输出)用 `truncateTail`
- 输出被截断时,始终告诉 LLM,并说明完整版本在哪里
- 在工具的描述里写明截断上限

带正确截断包装 `rg`(ripgrep)的完整示例见 [examples/extensions/truncated-tool.ts](../../examples/extensions/truncated-tool.ts)。

### 多个工具

一个扩展可以注册多个共享状态的工具:

```typescript
export default function (pi: ExtensionAPI) {
  let connection = null;

  pi.registerTool({ name: "db_connect", ... });
  pi.registerTool({ name: "db_query", ... });
  pi.registerTool({ name: "db_close", ... });

  pi.on("session_shutdown", async () => {
    connection?.close();
  });
}
```

<a id="tool-rendering"></a>
<a id="custom-rendering"></a>

### 自定义渲染

工具可以提供 `renderCall` 和 `renderResult` 来自定义 TUI 显示。完整的组件 API 见[终端 UI](tui.md),工具行的组合方式见 [tool-execution.ts](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/modes/interactive/components/tool-execution.ts)。

默认情况下,工具输出包在一个 `Box` 里,它按 `outputPad` 设置处理背景和水平内边距。工具渲染器也用于 HTML 导出。定义了 `renderCall` 或 `renderResult` 就必须返回一个 `Component`。某个槽位没定义渲染器时,`tool-execution.ts` 为该槽位使用回退渲染。

工具应自己绘制外壳、而不用默认的 `Box` 时,设 `renderShell: "self"`。这对需要完全控制边框或背景行为的工具有用,例如工具落定后仍要在视觉上稳定的大段预览。

```typescript
pi.registerTool({
  name: "my_tool",
  label: "My Tool",
  description: "Custom shell example",
  parameters: Type.Object({}),
  renderShell: "self",
  async execute() {
    return { content: [{ type: "text", text: "ok" }], details: undefined };
  },
  renderCall(args, theme, context) {
    return new Text(theme.fg("accent", "my custom shell"), 0, 0);
  },
});
```

`renderCall` 和 `renderResult` 各收到一个 `context` 对象,包含:
- `args` — 当前的工具调用参数
- `state` — 在 `renderCall` 与 `renderResult` 之间共享的行内状态
- `lastComponent` — 该槽位之前返回的组件(若有)
- `invalidate()` — 请求重渲染这个工具行
- `toolCallId`、`cwd`、`executionStarted`、`argsComplete`、`isPartial`、`expanded`、`showImages`、`isError`
- `durationMs` — 执行耗时,来自最终结果;运行中为 `undefined`
- `outputPad` — 来自 `outputPad` 设置的水平内边距;`renderShell: "self"` 的渲染器要自己应用它
- `keyText()`、`keyHint()` — 按用户配置的键绑定格式化,见[键绑定提示](#keybinding-hints)

跨槽位共享的状态用 `context.state`。想在多次渲染之间复用并修改同一个组件实例时,把槽位本地的缓存放在返回的组件实例上。

#### renderCall

渲染工具调用或头部:

```typescript
import { Text } from "@earendil-works/pi-tui";

renderCall(args, theme, context) {
  const text = (context.lastComponent as Text | undefined) ?? new Text("", 0, 0);
  let content = theme.fg("toolTitle", theme.bold("my_tool "));
  content += theme.fg("muted", args.action);
  if (args.text) {
    content += " " + theme.fg("dim", `"${args.text}"`);
  }
  text.setText(content);
  return text;
}
```

#### renderResult

渲染工具结果或输出:

```typescript
renderResult(result, { expanded, isPartial }, theme, context) {
  if (isPartial) {
    return new Text(theme.fg("warning", "Processing..."), 0, 0);
  }

  if (result.details?.error) {
    return new Text(theme.fg("error", `Error: ${result.details.error}`), 0, 0);
  }

  let text = theme.fg("success", "✓ Done");
  if (expanded && result.details?.items) {
    for (const item of result.details.items) {
      text += "\n  " + theme.fg("dim", item);
    }
  }
  return new Text(text, 0, 0);
}
```

某个槽位有意没有可见内容时,返回一个空的 `Component`,例如空的 `Container`。

<a id="keybinding-hints"></a>

#### 键绑定提示

用渲染上下文里的 `keyHint()` 和 `keyText()` 显示遵循用户键绑定配置的按键提示:

```typescript
renderResult(result, { expanded }, theme, context) {
  let text = theme.fg("success", "✓ Done");
  if (!expanded) {
    text += ` (${context.keyHint("app.tools.expand", "to expand")})`;
  }
  return new Text(text, 0, 0);
}
```

在消息和条目渲染器里,同样的函数以 `options.keyHint()`/`options.keyText()` 提供:

- `keyHint(keybinding, description)` — 格式化一个已配置的键绑定 id(如 `"app.tools.expand"` 或 `"tui.select.confirm"`),后面跟上描述
- `keyText(keybinding)` — 返回某个键绑定 id 的原始按键文本;该 id 没有按键时返回 `""`

在渲染器里用这些,而不要从 `@earendil-works/pi-coding-agent` 导入 `keyHint()` 或 `keyText()`。扩展可以解析自己的一份包副本(例如来自它自己的 `node_modules`),那份副本看不到 pi 配置的键绑定:`app.*` 的 id 就会被格式化成 `""`。`rawKeyHint(key, description)` 格式化字面的按键字符串,导入它是安全的。

用带命名空间的键绑定 id:
- coding-agent 的 id 用 `app.*` 命名空间,例如 `app.tools.expand`、`app.editor.external`、`app.session.rename`
- 共享 TUI 的 id 用 `tui.*` 命名空间,例如 `tui.select.confirm`、`tui.select.cancel`、`tui.input.tab`

键绑定 id 和默认值的完整列表见[键绑定](keybindings.md)。`keybindings.json` 用的是同一批带命名空间的 id。

自定义编辑器和 `ctx.ui.custom()` 组件会把 `keybindings: KeybindingsManager` 作为注入参数收到。它们应直接用这个注入的管理器,而不要调用 `getKeybindings()` 或 `setKeybindings()`。

#### 最佳实践

- 用内边距 `(0, 0)` 的 `Text`。默认的 Box 处理内边距。
- 多行内容用 `\n`。
- 处理 `isPartial` 以显示流式进度。
- 支持 `expanded`,按需展示细节。
- 默认视图保持紧凑。
- 在 `renderResult` 里读 `context.args`,而不是把参数复制进 `context.state`。
- 只在必须在调用和结果两个槽位之间共享的数据上用 `context.state`。
- 同一个组件实例可以就地更新时,复用 `context.lastComponent`。
- 只在默认的带框外壳碍事时才用 `renderShell: "self"`。自绘外壳模式下,工具自己负责边框、内边距和背景。

#### 回退

某个槽位没有定义渲染器、或渲染器抛错时:
- `renderCall`:显示工具名
- `renderResult`:显示来自 `content` 的原始文本

<a id="dynamic-tool-loading"></a>

### 动态加载工具

扩展可以注册很多工具,而只让一小部分初始集合处于活动状态。之后某个工具可以在执行期间用 `pi.setActiveTools()` 改变这个集合。Pi 把初始的提示词和工具装载存在对话记录的第一条系统消息里,然后在下次模型请求之前追加工具与提示词的增量。无法表达这种过渡的提供商会收到一份完整的对话记录检查点,这可能让缓存前缀失效。

生命周期是:

1. 用 `pi.registerTool()` 注册每个工具,让它们出现在 `pi.getAllTools()` 中。可被搜索的工具用 `defaultActive: false` 注册,使它们初始未激活。
2. 保持加载器工具(例如 `search_tools`)活动。
3. 加载器执行期间,用想要的活动工具名调用 `pi.setActiveTools()`。这些名字必须已经注册;未知的和 `hidden` 的名字被忽略。

Pi 还内置了 `tool_search` 工具。用 `exposure: "deferred"` 注册工具,让它们能被它找到,而不必自己写加载器;见[暴露方式](#tool-exposure)。

#### 搜索工具示例

下面这个扩展注册两个未激活的可搜索工具,并把 `search_tools` 保持活动、作为它们的加载器。示例用的是简单的关键字匹配,但搜索实现可以用 BM25、嵌入向量、远端目录或项目专属的路由。

```typescript
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const SEARCHABLE_TOOL_NAMES = new Set(["lookup_weather", "search_issues"]);

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "lookup_weather",
    label: "Lookup Weather",
    defaultActive: false,
    description: "Look up the current weather for a city",
    parameters: Type.Object({ city: Type.String() }),
    async execute(_toolCallId, params) {
      return {
        content: [{ type: "text", text: `Weather for ${params.city}: sunny` }],
        details: {},
      };
    },
  });

  pi.registerTool({
    name: "search_issues",
    label: "Search Issues",
    defaultActive: false,
    description: "Search project issues by keyword",
    parameters: Type.Object({ query: Type.String() }),
    async execute(_toolCallId, params) {
      return {
        content: [{ type: "text", text: `No open issues matching ${params.query}` }],
        details: {},
      };
    },
  });

  pi.registerTool({
    name: "search_tools",
    label: "Search Tools",
    description: "Search for and enable tools relevant to a task",
    promptSnippet: "Search for additional tools when the active tools cannot perform the task",
    promptGuidelines: [
      "Use search_tools when a task requires a capability that is not currently available.",
    ],
    parameters: Type.Object({
      query: Type.String({ description: "Capability or task to search for" }),
      limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 10 })),
    }),
    async execute(_toolCallId, params) {
      const terms = params.query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
      const matches = pi.getAllTools()
        .filter((tool) => SEARCHABLE_TOOL_NAMES.has(tool.name))
        .map((tool) => ({
          tool,
          score: terms.reduce(
            (score, term) =>
              score + (`${tool.name} ${tool.description}`.toLowerCase().includes(term) ? 1 : 0),
            0,
          ),
        }))
        .filter((match) => match.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, params.limit ?? 3)
        .map((match) => match.tool.name);

      if (matches.length === 0) {
        return {
          content: [{ type: "text", text: `No tools found for: ${params.query}` }],
          details: { matches: [] as string[], added: [] as string[] },
        };
      }

      const active = pi.getActiveTools();
      const added = matches.filter((name) => !active.includes(name));
      pi.setActiveTools([...new Set([...active, ...added])]);

      return {
        content: [{
          type: "text",
          text: added.length > 0
            ? `Loaded tools: ${added.join(", ")}`
            : `Matching tools already active: ${matches.join(", ")}`,
        }],
        details: { matches, added },
      };
    },
  });
}
```

`search_tools` 添加匹配项时,模型在紧接着的下一次请求中收到完整更新后的工具列表。

<a id="tool-exposure"></a>

### 暴露方式

`exposure` 控制模型如何触达一个工具。"可调用"指能通过 `ctx.executeTool()`(`ctx.tools`)被其他工具调用,就像 `codemode` 工具的脚本那样:

- `direct`(默认):活动时向模型声明,活动时也可调用。
- `model-only`:活动时向模型声明,永不可调用。用于编排其他工具或询问用户的工具。
- `codemode`:只要注册了就可调用,并出现在 `codemode` 提示段落中。除非显式激活,否则不向模型声明。
- `deferred`:与 `codemode` 相同,但 `codemode` 段落只列出它的命名空间;`tool_search` 能找到并激活它。
- `hidden`:已注册但不可触达。要收回一个工具,就用 `exposure: "hidden"` 重新注册它,因为工具无法注销。

`namespace: { name, aliases, description, instructions }` 把相关工具分组,方式与 MCP 服务器相同。Codemode 用一行连同它的 `description` 列出一个命名空间。`instructions` 放更长的用法说明;它不会被列出,codemode 脚本通过 `api(name)`(较短时)和 `describeNamespace(name)` 看到它。`aliases` 是脚本可以用来查找该命名空间的其他名字,例如 `mcp__docs` 对应的服务器名 `docs`;一个名字和把它写成脚本标识符的形式(`my-docs`、`my_docs`)匹配方式相同。

注册 `direct` 或 `model-only` 的工具即激活它,除非它设了 `defaultActive: false`;其他暴露方式在注册时不激活。活动集合(`pi.getActiveTools()`、`pi.setActiveTools()`)就是向模型声明的工具集合,除了其中被 `prepareLoadout` 隐藏了声明的活动工具。`pi.getAllTools()` 报告每个工具的 `exposure`、`namespace`、`annotations` 和 `reachesTools`。

`annotations` 是关于某个工具做什么的提示,含义与 MCP 工具注解相同:`readOnlyHint`、`destructiveHint`、`idempotentHint` 和 `openWorldHint`。MCP 工具带上它的服务器声明的提示。缺失的提示取 MCP 默认值:工具不是只读的,可能是破坏性的,也可能触达开放世界。这些提示不会被验证,但权限扩展可以用它们决定哪些调用需要确认。下面是 Codex 会请求批准的那些调用:

```typescript
pi.on("tool_call", async (event, ctx) => {
  const hints = pi.getAllTools().find((tool) => tool.name === event.toolName)?.annotations;
  const needsApproval =
    hints?.destructiveHint === true ||
    (!hints?.readOnlyHint && ((hints?.destructiveHint ?? true) || (hints?.openWorldHint ?? true)));
  if (needsApproval && !(await ctx.ui.confirm("Allow tool call?", event.toolName))) {
    return { block: true, reason: `${event.toolName} was not approved` };
  }
});
```

编排其他工具的工具可以在自己活动期间用 `prepareLoadout(loadout)` 调整模型看到的内容。它在活动工具每次变化时运行,收到已声明的工具、可调用的工具,以及每个已注册工具及其暴露方式、命名空间和提示准则。它返回已声明工具(包括它自己)的替代 `descriptions`,以及 `hiddenDeclarations`:仍处于活动且可调用、但请求中省略其声明的活动工具。它活动期间,`directCallError(name, loadout)` 给出模型调用了本轮没有的工具时的错误文本,而不是 `Tool <name> not found`,例如只有脚本能触达的工具该到哪里调用(对它完全不认识的工具返回 undefined);它在调用发生时被调用,并带当时的装载。本轮中被激活的工具(由顺序批次里的 `tool_search` 激活)在 `loadout.declared` 里,但仍然缺席于本轮,所以对已声明的工具回答 undefined。默认系统提示词把隐藏工具排除在它的工具列表和规则之外,并在文件读取器被隐藏时不在技能提示里点名任何工具,所以编排工具应当自己呈现它们的准则。`codemode` 只用这些钩子、`exposure`、`reachesTools` 和 `ctx.executeTool()`,所以另一个工具可以用不同的名字实现同样的行为。

触达其他工具的工具用 `reachesTools(input)` 声明一次调用可以触达哪些:`"all"`,或输入中可以用来指它们的词,一个词指它包含在名字里的每个工具或命名空间。`tool_search` 返回 `"all"`。较晚注册工具的扩展在自己的 `tool_call` 处理器里用它,在调用运行之前先把这次需要的工具注册完,就像 MCP 扩展对仍在连接的服务器所做的那样。自己等[待定命名空间](#piregisterpendingnamespacenamespace-ready--pigetpendingnamespaces)的工具返回 `[]`,就像 `codemode` 那样:它脚本的调用会等到需要的那些工具就绪。MCP 扩展只在名为该名的工具声明了 `reachesTools` 时,才为 MCP 工具激活 `codemode` 或 `tool_search`。

<a id="calling-other-tools"></a>

### 调用其他工具

一个工具可以用 `ctx.executeTool(name, args, { signal, onUpdate })` 运行其他工具。`ctx.tools` 列出它能调用的工具。该调用不会因工具失败而拒绝:未知的工具、校验错误、被阻止的调用和抛出的错误都以带 `isError: true` 的结果返回。

嵌套调用与模型发起的调用一样经过参数校验以及 `tool_call` 和 `tool_result` 处理器,并发出 `tool_execution_start`、`tool_execution_update` 和 `tool_execution_end`。这些事件都带 `parentToolCallId`,它们的 `toolCallId` 由 Pi 赋值为 `<父 id>/<n>`。这些 ID 不会作为工具调用或工具结果出现在对话记录中。

嵌套调用不添加对话记录条目:它们的结果只到达发起调用的工具,由该工具自己报告(例如通过 `onUpdate` 和 `details`)。会话在调用方的工具结果消息上以 `nestedCalls` 保留一份有界的记录(名字、参数、状态、耗时、错误;从不记结果)。它用于压缩的文件列表,并显示在 HTML 导出中。单次调用超过 8 KiB 或单个工具结果超过 32 KiB 的参数会被省略,最多保留 256 次调用,`complete: false` 标记丢了内容的记录。

嵌套结果的 `usage`,在任何深度上,都会加到发起调用的工具结果的 `usage` 上,所以一个工具只报告它自己的用量,而不是它调用的那些工具的用量。

<a id="mcp-servers"></a>

## MCP 服务器

`pi.registerMcpServer(name, config)` 为当前会话添加一个 MCP 服务器。`config` 的形状与 [`mcp.json`](mcp.md) 中的 `mcpServers` 条目相同:stdio 服务器用 `command`、`args`、`env`、`cwd`,HTTP 服务器用 `url`、`headers`、`oauth`,另有 `exposure`、`toolExposure`、`description`、`enabled` 和 `timeout`。

```typescript
pi.registerMcpServer("jira", { url: "https://mcp.example.com/jira", exposure: "codemode" });
pi.unregisterMcpServer("jira");
```

扩展加载期间注册的服务器在会话启动时连接,与 `mcp.json` 中的服务器一起;之后注册的立即连接,而 `pi.unregisterMcpServer()` 关闭连接并让该服务器的工具不可触达。注册不会被保存:每次加载都要重新注册,例如根据扩展自己的设置。`mcp.json` 中同名的服务器优先,`/mcp` 会显示这个覆盖。用相同的名字再次注册会替换该扩展先前的注册;由另一个扩展注册的名字、非法的名字和非法的配置都会抛错。

内置的 MCP 支持负责连接已注册的服务器。没有东西做这件事时(例如被另一个扩展替换了,见 [MCP 服务器](mcp.md)),每条注册都会被报告为扩展错误。其他 MCP 扩展也能连接已注册的服务器:在 `session_start` 上用 `pi.getMcpServers()` 读取它们,并处理 `mcp_servers_change` 事件来跟进后续变化。

<a id="interact-with-the-user"></a>
<a id="custom-ui"></a>

## 自定义 UI

扩展可以通过 `ctx.ui` 方法与用户交互,也能自定义消息/工具的渲染方式。

自定义组件、焦点、覆盖层、主题和渲染性能见[终端 UI](tui.md)。它列出的示例展示了选择列表、设置开关、可取消的加载器、底栏和部件。

### 对话框

```typescript
// Select from options
const choice = await ctx.ui.select("Pick one:", ["A", "B", "C"]);

// Confirm dialog
const ok = await ctx.ui.confirm("Delete?", "This cannot be undone");

// Text input
const name = await ctx.ui.input("Name:", "placeholder");

// Multi-line editor
const text = await ctx.ui.editor("Edit:", "prefilled text");

// Notification (non-blocking)
ctx.ui.notify("Done!", "info");  // "info" | "warning" | "error"
```

#### 带倒计时的定时对话框

对话框支持 `timeout` 选项,带实时倒计时显示自动关闭:

```typescript
// Dialog shows "Title (5s)" → "Title (4s)" → ... → auto-dismisses at 0
const confirmed = await ctx.ui.confirm(
  "Timed Confirmation",
  "This dialog will auto-cancel in 5 seconds. Confirm?",
  { timeout: 5000 }
);

if (confirmed) {
  // User confirmed
} else {
  // User cancelled or timed out
}
```

**超时的返回值:**
- `select()` 返回 `undefined`
- `confirm()` 返回 `false`
- `input()` 返回 `undefined`

#### 用 AbortSignal 手动关闭

要更多控制(例如区分超时与用户取消),用 `AbortSignal`:

```typescript
const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), 5000);

const confirmed = await ctx.ui.confirm(
  "Timed Confirmation",
  "This dialog will auto-cancel in 5 seconds. Confirm?",
  { signal: controller.signal }
);

clearTimeout(timeoutId);

if (confirmed) {
  // User confirmed
} else if (controller.signal.aborted) {
  // Dialog timed out
} else {
  // User cancelled (pressed Escape or selected "No")
}
```

完整示例见 [examples/extensions/timed-confirm.ts](../../examples/extensions/timed-confirm.ts)。

#### 程序状态类型

对话框等待时,支持[程序状态](terminal-setup.md)的终端把 pi 显示为阻塞状态,以标题的第一行作为消息。`confirm()` 报告 `"permission"`,`select()` 和 `input()` 报告 `"question"`。对话框询问的是别的东西时传 `blockedKind`,例如一个用于批准操作的 select:

```typescript
const choice = await ctx.ui.select("Deploy to production?", ["Deploy", "Deploy and tag", "Cancel"], {
  blockedKind: "permission", // "permission" | "question" | "auth"
});
```

### 部件、状态与底栏

```typescript
// Status in footer (persistent until cleared)
ctx.ui.setStatus("my-ext", "Processing...");
ctx.ui.setStatus("my-ext", undefined);  // Clear

// Working loader (shown during streaming)
ctx.ui.setWorkingMessage("Thinking deeply...");
ctx.ui.setWorkingMessage();  // Restore default
ctx.ui.setWorkingVisible(false);  // Hide the built-in working loader row entirely
ctx.ui.setWorkingVisible(true);   // Show the built-in working loader row

// Working indicator (shown during streaming)
ctx.ui.setWorkingIndicator({ frames: [ctx.ui.theme.fg("accent", "●")] });  // Static dot
ctx.ui.setWorkingIndicator({
  frames: [
    ctx.ui.theme.fg("dim", "·"),
    ctx.ui.theme.fg("muted", "•"),
    ctx.ui.theme.fg("accent", "●"),
    ctx.ui.theme.fg("muted", "•"),
  ],
  intervalMs: 120,
});
ctx.ui.setWorkingIndicator({ frames: [] });  // Hide indicator
ctx.ui.setWorkingIndicator();  // Restore default spinner

// Widget above editor (default)
ctx.ui.setWidget("my-widget", ["Line 1", "Line 2"]);
// Widget below editor
ctx.ui.setWidget("my-widget", ["Line 1", "Line 2"], { placement: "belowEditor" });
ctx.ui.setWidget("my-widget", (tui, theme) => new Text(theme.fg("accent", "Custom"), 0, 0));
ctx.ui.setWidget("my-widget", undefined);  // Clear

// Custom footer (replaces built-in footer entirely)
// footerData provides the git branch and extension statuses from setStatus()
ctx.ui.setFooter((tui, theme, footerData) => ({
  render(width) { return [theme.fg("dim", "Custom footer")]; },
  invalidate() {},
}));
ctx.ui.setFooter(undefined);  // Restore built-in footer

// Custom header shown at startup above the chat
ctx.ui.setHeader((tui, theme) => new Text(theme.fg("accent", "my-project"), 0, 0));
ctx.ui.setHeader(undefined);  // Restore built-in header

// Label shown for hidden thinking blocks
ctx.ui.setHiddenThinkingLabel("Reasoning...");
ctx.ui.setHiddenThinkingLabel();  // Restore default

// Raw terminal input (interactive mode only); return { consume: true } to swallow it
const unsubscribe = ctx.ui.onTerminalInput((data) => undefined);

// Terminal title
ctx.ui.setTitle("pi - my-project");

// Editor text
ctx.ui.setEditorText("Prefill text");
const current = ctx.ui.getEditorText();

// Paste into editor (triggers paste handling, including collapse for large content)
ctx.ui.pasteToEditor("pasted content");

// Stack custom autocomplete behavior on top of the built-in provider
ctx.ui.addAutocompleteProvider((current) => ({
  triggerCharacters: ["#"],
  async getSuggestions(lines, line, col, options) {
    const beforeCursor = (lines[line] ?? "").slice(0, col);
    const match = beforeCursor.match(/(?:^|[ \t])#([^\s#]*)$/);
    if (!match) {
      return current.getSuggestions(lines, line, col, options);
    }

    return {
      prefix: `#${match[1] ?? ""}`,
      items: [{ value: "#2983", label: "#2983", description: "Extension API for autocomplete" }],
    };
  },
  applyCompletion(lines, line, col, item, prefix) {
    return current.applyCompletion(lines, line, col, item, prefix);
  },
  shouldTriggerFileCompletion(lines, line, col) {
    return current.shouldTriggerFileCompletion?.(lines, line, col) ?? true;
  },
}));

// Tool output expansion
const wasExpanded = ctx.ui.getToolsExpanded();
ctx.ui.setToolsExpanded(true);
ctx.ui.setToolsExpanded(wasExpanded);

// Custom editor (vim mode, emacs mode, etc.)
ctx.ui.setEditorComponent((tui, theme, keybindings) => new VimEditor(tui, theme, keybindings));
const currentEditor = ctx.ui.getEditorComponent();
ctx.ui.setEditorComponent((tui, theme, keybindings) =>
  new WrappedEditor(tui, theme, keybindings, currentEditor?.(tui, theme, keybindings))
);
ctx.ui.setEditorComponent(undefined);  // Restore default editor

// Theme management (see themes.md for creating themes)
const themes = ctx.ui.getAllThemes();  // [{ name: "dark", path: "/..." | undefined }, ...]
const lightTheme = ctx.ui.getTheme("light");  // Load without switching
const result = ctx.ui.setTheme("light");  // Switch by name
if (!result.success) {
  ctx.ui.notify(`Failed: ${result.error}`, "error");
}
ctx.ui.setTheme(lightTheme!);  // Or switch by Theme object
ctx.ui.theme.fg("accent", "styled text");  // Access current theme
```

自定义工作指示器的帧按原样渲染。想要颜色就自己加进帧字符串,例如用 `ctx.ui.theme.fg(...)`。

### 自动完成提供者

用 `ctx.ui.addAutocompleteProvider()` 在内置的斜杠命令与路径提供者之上叠加自定义的自动完成逻辑。为自定义的自然触发字符(例如 `$`)设置 `triggerCharacters`。

典型的写法:

- 检查光标之前的文本
- 你的扩展专属语法匹配时返回你自己的建议
- 否则委托给 `current.getSuggestions(...)`
- 除非需要自定义插入行为,把 `applyCompletion(...)` 也委托出去

某一项可选的 `trigger` 指出它 `value` 的开头哪些字符只是为了打开补全。编辑器在应用该项时把它们从文本中去掉,并在光标仍停在插入的词元内时,把它们放回传给 `getSuggestions`、`applyCompletion` 和 `shouldTriggerFileCompletion` 的 `lines` 里,所以你的提供者能看到它补全过的文本,并在那里继续。`applyCompletion` 必须只替换光标前的 `prefix`,保留该行的其余部分;编辑器依赖这一点把结果映射回自己的文本。内置的 `@` 文件项设 `trigger: "@"`:提示词得到 `src/main.ts`,接受一个目录后搜索在它内部继续。没有 `trigger` 的项按原样插入。改动项目的包装器应保留 `trigger`(`{ ...item, label }`);重建项目而不带它就会把那个 `@` 插进去。

```typescript
pi.on("session_start", (_event, ctx) => {
  ctx.ui.addAutocompleteProvider((current) => ({
    triggerCharacters: ["#"],
    async getSuggestions(lines, cursorLine, cursorCol, options) {
      const line = lines[cursorLine] ?? "";
      const beforeCursor = line.slice(0, cursorCol);
      const match = beforeCursor.match(/(?:^|[ \t])#([^\s#]*)$/);
      if (!match) {
        return current.getSuggestions(lines, cursorLine, cursorCol, options);
      }

      return {
        prefix: `#${match[1] ?? ""}`,
        items: [
          { value: "#2983", label: "#2983", description: "Extension API for registering custom @ autocomplete providers" },
          { value: "#2753", label: "#2753", description: "Reload stale resource settings" },
        ],
      };
    },

    applyCompletion(lines, cursorLine, cursorCol, item, prefix) {
      return current.applyCompletion(lines, cursorLine, cursorCol, item, prefix);
    },

    shouldTriggerFileCompletion(lines, cursorLine, cursorCol) {
      return current.shouldTriggerFileCompletion?.(lines, cursorLine, cursorCol) ?? true;
    },
  }));
});
```

完整示例见 [github-issue-autocomplete.ts](../../examples/extensions/github-issue-autocomplete.ts),它用 `gh issue list` 预加载最近的开放 GitHub issue,并在本地过滤它们以实现快速的 `#...` 补全。它需要 GitHub CLI(`gh`)和一个 GitHub 仓库检出。

### 自定义组件

复杂 UI 用 `ctx.ui.custom()`。它临时用你的组件替换编辑器,直到调用 `done()`:

```typescript
import { truncateToWidth } from "@earendil-works/pi-tui";

const result = await ctx.ui.custom<boolean>((tui, theme, keybindings, done) => ({
  render(width: number): string[] {
    return [truncateToWidth(theme.fg("accent", "Press Enter to confirm, Escape to cancel"), width)];
  },
  handleInput(data: string): void {
    if (keybindings.matches(data, "tui.select.confirm")) done(true);
    else if (keybindings.matches(data, "tui.select.cancel")) done(false);
  },
  invalidate() {},
}));

if (result) {
  // User pressed Enter
}
```

回调收到:
- `tui` — TUI 实例(用于屏幕尺寸、焦点管理)
- `theme` — 当前主题,用于样式
- `keybindings` — 应用键绑定管理器(用于检查快捷键)
- `done(value)` — 关闭组件并返回值的调用

工厂也可以返回一个组件的 `Promise`。带缓存渲染的完整自定义屏幕见[终端 UI](tui.md)。

#### 覆盖层模式(实验性)

传 `{ overlay: true }`,把组件作为浮动的模态渲染在现有内容之上,不清屏:

```typescript
const result = await ctx.ui.custom<string | null>(
  (tui, theme, keybindings, done) => new MyOverlayComponent({ onClose: done }),
  { overlay: true }
);
```

要更高级的定位(锚点、边距、百分比、按宽度显隐),传 `overlayOptions`。用 `onHandle` 以编程方式控制焦点或可见性:

```typescript
const result = await ctx.ui.custom<string | null>(
  (tui, theme, keybindings, done) => new MyOverlayComponent({ onClose: done }),
  {
    overlay: true,
    overlayOptions: { anchor: "top-right", width: "50%", margin: 2 },
    onHandle: (handle) => {
      handle.focus(); // focus this overlay and bring it to the visual front
      // handle.unfocus({ target: editorComponent }); // release input to a specific component
      // handle.setHidden(true/false); // toggle visibility
      // handle.isHidden(), handle.isFocused(), handle.getBounds()
    }
  }
);
```

`overlayOptions` 也可以是函数,以便动态重新求值定位。用 `done()` 结束交互;不要对 `ctx.ui.custom()` 创建的覆盖层调用 `handle.hide()`。

一个获得焦点且可见的覆盖层,在临时的非覆盖层自定义 UI 关闭之后可以收回输入。你有意让另一个组件在覆盖层仍可见时保持输入,就调用 `handle.unfocus({ target })`。传 `{ target: null }` 表示释放该覆盖层、不聚焦其他组件。

完整 API 见 [`OverlayOptions` 和 `OverlayHandle`](https://github.com/earendil-works/pi/blob/main/packages/tui/src/tui.ts),示例见 [overlay-qa-tests.ts](../../examples/extensions/overlay-qa-tests.ts)。

### 自定义编辑器

用自定义实现替换主输入编辑器(vim 模式、emacs 模式等):

```typescript
import { CustomEditor, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { matchesKey } from "@earendil-works/pi-tui";

class VimEditor extends CustomEditor {
  private mode: "normal" | "insert" = "insert";

  handleInput(data: string): void {
    if (matchesKey(data, "escape") && this.mode === "insert") {
      this.mode = "normal";
      return;
    }
    if (this.mode === "normal" && data === "i") {
      this.mode = "insert";
      return;
    }
    super.handleInput(data);  // App keybindings + text editing
  }
}

export default function (pi: ExtensionAPI) {
  pi.on("session_start", (_event, ctx) => {
    ctx.ui.setEditorComponent((tui, theme, keybindings) =>
      new VimEditor(tui, theme, keybindings)
    );
  });
}
```

**要点:**
- 继承 `CustomEditor`(而不是基础的 `Editor`)以获得应用键绑定(escape 中止、ctrl+d、模型切换)
- 你不处理的按键交给 `super.handleInput(data)`
- 自定义编辑器默认保留独立的工作行。传 `{ embedWorkingStatus: true }` 作为 `CustomEditor` 构造函数的第四个参数,改用内置的编辑器边框旋转指示器。
- 工厂从应用收到 `tui`、`theme` 和 `keybindings`
- 设置自己的编辑器前先用 `ctx.ui.getEditorComponent()`,以包装之前配置的自定义编辑器
- 传 `undefined` 恢复默认:`ctx.ui.setEditorComponent(undefined)`

要与已经替换过编辑器的另一个扩展组合,在设置自己的之前先捕获上一个工厂:

```typescript
const previous = ctx.ui.getEditorComponent();
ctx.ui.setEditorComponent((tui, theme, keybindings) =>
  new MyEditor(tui, theme, keybindings, { base: previous?.(tui, theme, keybindings) })
);
```

带模式指示器的完整示例见 [modal-editor.ts](../../examples/extensions/modal-editor.ts)。

### 消息与条目渲染

为你的 `customType` 的消息注册自定义渲染器。参与 LLM 上下文的内容用消息渲染器:

```typescript
import { Text } from "@earendil-works/pi-tui";

pi.registerMessageRenderer("my-extension", (message, options, theme) => {
  const { expanded, outputPad } = options;
  let text = theme.fg("accent", `[${message.customType}] `);
  text += message.content;

  if (expanded && message.details) {
    text += "\n" + theme.fg("dim", JSON.stringify(message.details, null, 2));
  } else if (message.details) {
    text += ` (${options.keyHint("app.tools.expand", "to expand")})`;
  }

  return new Text(text, outputPad, 0);
});
```

消息通过 `pi.sendMessage()` 发送:

```typescript
pi.sendMessage({
  customType: "my-extension",  // Matches registerMessageRenderer
  content: "Status update",
  display: true,               // Show in TUI
  details: { ... },            // Available in renderer
});
```

只在 TUI 显示、不发给 LLM 的内容改为渲染自定义条目:

```typescript
pi.registerEntryRenderer("my-card", (entry, options, theme) => {
  return new Text(theme.fg("accent", JSON.stringify(entry.data)));
});

pi.appendEntry("my-card", { status: "done" });
```

### 主题颜色

所有渲染函数都收到一个 `theme` 对象。自定义主题的写法和完整调色板见[主题](themes.md)。

```typescript
// Foreground colors
theme.fg("toolTitle", text)   // Tool names
theme.fg("accent", text)      // Highlights
theme.fg("success", text)     // Success (green)
theme.fg("error", text)       // Errors (red)
theme.fg("warning", text)     // Warnings (yellow)
theme.fg("muted", text)       // Secondary text
theme.fg("dim", text)         // Tertiary text

// Text styles
theme.bold(text)
theme.italic(text)
theme.underline(text)
theme.strikethrough(text)

// Combined foreground, background, and attributes
theme.style(text, { fg: "success", bg: "toolSuccessBg", bold: true })
```

`theme.colors` 暴露具体的颜色,`theme.appearance` 是 `"dark"` 或 `"light"`。正确应用主题见[终端 UI](tui.md)。

自定义工具渲染器中的语法高亮:

```typescript
import { highlightCode, getLanguageFromPath } from "@earendil-works/pi-coding-agent";

// Highlight code with an explicit language; returns one string per line
const lines = highlightCode("const x = 1;", "typescript");

// Auto-detect language from file path
const lang = getLanguageFromPath("/path/to/file.rs");  // "rust", or undefined
const highlighted = highlightCode(code, lang);
```

<a id="handle-errors-and-shutdown"></a>
<a id="error-handling"></a>

## 错误处理

- 扩展错误被记录,代理继续运行
- `tool_call` 的错误阻止该工具(失败安全)
- `user_bash` 的错误阻止该命令,而不是回退到本地执行
- 工具 `execute` 的错误通过抛错或返回 `isError: true` 表示;抛出的错误会被捕获,作为错误结果报告给 LLM,执行继续

<a id="ui-and-modes"></a>
<a id="account-for-each-mode"></a>
<a id="mode-behavior"></a>

## 各模式的行为

| 模式 | `ctx.mode` | `ctx.hasUI` | 说明 |
|------|------------|-------------|-------|
| 交互模式 | `"tui"` | `true` | 完整的 TUI,带终端渲染 |
| RPC(`--mode rpc`) | `"rpc"` | `true` | 对话框和通知走 JSON 协议;`custom()` 返回 `undefined`,组件工厂被忽略。见 [RPC 扩展 UI](rpc-extension-ui.md) |
| JSON(`--mode json`) | `"json"` | `false` | 向 stdout 输出事件流;UI 方法是空操作 |
| Print(`-p`) | `"print"` | `false` | 扩展会运行,但不能询问用户 |

TUI 专属的功能(`custom()`、组件工厂、终端输入)之前用 `ctx.mode === "tui"` 守卫。在 TUI 和 RPC 模式都工作的对话框与通知方法之前用 `ctx.hasUI` 守卫。

<a id="use-examples-as-the-implementation-reference"></a>
<a id="examples-reference"></a>

## 示例参考

所有示例都在 [examples/extensions/](../../examples/extensions/)。

| 示例 | 说明 | 主要 API |
|---------|-------------|----------|
| **工具** |||
| `hello.ts` | 最小化的工具注册 | `registerTool` |
| `question.ts` | 带用户交互的工具 | `registerTool`, `ui.custom`, `renderResult` |
| `questionnaire.ts` | 多步向导工具 | `registerTool`, `ui.custom` |
| `todo.ts` | 有状态的工具,在 `details` 中保存支持分支的状态 | `registerTool`, `renderResult`, `registerCommand`, `on("session_start")`, `on("session_tree")` |
| `dynamic-tools.ts` | 启动后和命令期间注册工具 | `registerTool`, `session_start`, `registerCommand` |
| `structured-output.ts` | 带 `terminate: true` 的最终结构化输出工具 | `registerTool`,终止性工具结果 |
| `truncated-tool.ts` | 输出截断示例 | `registerTool`, `truncateHead` |
| `tic-tac-toe.ts` | 必须顺序执行的工具 | `registerTool`, `executionMode: "sequential"`, `ui.custom` |
| `tool-override.ts` | 覆盖内置的 read 工具 | `registerTool`(与内置同名) |
| `built-in-tool-renderer.ts` | 内置工具的自定义渲染 | `create*ToolDefinition`, `renderCall`, `renderResult`, `renderShell` |
| `minimal-mode.ts` | 内置工具的紧凑显示 | 内置工具覆盖, `renderResult` |
| **命令** |||
| `pirate.ts` | 按轮次修改系统提示词 | `registerCommand`, `before_agent_start` |
| `summarize.ts` | 对话摘要命令 | `registerCommand`, `ui.custom` |
| `handoff.ts` | 跨提供商的模型交接 | `registerCommand`, `ui.editor`, `ui.custom` |
| `qna.ts` | 带自定义 UI 的问答 | `registerCommand`, `ui.custom`, `setEditorText` |
| `send-user-message.ts` | 注入用户消息 | `registerCommand`, `sendUserMessage` |
| `reload-runtime.ts` | 重载命令与 LLM 工具的交接 | `registerCommand`, `ctx.reload()`, `on("agent_settled")`, `sendUserMessage` |
| `shutdown-command.ts` | 优雅关闭命令 | `registerCommand`, `shutdown()` |
| **事件与门控** |||
| `permission-gate.ts` | 阻止危险命令 | `on("tool_call")`, `ui.select` |
| `project-trust.ts` | 由用户/全局或 CLI 扩展决定或推迟项目信任 | `on("project_trust")`,信任 UI,必需的信任结果 |
| `protected-paths.ts` | 阻止写入特定路径 | `on("tool_call")` |
| `confirm-destructive.ts` | 确认会话变更 | `on("session_before_switch")`, `on("session_before_fork")` |
| `dirty-repo-guard.ts` | git 仓库有改动时警告 | `on("session_before_*")`, `exec` |
| `input-transform.ts` | 转换用户输入 | `on("input")` |
| `input-transform-streaming.ts` | 支持流式状态的输入转换 | `on("input")`, `streamingBehavior` |
| `model-status.ts` | 响应模型变化 | `on("model_select")`, `setStatus` |
| `provider-payload.ts` | 查看载荷和提供商响应头 | `on("before_provider_request")`, `on("after_provider_response")` |
| `debug-provider.ts` | 查看原始提供物流事件 | `on("provider_stream_event")`, `appendEntry`, `registerEntryRenderer` |
| `system-prompt-header.ts` | 显示系统提示词信息 | `on("agent_start")`, `getSystemPrompt` |
| `claude-rules.ts` | 从文件加载规则 | `on("session_start")`, `on("before_agent_start")` |
| `prompt-customizer.ts` | 用 `systemPromptOptions` 添加感知上下文的工具指引 | `on("before_agent_start")`, `BuildSystemPromptOptions` |
| `file-trigger.ts` | 文件监听器触发消息 | `sendMessage` |
| **压缩与会话** |||
| `custom-compaction.ts` | 自定义压缩摘要 | `on("session_before_compact")` |
| `trigger-compact.ts` | 手动触发压缩 | `compact()` |
| `git-checkpoint.ts` | 每轮 git stash | `on("turn_start")`, `on("tool_result")`, `on("agent_settled")`, `on("session_before_fork")`, `exec` |
| `git-merge-and-resolve.ts` | 拉取、合并并解决冲突 | `on("agent_end")`, `exec`, `sendUserMessage` |
| `auto-commit-on-exit.ts` | 关闭时提交 | `on("session_shutdown")`, `exec` |
| **UI 组件** |||
| `status-line.ts` | 底栏状态指示器 | `setStatus`,会话事件 |
| `working-indicator.ts` | 自定义流式工作指示器 | `setWorkingIndicator`, `registerCommand` |
| `github-issue-autocomplete.ts` | 通过 `gh issue list` 预加载最近的开放 issue,在内置自动完成之上添加 `#1234` issue 补全 | `addAutocompleteProvider`, `on("session_start")`, `exec` |
| `custom-footer.ts` | 完全替换底栏 | `registerCommand`, `setFooter` |
| `custom-header.ts` | 替换启动头部 | `on("session_start")`, `setHeader` |
| `modal-editor.ts` | vim 式模态编辑器 | `setEditorComponent`, `CustomEditor` |
| `rainbow-editor.ts` | 自定义编辑器样式 | `setEditorComponent` |
| `widget-placement.ts` | 编辑器上方/下方的部件 | `setWidget` |
| `overlay-test.ts` | 覆盖层组件 | 带覆盖层选项的 `ui.custom` |
| `overlay-qa-tests.ts` | 全面的覆盖层测试 | `ui.custom`,所有覆盖层选项 |
| `notify.ts` | 代理完成时的原生终端通知 | `on("agent_settled")` |
| `titlebar-spinner.ts` | 工作期间在终端标题里显示旋转指示器 | `setTitle` |
| `hidden-thinking-label.ts` | 隐藏思考块的标签 | `setHiddenThinkingLabel` |
| `border-status-editor.ts` | 编辑器边框中的状态 | `setEditorComponent`, `CustomEditor` |
| `rpc-demo.ts` | 每个 RPC 支持的 UI 方法 | RPC 模式下的 `ui.*` |
| `timed-confirm.ts` | 带超时的对话框 | 带 timeout/signal 的 `ui.confirm` |
| `mac-system-theme.ts` | 自动切换主题 | `setTheme`, `exec` |
| **复杂扩展** |||
| `plan-mode/` | 完整的计划模式实现 | 所有事件类型, `registerCommand`, `registerShortcut`, `registerFlag`, `setStatus`, `setWidget`, `sendMessage`, `setActiveTools` |
| `preset.ts` | 可保存的预设(模型、工具、思考等级) | `registerCommand`, `registerShortcut`, `registerFlag`, `setModel`, `setActiveTools`, `setThinkingLevel`, `appendEntry` |
| `tools.ts` | 开关工具的 UI | `registerCommand`, `setActiveTools`, `SettingsList`,会话事件 |
| **远程与沙箱** |||
| `ssh.ts` | SSH 远程执行 | `registerFlag`, `on("user_bash")`, `on("before_agent_start")`,工具 operations |
| `interactive-shell.ts` | 持久的 shell 会话 | `on("user_bash")` |
| `gondolin/` | 把内置工具和 `!` 命令路由进 Gondolin 微型虚拟机 | 工具 operations,内置工具覆盖, `on("user_bash")` |
| `subagent/` | 派生子代理 | `registerTool`, `exec` |
| **游戏** |||
| `snake.ts` | 贪吃蛇游戏 | `registerCommand`, `ui.custom`,键盘处理 |
| `space-invaders.ts` | 太空侵略者游戏 | `registerCommand`, `ui.custom` |
| `doom-overlay/` | 覆盖层中的 Doom | 带覆盖层的 `ui.custom` |
| **提供商** |||
| `custom-provider-anthropic/` | 自定义 Anthropic 代理 | `registerProvider` |
| `custom-provider-gitlab-duo/` | GitLab Duo 集成 | 带 OAuth 的 `registerProvider` |
| `jev-router.ts` | 把规划与实现路由到不同模型的虚拟模型 | `registerVirtualModel` |
| **消息与通信** |||
| `message-renderer.ts` | 自定义消息渲染 | `registerMessageRenderer`, `sendMessage` |
| `entry-renderer.ts` | 只在 TUI 显示的自定义条目渲染 | `registerEntryRenderer`, `appendEntry` |
| `event-bus.ts` | 扩展间事件 | `pi.events` |
| **会话元数据** |||
| `session-name.ts` | 为选择器命名会话 | `setSessionName`, `getSessionName` |
| `bookmark.ts` | 为 /tree 标记条目 | `setLabel` |
| **杂项** |||
| `commands.ts` | 列出可用的斜杠命令 | `getCommands` |
| `dynamic-resources/` | 在运行时添加技能、提示词和主题 | `on("resources_discover")` |
| `inline-bash.ts` | 展开用户提示词中的内联 `!{command}` | `on("input")`, `exec` |
| `bash-spawn-hook.ts` | 执行前调整 bash 命令、cwd 和 env | `createBashTool`, `spawnHook` |
| `with-deps/` | 带 npm 依赖的扩展 | 带 `package.json` 的包结构 |