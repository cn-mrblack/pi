# 自定义提供商

提供商扩展把 Pi 连接到需要自定义认证、模型发现、请求处理或流式输出的模型服务。服务已经说某种受支持的 API 时,改为在 `models.json` 中配置它。

提供商扩展运行在 Pi 内部,能检查凭据、提示词、工具定义、模型响应和用量。把它们当作受信代码,避免记录密钥或提供商载荷的日志。

## 选择最小的集成

| 需求 | 使用 |
|---|---|
| 在受支持的 API 后添加模型 | [`models.json`](models.md) |
| 更改现有提供商端点或请求头 | `models.json` 或小型提供商扩展 |
| 动态发现模型 | 带 `refreshModels` 的提供商 |
| 添加 `/login` 流程 | 带原生或旧式 OAuth 配置的提供商 |
| 实现不受支持的线路协议 | 带 `stream` 或 `streamSimple` 的提供商 |

提供商扩展是一个[扩展](extensions.md),因此遵循相同的加载、信任、重载和错误行为。

## 注册提供商

在扩展工厂中调用 `pi.registerProvider()`。Pi 等待异步工厂完成后再继续启动,因此在那里注册的提供商可用于启动时的模型选择和 `pi --list-models`。

有两种注册形式:

- 从 `@earendil-works/pi-ai` 注册一个完整的 `Provider`,获得原生认证、过滤、发现、刷新和流式行为。
- 用 `ProviderConfig` 注册提供商名,即现有扩展使用的旧式配置形式。

新的集成超出静态端点和模型元数据时,优先用完整提供商。Pi 把 `models.json` 的覆盖项组合在已注册的原生提供商之上。

只为现有提供商注册 `baseUrl` 或 `headers`,会保留它的内置模型。旧式形式中给出 `models` 会在聊天、图像和分类器操作上替换该提供商的模型。省略 `type` 表示 `"chat"`;图像和分类器模型需要显式的判别字段。它们的实现来自按 `api` 键索引的 `images` 和 `classifiers` 字段;内置图像或分类器 API(如 `typesafe-system-one`)上的模型不需要它们。其他类型的内置 API 上的模型会被拒绝。

### 重定向现有提供商

只注册应该改变的字段。这会保留提供商的内置目录、认证、API 实现和兼容性设置:

```typescript
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerProvider("anthropic", {
    baseUrl: "https://gateway.example.com/anthropic",
    headers: {
      "X-Gateway-Key": "$GATEWAY_API_KEY",
    },
  });
}
```

这种形式用于保留上游协议的代理或网关。不要把内置模型列表复制进扩展,否则一个小的端点覆盖会变成可能漂移的目录替换。

### 注册兼容端点

服务实现了受支持的协议但有自己的模型目录时,注册该端点以及服务实际暴露的模型:

```typescript
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.registerProvider("acme", {
    name: "Acme AI",
    baseUrl: "https://api.acme.example/v1",
    apiKey: "$ACME_API_KEY",
    api: "openai-completions",
    models: [
      {
        type: "chat",
        id: "acme-chat",
        name: "Acme Chat",
        reasoning: false,
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 128000,
        maxTokens: 8192,
      },
    ],
  });
}
```

这种情况不需要可执行的扩展行为时,优先用 `models.json`。注册依赖运行时发现、自定义认证,或与其他扩展特性共享代码时用扩展。

### 注册混合操作的模型

混合操作的提供商可以把非聊天模型及它们的实现一起注册:

```typescript
pi.registerProvider("media-tools", {
  apiKey: "$MEDIA_TOOLS_API_KEY",
  models: [
    {
      type: "image",
      id: "image-v1",
      name: "Image V1",
      api: "media-images",
      baseUrl: "https://media.example.com/v1",
      input: ["text"],
      output: ["image"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    },
    {
      type: "classifier",
      id: "classifier-v1",
      name: "Classifier V1",
      api: "media-classifier",
      baseUrl: "https://media.example.com/v1",
      input: ["text"],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 64000,
    },
  ],
  images: {
    "media-images": { generateImages: async (model, context, options) => result },
  },
  classifiers: {
    "media-classifier": { classify: async (model, context, options) => result },
  },
});
```

模型级的 `baseUrl` 优先于提供商端点。没有给出 `models` 列表时,每种操作的内置模型仍然注册。不同操作中相同的模型 ID 仍然互相区分,包括它们各自的模型级请求头。

初次加载扩展之后的调用立即生效。用 `pi.unregisterProvider()` 移除动态提供商,并恢复它替换掉的内置行为。

完整注册示例见纳入检查的 [GitLab Duo 提供商](../../examples/extensions/custom-provider-gitlab-duo/),它把流式输出委托给内置 API 实现。

## 提供认证

静态提供商可以从字面量、环境插值或命令解析 API key。这些值使用与 `models.json` 相同的语法:

- `$NAME` 和 `${NAME}` 读取环境变量。
- 开头的 `!command` 使用命令输出。
- `$$` 输出一个字面的 `$`。
- `$!` 输出一个字面的前置 `!`。

集成需要存储的凭据、自定义解析、提供商范围内的环境,或多种登录方式时,用原生提供商认证。

OAuth 提供商提供显示名、登录流程、token 刷新和访问令牌解析。注册后它出现在 `/login` 中,Pi 把返回的凭据存储在 `~/.pi/agent/auth.json`。

OAuth 回调与 UI 无关。它们可以打开授权 URL、显示设备码、报告进度、请求输入,或让用户选择登录方式。网络请求期间要处理取消和传入的中止信号。

按 Enter(`tui.select.confirm`)打开设备登录 URL 并复制代码,或手动登录。提供商可以在 `onDeviceCode` 或原生 `AuthEvent` 通知中用 `openBrowserOnConfirm: false` 或 `copyCodeOnConfirm: false` 禁用其中任一动作。

绝不把访问令牌、刷新令牌、授权头或完整的提供商响应写进普通日志。

## 提供并刷新模型

每个模型都需要 ID、显示名、输入能力和成本元数据。聊天和分类器模型还需要上下文窗口;聊天模型需要输出上限和推理支持;图像模型声明它们的输出模态。除非某个模型需要覆盖,在提供商级别选择 API 实现。

希望 Pi 保持闲置的提示词缓存温暖时,把 `promptCache.short` 或 `promptCache.long` 设为提供商尽力而为的缓存存活秒数。不设置它们即对该保留层级禁用缓存预热。

目录把同一模型列出多次,或列出了用户很少想要的条目时,设置 `rank` 和 `label`。`/model` 和 `/scoped-models` 在模型 ID 旁显示 `label`,模型搜索也会匹配它。更高的 `rank`(默认 0)把该模型排在相似的搜索匹配之下,而明显更好的匹配仍然胜出。`--list-models` 在每个提供商内按 rank 排序;模糊的 `--model` 模式匹配到多个模型时先选 rank 最低的。例如 Pi 的 llama.cpp 提供商把它的条目标为 `preset` 和 `hf cache`,并把某个预设模型文件的缓存副本排在该预设之下。

`rank` 是所有提供商共用的一把尺,不是你提供商内部的顺序:搜索和 `--model` 会跨不同提供商的模型比较它。rank 为 1 的模型排在每个未设置 `rank` 的提供商的相似匹配之下;没有提供商前缀的模糊 `--model` 模式只在没有更低 rank 的模型匹配时才选它。只给对所有人都是次选的条目设 rank,如重复项和辅助模型。

兼容性标志描述的是受支持 API 中已验证的差异。不要仅因为某个端点声称兼容就启用它们。

对照真实服务器确认请求字段和响应行为。

可用目录来自在线服务时用 `refreshModels`。把 `context.signal` 传给阻塞 I/O,调用方因此能取消刷新。

两种注册形式的刷新契约不同:

- 完整的 `Provider` 不返回东西。它调用 `context.publish({ update })` 装入提供商拥有的模型状态,之后它的同步 `getModels()` 暴露最新列表。
- 旧式 `ProviderConfig.refreshModels` 返回混合操作的模型定义。Pi 用返回列表替换该注册的活动模型,并应用任何请求的持久化。

只在数据应跨运行保留时才发布持久化的目录数据。像 llama.cpp 这样的在线服务可以更新它的内存列表而不持久化;远程目录可以保留一份快照供离线启动使用。

## 复用受支持的流式 API

提供商协议匹配 Pi AI 的某个 API 实现时,就用它。

受支持的实现覆盖 Anthropic Messages、OpenAI Chat Completions 和 Responses、Google Generative AI 和 Vertex、Azure OpenAI Responses、Mistral Conversations,以及 Bedrock Converse。

提供商仍可以自定义认证、base URL、请求头、模型过滤和发现,同时把请求转换和流式输出委托给现有的 API 实现。

这比复制一份流实现更安全,因为它保留了 Pi 的消息转换、工具处理、用量记账、取消和兼容性行为。

## 实现自定义流式输出

没有现有 API 实现能表示该服务时,才实现 `streamSimple`。先研究 [`packages/ai/src/api`](https://github.com/earendil-works/pi/tree/main/packages/ai/src/api) 下的实现。

流收到一个归一化的 `TranscriptContext`。系统提示词和工具声明在对话记录的系统消息里,因此用 `getCurrentSystemPrompt(context.messages)` 和 `getCurrentTools(context.messages)` 读取它们,而不是期待 `context.systemPrompt` 或 `context.tools`。支持对话中途系统消息的模型可以把它们放在原位;否则调用 `collapseSystemMessages(context)`,把后面的系统消息折叠进开头那条。

自定义流必须:

1. 创建一条助手消息,包含提供商、模型、时间戳、待定的停止原因、内容和全零用量。
2. 请求准备成功后,在内容事件之前输出一个 `start` 事件。
3. 更新消息,同时输出配对的文本、思考和工具调用事件。
4. 最终确定用量、成本、内容和停止原因。
5. 输出恰好一个终态的 `done` 或 `error` 事件并关闭流。
6. 把取消转换为中止的结果。

请求准备可能在 `start` 之前失败;这种情况流可以直接以 `error` 终止。缺少请求认证时,也可能在返回流之前就同步抛出。

内容索引指向助手消息中的块。在输出其 `partial` 字段暴露该状态的事件之前更新每个块。工具调用参数到 `toolcall_end` 时必须包含有效的已解析输入。

流还必须遵循通过 `SimpleStreamOptions` 传入的请求埋点:

- 发送提供商请求前调用 `options.onPayload`,并使用它返回的任何替换载荷。
- 收到响应后、消费其 body 之前调用 `options.onResponse`。
- 在归一化每个已解析的提供商事件之前,等待 `options.onProviderStreamEvent?.(providerEvent, model)`。
- 透传中止信号和提供商范围内的环境。

这些钩子支撑扩展的请求检查、响应头事件和提供商流观察。省略它们会让该提供商的行为与 Pi 的内置提供商不同。

## 报告失败和用量

设置具体的终态停止原因。错误和中止的消息需要 `errorMessage`;成功的消息需要准确的输入、输出、缓存、总 token 和成本值。

Pi 能在识别出的上下文溢出错误后压缩并重试。服务使用未知消息时,只在专门处理它的 `message_end` 处理器中,把该提供商的溢出响应归一化为 `context_length_exceeded`。

不要把速率限制或暂时的提供商失败改写为上下文溢出。那些失败使用 Pi 的正常重试行为。

## 测试集成

至少测试:

- 普通和空的文本响应
- 工具调用和工具结果
- 支持时的图像输入和图像工具结果
- 用量和成本记账
- 中止行为
- 上下文溢出
- 格式错误或不完整的流
- Unicode 边界
- 跨提供商的会话交接
- 认证刷新和取消

内置提供商期望的行为由 [`packages/ai/test`](https://github.com/earendil-works/pi/tree/main/packages/ai/test) 下的提供商测试定义。改造相关的测试套件,而不是只依赖手动提示词。

开发时直接运行扩展,之后把它移到会被发现的扩展位置,或通过 [Pi 包](packages.md)分发。在活动会话中更改了已发现的提供商扩展后运行 `/reload`。