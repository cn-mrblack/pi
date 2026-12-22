# @earendil-works/pi-ai

[English](README.en.md) | [简体中文](README.md)

统一的多提供商 LLM API:提供商集合、自动认证解析、token 与成本跟踪,以及简单的上下文持久化和会话中途交接给其他模型。

**注意:**对话目录只包含支持工具调用(function calling)的模型,这对 agent 工作流是必需的。图像目录和决策模型目录用各自操作的能力。

## 目录

- [支持的提供商](#supported-providers)
- [安装](#installation)
- [快速开始](#quick-start)
- [提供商与模型](#providers-and-models)
  - [提供商工厂](#provider-factories)
  - [全部内置提供商](#all-built-in-providers)
  - [查询模型](#querying-models)
  - [静态目录读取](#static-catalog-reads)
  - [动态提供商](#dynamic-providers)
- [认证](#auth)
  - [认证的解析方式](#how-auth-resolves)
  - [转换请求头](#transforming-request-headers)
  - [客户端身份](#client-identity)
  - [凭据存储](#credential-store)
  - [环境变量](#environment-variables)
- [工具](#tools)
  - [定义工具](#defining-tools)
  - [处理工具调用](#handling-tool-calls)
  - [流式接收部分 JSON 的工具调用](#streaming-tool-calls-with-partial-json)
  - [校验工具参数](#validating-tool-arguments)
  - [完整事件参考](#complete-event-reference)
- [图像输入](#image-input)
- [图像生成](#image-generation)
- [分类](#classification)
- [思考/推理](#thinkingreasoning)
  - [统一接口](#unified-interface-streamsimplecompletesimple)
  - [提供商专属选项](#provider-specific-options-streamcomplete)
  - [流式接收思考内容](#streaming-thinking-content)
- [停止原因](#stop-reasons)
- [遥测](#telemetry)
- [错误处理](#error-handling)
  - [中止请求](#aborting-requests)
  - [中止后继续](#continuing-after-abort)
  - [调试提供商载荷](#debugging-provider-payloads)
  - [观察提供商流事件](#observing-provider-stream-events)
- [自定义提供商](#custom-providers)
  - [createProvider()](#createprovider)
  - [直接调用 API 实现](#calling-api-implementations-directly)
  - [OpenAI 兼容性设置](#openai-compatibility-settings)
- [用于测试的 Faux 提供商](#faux-provider-for-tests)
- [跨提供商交接](#cross-provider-handoffs)
- [系统消息](#system-messages)
- [上下文序列化](#context-serialization)
- [浏览器用法](#browser-usage)
- [打包与 Tree Shaking](#bundling-and-tree-shaking)
- [OAuth 提供商](#oauth-providers)
  - [Vertex AI](#vertex-ai)
  - [CLI 登录](#cli-login)
  - [编程式 OAuth](#programmatic-oauth)
- [从旧的全局 API 迁移](#migrating-from-the-old-global-api)
- [开发](#development)
- [许可](#license)

<a id="supported-providers"></a>

## 支持的提供商

- **OpenAI**(含 Decisions 决策模型 API)
- **Ant Ling**
- **Azure OpenAI (Responses)**
- **OpenAI Codex**(ChatGPT Plus/Pro 套餐,需要 OAuth,见下文)
- **Radius**(API key 或 OAuth,带动态刷新的网关目录)
- **TypeSafe**(System One 决策模型 API)
- **DeepSeek**
- **NVIDIA NIM**
- **Anthropic**
- **Google**
- **Vertex AI**(通过 Vertex AI 使用 Gemini)
- **Mistral**
- **Groq**
- **Cerebras**
- **Cloudflare AI Gateway**
- **Cloudflare Workers AI**
- **xAI**
- **OpenRouter**
- **Vercel AI Gateway**
- **ZAI Coding Plan (Global)**(另有独立的中国提供商)
- **MiniMax**(另有独立的中国提供商)
- **Together AI**
- **Baseten**
- **Hugging Face**
- **Moonshot AI**(另有独立的中国提供商)
- **GitHub Copilot**(需要 OAuth,见下文)
- **Amazon Bedrock**
- **OpenCode Zen**
- **OpenCode Go**
- **Fireworks**(使用兼容 OpenAI 和 Anthropic 的 API)
- **Kimi For Coding**(Moonshot AI 套餐端点,使用兼容 Anthropic 的 API)
- **Meta**(Model API,使用兼容 OpenAI Responses 的 API)
- **Qwen Token Plan**(Team 和 Individual 两个独立提供商,各自还有中国提供商)
- **Xiaomi MiMo**(默认用 API 计费端点,另有 `cn`/`ams`/`sgp` 区域的 Token Plan 提供商)
- **任何兼容 OpenAI 的 API**:Ollama、vLLM、LM Studio 等

<a id="installation"></a>

## 安装

```bash
npm install @earendil-works/pi-ai
```

工具参数是 JSON Schema。示例用 `@earendil-works/pi-schema` 构建它们,它同时给参数定类型(`npm install @earendil-works/pi-schema`);TypeBox schema 和普通 JSON Schema 对象同样可用。

<a id="quick-start"></a>

## 快速开始

你先建好一个 `Models` 提供商集合,再顺着它流式调用。最快的起步方式注册全部内置提供商;在意打包体积的应用改为逐个注册需要的提供商(见[提供商工厂](#provider-factories)和[打包与 Tree Shaking](#bundling-and-tree-shaking))。

```typescript
import { type Context, type Tool } from '@earendil-works/pi-ai';
import { builtinModels } from '@earendil-works/pi-ai/providers/all';
import { obj, opt, str } from '@earendil-works/pi-schema';

// A Models collection with every built-in provider registered
const models = builtinModels();

// Sync lookup against the collection
const model = models.getModel('openai', 'gpt-4o-mini')!;

// Define tools with JSON Schema; pi-schema's builders also type the arguments
const tools: Tool[] = [{
  name: 'get_time',
  description: 'Get the current time',
  parameters: obj({
    timezone: opt(str({ description: 'Optional timezone (e.g., America/New_York)' }))
  })
}];

// Build a conversation context (easily serializable and transferable between models)
const context: Context = {
  systemPrompt: 'You are a helpful assistant.',
  messages: [{ role: 'user', content: 'What time is it?', timestamp: Date.now() }],
  tools
};

// Option 1: Streaming with all event types.
// Auth resolves through the provider (OPENAI_API_KEY from the environment here).
const s = models.stream(model, context);

for await (const event of s) {
  switch (event.type) {
    case 'start':
      console.log(`Starting with ${event.partial.model}`);
      break;
    case 'text_start':
      console.log('\n[Text started]');
      break;
    case 'text_delta':
      process.stdout.write(event.delta);
      break;
    case 'text_end':
      console.log('\n[Text ended]');
      break;
    case 'thinking_start':
      console.log('[Model is thinking...]');
      break;
    case 'thinking_delta':
      process.stdout.write(event.delta);
      break;
    case 'thinking_end':
      console.log('[Thinking complete]');
      break;
    case 'toolcall_start':
      console.log(`\n[Tool call started: index ${event.contentIndex}]`);
      break;
    case 'toolcall_delta':
      // Partial tool arguments are being streamed
      const partialCall = event.partial.content[event.contentIndex];
      if (partialCall.type === 'toolCall') {
        console.log(`[Streaming args for ${partialCall.name}]`);
      }
      break;
    case 'toolcall_end':
      console.log(`\nTool called: ${event.toolCall.name}`);
      console.log(`Arguments: ${JSON.stringify(event.toolCall.arguments)}`);
      break;
    case 'done':
      console.log(`\nFinished: ${event.reason}`);
      break;
    case 'error':
      console.error(`Error: ${event.error.errorMessage}`);
      break;
  }
}

// Get the final message after streaming, add it to the context
const finalMessage = await s.result();
context.messages.push(finalMessage);

// Handle tool calls if any
const toolCalls = finalMessage.content.filter(b => b.type === 'toolCall');
for (const call of toolCalls) {
  const result = call.name === 'get_time'
    ? new Date().toLocaleString('en-US', {
        timeZone: call.arguments.timezone || 'UTC',
        dateStyle: 'full',
        timeStyle: 'long'
      })
    : 'Unknown tool';

  // Add tool result to context (supports text and images)
  context.messages.push({
    role: 'toolResult',
    toolCallId: call.id,
    toolName: call.name,
    content: [{ type: 'text', text: result }],
    isError: false,
    timestamp: Date.now()
  });
}

// Continue if there were tool calls
if (toolCalls.length > 0) {
  const continuation = await models.complete(model, context);
  context.messages.push(continuation);
  console.log('After tool execution:', continuation.content);
}

console.log(`Total tokens: ${finalMessage.usage.input} in, ${finalMessage.usage.output} out`);
console.log(`Cost: $${finalMessage.usage.cost.total.toFixed(4)}`);

// Option 2: Get complete response without streaming
const response = await models.complete(model, context);

for (const block of response.content) {
  if (block.type === 'text') {
    console.log(block.text);
  } else if (block.type === 'toolCall') {
    console.log(`Tool: ${block.name}(${JSON.stringify(block.arguments)})`);
  }
}
```

`usage.cost.totalFromProvider` 在 `usage.cost.total` 是提供商上报的计费成本时为 `true`,在它由模型目录费率估算得出时为 `false`。缺失的值(例如这个字段存在之前录制的会话)同样算作 `false`。

本 README 余下的代码片段都假定有一个像这样建好的 `models` 集合(相关提供商已注册)。

`usage.cost.total` 是当前能拿到的最好的总成本。对 OpenRouter 的对话响应,它用 OpenRouter 上报的成本,同时包含 OpenRouter 的收费和 BYOK 请求的上游推理成本。提供商计费不可用或无效时,回退到模型目录的费率。`input`、`output`、`cacheRead` 和 `cacheWrite` 这几个成本分量仍是目录估算值,加起来未必等于提供商上报的总额。

<a id="providers-and-models"></a>

## 提供商与模型

**提供商**是运行时单位:它拥有自己的模型目录、认证(API key 解析、OAuth 流程)和流式行为。`Models` 集合持有这些提供商,并把每个请求路由到拥有该模型的提供商。

提供商内部共享 **API 实现**(线路协议):Anthropic 模型用 `anthropic-messages`,OpenAI 用 `openai-responses`,而 xAI、Groq、Cerebras、OpenRouter 和大多数其他提供商共享 `openai-completions`。混合 API 的提供商(GitHub Copilot、OpenCode Zen)按模型派发。

<a id="provider-factories"></a>

### 提供商工厂

只需要部分提供商的应用,每个内置提供商都有一个工厂,各自是一个子路径导入,只拉进该提供商的目录:

```typescript
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';
import { amazonBedrockProvider } from '@earendil-works/pi-ai/providers/amazon-bedrock';
// ...one module per provider in the Supported Providers list

const models = createModels();
models.setProvider(anthropicProvider());
models.setProvider(openrouterProvider());
```

提供商工厂导入自己的模型目录和一个懒加载的 API 包装器,不导入其他提供商。有打包器分块时,SDK 实现(`@anthropic-ai/sdk`、`openai`、`@google/genai` 等)留在懒加载的分块里,第一次请求用到该 API 的模型时才加载。

<a id="all-built-in-providers"></a>

### 全部内置提供商

想要全部的应用(如快速开始):

```typescript
import { builtinModels } from '@earendil-works/pi-ai/providers/all';

const models = builtinModels(); // a Models collection with every built-in provider registered
```

它会导入所有目录和每个内置提供商工厂,是体积大、显式的入口点。`builtinModels()` 接受与 `createModels()` 相同的选项(`credentials`、`authContext`);想注册到自己的集合上时,用 `builtinProviders()` 拿提供商数组。

<a id="querying-models"></a>

### 查询模型

读取是同步的,返回最近已知的列表:

```typescript
const providers = models.getProviders();           // registered Provider objects
const provider = models.getProvider('anthropic');  // one provider

const all = models.getModels();                    // every chat model across providers
const anthropicModels = models.getModels('anthropic');
const model = models.getModel('anthropic', 'claude-sonnet-4-5');

for (const m of anthropicModels) {
  console.log(`${m.id}: ${m.name}`);
  console.log(`  API: ${m.api}`);
  console.log(`  Context: ${m.contextWindow} tokens`);
  console.log(`  Vision: ${m.input.includes('image')}`);
  console.log(`  Reasoning: ${m.reasoning}`);
}
```

不限定类型的读取 `getModels()`/`getModel()`/`getAvailable()` 返回能与 `stream()` 一起用的对话模型(`Model<Api>`)。`*OfType` 读取返回某一种模型类型,`getAllModels()`/`getAllAvailable()` 把所有类型作为 `AnyModel` 返回:

```typescript
const images = models.getModelsOfType('image', 'openrouter');           // ImageModel[]
const flux = models.getModelOfType('image', 'openrouter', 'black-forest-labs/flux.2-pro');
const jev = models.getModelOfType('classifier', 'typesafe', 'jev-latest');
const availableImages = await models.getAvailableOfType('image');
const everything = models.getAllModels();                               // AnyModel[]
```

模型的 `type` 决定哪种操作接受它:对话模型走流式,`type: "image"` 的模型生成图像,`type: "classifier"` 的模型对结构化状态做分类。对话模型上 `type` 是可选的,所以没有 `type` 的模型就是对话模型。不要直接比较 `type`;用 `isModelType()` 收窄混合列表,或用 `getModelType()` 读出生效的类型:

```typescript
import { isModelType } from '@earendil-works/pi-ai';

for (const model of models.getAllModels()) {
  if (isModelType(model, 'image')) {
    // model: ImageModel<ImageApi>
  }
}
```

ID 在每个提供商和类型内唯一;同一个上游模型可能为不同操作各有条目。在提供商上,`getModels()` 返回对话模型,可选的 `getAllModels()` 返回所有类型;只有对话模型的提供商可以省略它。

动态列出的对话模型类型为 `Model<Api>`。需要按 API 给出选项类型时,用 `hasApi()` 守卫收窄:

```typescript
import { hasApi } from '@earendil-works/pi-ai';

const m = models.getModel('anthropic', 'claude-sonnet-4-5');
if (m && hasApi(m, 'anthropic-messages')) {
  // m: Model<'anthropic-messages'> — stream options fully typed
  models.stream(m, context, { thinkingEnabled: true, thinkingBudgetTokens: 2048 });
}
```

<a id="static-catalog-reads"></a>

### 静态目录读取

工具如果需要直接拿到生成出来的内置目录、带完整字面量类型(提供商和模型 ID 能自动补全),且不依赖任何集合:

```typescript
import {
  getAllBuiltinModels,
  getBuiltinClassifierModel,
  getBuiltinClassifierModels,
  getBuiltinImageModel,
  getBuiltinImageModels,
  getBuiltinModel,
  getBuiltinModels,
  getBuiltinProviders,
} from '@earendil-works/pi-ai/providers/all';

const model = getBuiltinModel('openai', 'gpt-4o-mini'); // typed Model<'openai-responses'>
const radius = getBuiltinModel('radius', 'deepseek-v4.1-flash');   // typed Model<'pi-messages'>
const flux = getBuiltinImageModel('openrouter', 'black-forest-labs/flux.2-pro');
const jev = getBuiltinClassifierModel('typesafe', 'jev-latest');
const providers = getBuiltinProviders();
const openrouterChat = getBuiltinModels('openrouter');        // Model[]
const openrouterImages = getBuiltinImageModels('openrouter'); // ImageModel[]
const typesafeClassifiers = getBuiltinClassifierModels('typesafe'); // ClassifierModel[]
const openrouterAll = getAllBuiltinModels('openrouter');      // AnyModel[]
```

<a id="dynamic-providers"></a>

### 动态提供商

提供商可以有动态模型列表(llama.cpp 服务器、实时的 OpenRouter 列表)。读取保持同步;拉取是一个显式的异步动作:

```typescript
// getModels() returns the last-known list (empty before the first refresh)
await models.refresh({ providers: ['llamacpp'] }); // refresh one provider
await models.refresh();                            // refresh all providers concurrently, best-effort
const fresh = models.getModel('llamacpp', 'qwen3-30b');
```

静态内置提供商的 `refresh()` 是空操作。Radius 既是静态也是动态:它自带公开的 `radius.pi.dev` 目录供同步查询,用已配置的认证刷新时再叠加缓存和新拉的 `/v1/config` 模型。构建动态提供商见 [createProvider()](#createprovider)。

<a id="auth"></a>

## 认证

每个提供商都管自己的认证:API key 怎么解析(已存凭据、环境变量、AWS profile 或 gcloud ADC 这类环境来源),以及受支持时的 OAuth 登录/刷新流程。

<a id="how-auth-resolves"></a>

### 认证的解析方式

调用 `models.stream()` 时,集合通过拥有该模型的提供商解析认证,并合并进请求。显式的按请求值总是优先:

```typescript
// Resolved through the provider (env var, stored credential, OAuth token):
await models.complete(model, context);

// Explicit key wins over anything the provider would resolve:
await models.complete(model, context, { apiKey: 'sk-explicit' });
```

可以在不发请求的情况下查看解析结果。传提供商 ID 得到该提供商范围内的认证;传模型则会带上它的静态 `model.headers`:

```typescript
const providerAuth = await models.getAuth(model.provider);
const modelAuth = await models.getAuth(model);

if (modelAuth) {
  console.log(`configured via ${modelAuth.source}`); // e.g. "ANTHROPIC_API_KEY", "OAuth", "stored credential"
  console.log(modelAuth.auth.headers);              // Provider auth headers + model.headers
} else {
  console.log('not configured');
}
```

两个重载都会解析凭据、必要时刷新过期的 OAuth,并可能返回由认证推导出的 `apiKey`、`headers` 或 `baseUrl`。未配置的提供商时 `getAuth()` 解析为 `undefined`;确实出问题时以 `ModelsError` reject(`"oauth"`:token 刷新失败,凭据保留以便重新登录;`"auth"`:key 解析或凭据存储失败)。请求路径把同样的失败作为流错误呈现。

`getAuth()`、`checkAuth()`、`getAvailable()`、登录和登出都能通过各自的选项或交互对象接受可选的调用方取消,没有传入信号时不设上限。提供商的 `login`、`ApiKeyAuth.check`、`ApiKeyAuth.resolve` 和 `OAuthAuth.refresh` 实现总能收到一个具体的信号,阻塞工作必须响应该信号。

<a id="transforming-request-headers"></a>

### 转换请求头

`Models.stream()`、`complete()`、`streamSimple()` 和 `completeSimple()` 接受只有 Models 才有的 `transformHeaders` 选项。它在提供商认证、`model.headers` 和显式的 `options.headers` 合并之后、派发到提供商之前运行一次:

```typescript
const response = await models.completeSimple(model, context, {
  headers: { "X-Client": "my-app" },
  transformHeaders: async (headers) => ({
    ...headers,
    "X-Request-ID": crypto.randomUUID(),
  }),
});
```

顺序是:

```text
provider auth headers -> model.headers -> explicit options.headers -> transformHeaders -> Provider.stream*()
```

请求头名字按大小写不敏感合并。显式请求头覆盖认证/模型的请求头,转换拥有最终控制权;某个请求头返回 `null` 会抑制下层支持删除的默认值。

`transformHeaders` 属于 `Models`,不属于 `Provider`。`Models` 的实现必须消费它,并在调用 `Provider.stream*()` 前移除它。提供商实现照旧收到普通的 `ApiStreamOptions` 或 `SimpleStreamOptions`,从不自己处理这个转换。用这个选项,不要在 `stream*()` 前先调 `getAuth(model)`,那样会把请求认证解析两次。

<a id="client-identity"></a>

### 客户端身份

`identity` 控制请求向提供商表明调用方应用身份的方式。可以在 `createModels()` 上设为默认值,也可以按请求设置;请求里的字段逐个覆盖 `Models` 的默认字段:

```typescript
const models = createModels({
  identity: {
    userAgent: 'detailed',
    version: '2.1.0',
    attribution: { name: 'my-app', url: 'https://my-app.example', categories: ['cloud-agent'] },
  },
});

await models.completeSimple(model, context, { identity: { attribution: null } });
```

- `userAgent`:`"detailed"`(默认)发送 `pi/<version> (<platform>; <runtime>; <arch>) <client>`,`"short"` 发送 `pi <client>`,`{ custom: "..." }` 发送给定的值。在 Bedrock 上,这个值追加到 AWS SDK 的 user agent 后面。
- `version`:详细版 `User-Agent` 里的版本号。默认:pi-ai 的版本。
- `client`:追加到 `"detailed"` 和 `"short"` `User-Agent` 值末尾的产品标识:一个不含空格的 token,可以带版本(`my-app`、`my-app/1.2`)。空字符串不追加任何内容。默认:`"pi-ai"`。
- `attribution`:提供商的归因请求头。缺席(默认)或 `null` 都不发送;`null` 同时关掉合并身份带来的归因。`{ name, url, categories? }` 映射到各提供商的请求头:
  - OpenRouter:`HTTP-Referer: <url>`(应用在 OpenRouter 排名里的身份,按来源分组)、`X-OpenRouter-Title: <name>` 和 `X-OpenRouter-Categories`(逗号分隔)。
  - NVIDIA NIM:`X-BILLING-INVOKE-ORIGIN: <name>`,首字母大写。
  - OpenCode:`x-opencode-client: <name>`。

  `PI_ATTRIBUTION` 是 pi 自己的:`{ name: "pi", url: "https://pi.dev", categories: ["cli-agent"] }`。

身份请求头的优先级低于提供商、模型和请求的请求头,所以配置过的请求头会胜出,请求头设为 `null` 会移除一个。固定发送某个客户端身份的提供商(如 GitHub Copilot 和 Anthropic OAuth)保持原样。`withClientIdentity(models, identity)` 返回一个 `Models`(或 `MutableModels`)的包装器,它的请求用 `identity` 覆盖创建该 `Models` 时的身份,适合从宿主那里收到 `Models` 的库。`identity` 是纯 JSON,可以和其他请求选项一起持久化。

<a id="credential-store"></a>

### 凭据存储

已存的凭据(交互式输入的 API key、OAuth token)放在 `CredentialStore` 里,每个提供商一条带类型标记的凭据。pi-ai 自带内存实现作为默认;应用注入持久化存储:

```typescript
import { createModels, type CredentialStore } from '@earendil-works/pi-ai';

const models = createModels({ credentials: myFileBackedStore });
// builtinModels() takes the same options:
// const models = builtinModels({ credentials: myFileBackedStore });
```

契约很小:`read(providerId)`、返回非机密 `{ providerId, type }` 元数据的 `list()`、`modify(providerId, fn)`(唯一的写入路径,一个串行化的读-改-写)和 `delete(providerId)`。每个操作都接受可选的取消选项。枚举不得解析机密,也不得执行已配置的 key 命令。OAuth token 刷新在 `modify` 内进行,所以并发请求和进程不会把轮换过的 token 刷新两次。一条已存凭据*拥有*它的提供商:只有在什么都没存时才查环境变量,刷新失败也绝不会悄悄回退到环境里的 key。

API key 凭据用与 pi 的 `auth.json` 相同的类型标记,并可以带提供商范围内的环境/配置值:

```typescript
const credential = {
  type: 'api_key',
  key: '...',
  env: {
    CLOUDFLARE_ACCOUNT_ID: 'account-id',
    CLOUDFLARE_GATEWAY_ID: 'gateway-id'
  }
} as const;
```

<a id="environment-variables"></a>

### 环境变量

内置提供商解析这些环境变量(Node.js;浏览器里显式传 `apiKey`):

| 提供商 | 环境变量 |
|----------|------------------------|
| OpenAI | `OPENAI_API_KEY` |
| Ant Ling | `ANT_LING_API_KEY` |
| Azure OpenAI | `AZURE_OPENAI_API_KEY` + `AZURE_OPENAI_BASE_URL`(例如 `https://{resource}.ai.azure.com`)或 `AZURE_OPENAI_RESOURCE_NAME`。支持 `*.openai.azure.com`、`*.cognitiveservices.azure.com` 和 `*.ai.azure.com`;根端点自动规整为 `/openai/v1`。可选:`AZURE_OPENAI_API_VERSION`(默认 `v1`)、`AZURE_OPENAI_DEPLOYMENT_NAME_MAP`。 |
| Anthropic | `ANTHROPIC_API_KEY` 或 `ANTHROPIC_OAUTH_TOKEN` |
| Radius | `RADIUS_API_KEY` |
| TypeSafe | `TYPESAFE_API_KEY` |
| DeepSeek | `DEEPSEEK_API_KEY` |
| NVIDIA NIM | `NVIDIA_API_KEY` |
| Google | `GEMINI_API_KEY` |
| Vertex AI | `GOOGLE_CLOUD_API_KEY`,或 `GOOGLE_CLOUD_PROJECT`(或 `GCLOUD_PROJECT`)+ `GOOGLE_CLOUD_LOCATION` + ADC |
| Mistral | `MISTRAL_API_KEY` |
| Groq | `GROQ_API_KEY` |
| Cerebras | `CEREBRAS_API_KEY` |
| Cloudflare AI Gateway | `CLOUDFLARE_API_KEY` + `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_GATEWAY_ID` |
| Cloudflare Workers AI | `CLOUDFLARE_API_KEY` + `CLOUDFLARE_ACCOUNT_ID` |
| xAI | `XAI_API_KEY` |
| Fireworks | `FIREWORKS_API_KEY` |
| Together AI | `TOGETHER_API_KEY` |
| Baseten | `BASETEN_API_KEY` |
| OpenRouter | `OPENROUTER_API_KEY` |
| Vercel AI Gateway | `AI_GATEWAY_API_KEY` |
| ZAI Coding Plan (Global) | `ZAI_API_KEY` |
| ZAI Coding Plan (China) | `ZAI_CODING_CN_API_KEY` |
| MiniMax (Global) | `MINIMAX_API_KEY` |
| MiniMax (China) | `MINIMAX_CN_API_KEY` |
| Moonshot AI / Moonshot AI (China) | `MOONSHOT_API_KEY` |
| Hugging Face | `HF_TOKEN` |
| OpenCode Zen / OpenCode Go | `OPENCODE_API_KEY` |
| Kimi For Coding | `KIMI_API_KEY` |
| Meta | `META_API_KEY` |
| Qwen Token Plan (Team) | `QWEN_TOKEN_PLAN_TEAM_API_KEY` |
| Qwen Token Plan (Individual) | `QWEN_TOKEN_PLAN_INDIVIDUAL_API_KEY` |
| Qwen Token Plan (Team, China) | `QWEN_TOKEN_PLAN_TEAM_CN_API_KEY` |
| Qwen Token Plan (Individual, China) | `QWEN_TOKEN_PLAN_INDIVIDUAL_CN_API_KEY` |
| Xiaomi MiMo (API billing) | `XIAOMI_API_KEY` |
| Xiaomi MiMo Token Plan (China) | `XIAOMI_TOKEN_PLAN_CN_API_KEY` |
| Xiaomi MiMo Token Plan (Amsterdam) | `XIAOMI_TOKEN_PLAN_AMS_API_KEY` |
| Xiaomi MiMo Token Plan (Singapore) | `XIAOMI_TOKEN_PLAN_SGP_API_KEY` |
| GitHub Copilot | `COPILOT_GITHUB_TOKEN` |

Qwen Token Plan 在每个区域各有 Team 和 Individual(个人)提供商;每个只暴露其套餐文档里的模型。设置你所在套餐的 key 变量。
已存凭据仍按提供商区分,所以把 key 保存在你注册的那个提供商 ID 下。

Amazon Bedrock 解析环境中的 AWS 凭据(`AWS_PROFILE`、access key 对、`AWS_BEARER_TOKEN_BEDROCK`、ECS 任务角色、web identity token);它自带的登录流程支持 bearer token、AWS profile 和现有的凭据链。Vertex AI 接受显式的 key,或 gcloud Application Default Credentials 加项目/位置,并自带登录流程处理 API key、ADC 和服务账号文件。

<a id="tools"></a>

## 工具

工具让 LLM 与外部系统交互。工具的 `parameters` 是一个 JSON Schema 对象:用 `@earendil-works/pi-schema` 的构建器写(它同时通过 `Static` 给参数定类型)、用 TypeBox,或手写。`validateToolCall()` 和 `validateToolArguments()` 用 pi-schema 校验,先把宽松类型的参数强制转换(数字字符串、`"true"`、数组给的单个值、省略的可选属性对应的 `null`)。Schema 是纯 JSON,所以能和上下文的其余部分一起序列化。

<a id="defining-tools"></a>

### 定义工具

```typescript
import { type Tool, StringEnum } from '@earendil-works/pi-ai';
import { arr, obj, str } from '@earendil-works/pi-schema';

// Define tool parameters with pi-schema's builders
const weatherTool: Tool = {
  name: 'get_weather',
  description: 'Get current weather for a location',
  parameters: obj({
    location: str({ description: 'City name or coordinates' }),
    units: StringEnum(['celsius', 'fahrenheit'], { default: 'celsius' })
  })
};

// Note: StringEnum gives { type: "string", enum: [...] }, which every provider accepts,
// including Google's, which rejects anyOf/const patterns

const bookMeetingTool: Tool = {
  name: 'book_meeting',
  description: 'Schedule a meeting',
  parameters: obj({
    title: str({ minLength: 1 }),
    startTime: str({ format: 'date-time' }),
    endTime: str({ format: 'date-time' }),
    attendees: arr(str({ format: 'email' }), { minItems: 1 })
  })
};
```

<a id="constrained-sampling-for-tools"></a>

### 工具的约束采样

工具可以选择启用提供商侧的约束采样。对 JSON Schema 工具,`strict: 'prefer'` 在提供商支持时用它的严格 schema 强制校验,否则回退到普通工具调用。当前提供商/模型做不到时,`strict: 'require'` 让请求失败。设 `constrainedSampling: false` 显式退出;它和省略这个字段的行为相同。

```typescript
const strictTool: Tool = {
  name: 'edit_file',
  description: 'Edit a file',
  parameters: obj({ path: str(), content: str() }), // obj() is closed: additionalProperties: false
  constrainedSampling: { type: 'json_schema', strict: 'prefer' }
};
```

严格的 JSON Schema 约束采样在 OpenAI、Anthropic、受支持的 Amazon Bedrock Converse 模型、Mistral,以及通过 Google Generative AI 和 Vertex 适配器发出的 Gemini 3 工具调用上受支持。Google 用 `VALIDATED` function-calling 模式(显式请求时用 `ANY`);更早的 Gemini 版本对 `strict: 'prefer'` 回退,并对 `strict: 'require'` 报错,因为它们不强制必填参数。Gemini 3+ 靠模型 ID 中任意位置的 `gemini-3` 或更高版本识别;用不含版本号的 ID 提供的自定义 Google 模型可以设 `compat.supportsStrictMode`。Bedrock 的严格工具能力由模型的结构化输出元数据生成;自定义 Bedrock 模型可以覆盖 `compat.supportsStrictMode`。OpenAI Responses 和 Chat Completions 还能发出语法约束的自定义工具,用 OpenAI Lark 或 regex 语法变体。给出多个 OpenAI 变体时优先用 Lark 而不是 regex。当前模型支持语法工具时会强制语法约束;否则该工具回退到普通的 function/JSON Schema 处理。语法工具能力属于模型元数据:生成的目录为 GPT-5+ 模型、且端点会透传 OpenAI 自定义工具时(OpenAI、OpenAI Codex、Azure OpenAI Responses、GitHub Copilot、opencode 和 Cloudflare AI Gateway)设置 `compat.supportsOpenAIGrammarTools`。GPT-5 之前的模型上 OpenAI 拒绝 `type: "custom"` 工具,会规整工具 schema 的网关(如 OpenRouter)会把它们弄坏,所以别处这个标记保持关闭。自定义模型定义可以通过 `compat` 选择启用。支持语法的模型会拒绝没有非空受支持变体的语法配置。原生语法工具的参数 schema 必须是对象,且恰好有一个必填的字符串属性:

```typescript
const patchTool: Tool = {
  name: 'apply_patch',
  description: 'Apply a patch',
  parameters: obj({ input: str() }),
  constrainedSampling: {
    type: 'grammar',
    variants: {
      openai_lark: 'start: /.+/s'
    }
  }
};
```

<a id="handling-tool-calls"></a>

### 处理工具调用

工具结果用内容块,可以同时包含文本和图像:

```typescript
import { readFileSync } from 'fs';

const context: Context = {
  messages: [{ role: 'user', content: 'What is the weather in London?', timestamp: Date.now() }],
  tools: [weatherTool]
};

const response = await models.complete(model, context);

// Check for tool calls in the response
for (const block of response.content) {
  if (block.type === 'toolCall') {
    // Execute your tool with the arguments
    // See "Validating Tool Arguments" section for validation
    const result = await executeWeatherApi(block.arguments);

    // Add tool result with text content
    context.messages.push({
      role: 'toolResult',
      toolCallId: block.id,
      toolName: block.name,
      content: [{ type: 'text', text: JSON.stringify(result) }],
      isError: false,
      timestamp: Date.now()
    });
  }
}

// Tool results can also include images (for vision-capable models)
const imageBuffer = readFileSync('chart.png');
context.messages.push({
  role: 'toolResult',
  toolCallId: 'tool_xyz',
  toolName: 'generate_chart',
  content: [
    { type: 'text', text: 'Generated chart showing temperature trends' },
    { type: 'image', data: imageBuffer.toString('base64'), mimeType: 'image/png' }
  ],
  isError: false,
  timestamp: Date.now()
});
```

<a id="streaming-tool-calls-with-partial-json"></a>

### 流式接收部分 JSON 的工具调用

流式期间,工具调用的参数在到达时逐步解析。这让完整参数还没到位之前就能实时更新 UI:

```typescript
const s = models.stream(model, context);

for await (const event of s) {
  if (event.type === 'toolcall_delta') {
    const toolCall = event.partial.content[event.contentIndex];

    // toolCall.arguments contains partially parsed JSON during streaming
    // This allows for progressive UI updates
    if (toolCall.type === 'toolCall' && toolCall.arguments) {
      // BE DEFENSIVE: arguments may be incomplete
      // Example: Show file path being written even before content is complete
      if (toolCall.name === 'write_file' && toolCall.arguments.path) {
        console.log(`Writing to: ${toolCall.arguments.path}`);

        // Content might be partial or missing
        if (toolCall.arguments.content) {
          console.log(`Content preview: ${toolCall.arguments.content.substring(0, 100)}...`);
        }
      }
    }
  }

  if (event.type === 'toolcall_end') {
    // Here toolCall.arguments is complete (but not yet validated)
    const toolCall = event.toolCall;
    console.log(`Tool completed: ${toolCall.name}`, toolCall.arguments);
  }
}
```

**关于部分工具参数的重要提示:**
- `toolcall_delta` 事件期间,`arguments` 是对部分 JSON 的尽力解析结果
- 字段可能缺失或不完整,使用前先检查是否存在
- 字符串值可能在词中间被截断
- 数组可能不完整
- 嵌套对象可能只填了一部分
- 至少,`arguments` 会是一个空对象 `{}`,不会是 `undefined`
- Google 提供商不支持函数调用流式。取而代之的是,你会收到一个带完整参数的 `toolcall_delta` 事件。

<a id="validating-tool-arguments"></a>

### 校验工具参数

自己实现工具执行循环时,用 `validateToolCall` 在把参数交给工具前校验它们。它用 pi-schema 强制转换宽松类型的参数(`compile(schema, { coerce: true }).parse()`),返回强制转换后的参数,并抛出列出 pi-schema 错误(`path: message`)、后面跟上它收到的参数的错误:

```typescript
import { validateToolCall, type Tool } from '@earendil-works/pi-ai';

const tools: Tool[] = [weatherTool, calculatorTool];
const s = models.stream(model, { messages, tools });

for await (const event of s) {
  if (event.type === 'toolcall_end') {
    const toolCall = event.toolCall;

    try {
      // Validate arguments against the tool's schema (throws on invalid args)
      const validatedArgs = validateToolCall(tools, toolCall);
      const result = await executeMyTool(toolCall.name, validatedArgs);
      // ... add tool result to context
    } catch (error) {
      // Validation failed - return error as tool result so model can retry
      context.messages.push({
        role: 'toolResult',
        toolCallId: toolCall.id,
        toolName: toolCall.name,
        content: [{ type: 'text', text: error.message }],
        isError: true,
        timestamp: Date.now()
      });
    }
  }
}
```

<a id="complete-event-reference"></a>

### 完整事件参考

成功生成遵循 `start → updates* → done`。生成开始之后的失败遵循 `start → updates* → error`。请求准备可能在生成开始前就失败,此时流里只有 `error`;`done` 和更新事件在 `start` 之前都是无效的。直接调用 API 的 `streamSimple()` 在缺少请求认证时同步抛出。

每个非终态事件的 `partial` 都是共享的"到目前为止的响应"助手。它故意不是事件时刻的快照:随着生成推进,提供商可能改动同一条消息和内容块,包括较早的事件还在流队列里等待的时候。处理事件时就地查看它,不要把它留作历史状态。文本和普通思考块在各自的 `*_start` 事件发出时是空的,只通过对应的 `*_delta` 事件增长,直到权威的 `*_end`;被屏蔽的思考可能在开始时就完整,并不发 delta。`toolcall_start` 时的工具调用参数由提供商决定;后续的 JSON 更新由 `toolcall_delta` 携带。

助手消息生成期间发出的所有流式事件:

| 事件类型 | 说明 | 关键属性 |
|------------|-------------|----------------|
| `start` | 流开始 | `partial`:助手消息的初始结构 |
| `text_start` | 文本块开始 | `contentIndex`:在内容数组中的位置 |
| `text_delta` | 收到文本分片 | `delta`:新文本,`contentIndex`:位置 |
| `text_end` | 文本块完成 | `content`:完整文本,`contentIndex`:位置 |
| `thinking_start` | 思考块开始 | `contentIndex`:在内容数组中的位置 |
| `thinking_delta` | 收到思考分片 | `delta`:新文本,`contentIndex`:位置 |
| `thinking_end` | 思考块完成 | `content`:完整思考内容,`contentIndex`:位置 |
| `toolcall_start` | 工具调用开始 | `contentIndex`:在内容数组中的位置 |
| `toolcall_delta` | 工具参数流式传输 | `delta`:JSON 分片,`partial.content[contentIndex].arguments`:部分解析出的参数 |
| `toolcall_end` | 工具调用完成 | `toolCall`:完整但未经 schema 校验的工具调用,含 `id`、`name`、`arguments` |
| `done` | 流完成 | `reason`:停止原因("stop"、"length"、"toolUse"),`message`:最终的助手消息 |
| `error` | 发生错误 | `reason`:错误类型("error" 或 "aborted"),`error`:带部分内容的 AssistantMessage |

不同内容块的流式事件不保证连续。提供商可能在同一个上游分片里发出文本、思考和工具调用的 delta,pi 也可能交错呈现对应的事件,例如 `text_start`、`text_delta`、`toolcall_start`、`text_delta`、`toolcall_delta`。消费方必须用 `contentIndex` 把每个 delta/结束事件关联到它自己的块,不能假定某个块的 `*_start`/`*_delta`/`*_end` 序列不被其他块的事件打断。

<a id="image-input"></a>

## 图像输入

有视觉能力的模型可以处理图像。用 `input` 属性检查模型是否支持图像。把图像传给没有视觉能力的模型时,它们会被静默忽略。

```typescript
import { readFileSync } from 'fs';

const model = models.getModel('openai', 'gpt-4o-mini')!;

// Check if model supports images
if (model.input.includes('image')) {
  console.log('Model supports vision');
}

const imageBuffer = readFileSync('image.png');
const base64Image = imageBuffer.toString('base64');

const response = await models.complete(model, {
  messages: [{
    role: 'user',
    content: [
      { type: 'text', text: 'What is in this image?' },
      { type: 'image', data: base64Image, mimeType: 'image/png' }
    ],
    timestamp: Date.now()
  }]
});

// Access the response
for (const block of response.content) {
  if (block.type === 'text') {
    console.log(block.text);
  }
}
```

<a id="image-generation"></a>

## 图像生成

图像模型和对话模型住在同一个 `Models` 集合、同一个 `Provider` 上,所以每个提供商一份凭据两者都够用。它们的类型是带 `type: "image"` 的 `ImageModel`,通过 `generateImages()` 使用,那是一个等提供商响应并返回最终 `AssistantImages` 结果的一次性 API。不要用对话/流式 API 调用它们;`stream()` 会拒绝图像模型。

### 基本图像生成

```typescript
import { builtinModels } from '@earendil-works/pi-ai/providers/all';

const models = builtinModels();

const model = models.getModelOfType('image', 'openrouter', 'google/gemini-2.5-flash-image')!;

// Auth resolves through the provider (OPENROUTER_API_KEY here); explicit apiKey wins
const result = await models.generateImages(model, {
  input: [{ type: 'text', text: 'Generate a red circle on a plain white background.' }]
});

for (const block of result.output) {
  if (block.type === 'text') {
    console.log(block.text);
  } else if (block.type === 'image') {
    console.log(block.mimeType);
    console.log(block.data.substring(0, 32));
  }
}
```

第三个参数接受通常的请求选项,外加 `aspectRatio`(例如 `'16:9'`)和 `size`(例如 `'1K'`、`'2K'`、`'4K'`)。`openrouter-chat-images` 把它们放进 OpenRouter 的 `image_config`,而 `openrouter-images` 把它们作为顶层的 `aspect_ratio` 和 `resolution` 发送。哪些值可用取决于模型,OpenRouter 可能拒绝模型不支持的值:

```typescript
const wide = await models.generateImages(
  model,
  { input: [{ type: 'text', text: 'A mountain lake at dawn.' }] },
  { aspectRatio: '16:9', size: '2K' }
);
```

`generateImages()` 只接受 `ImageModel` 值。如果一个上游模型同时支持对话和图像生成,目录里会有相同提供商、相同 ID 的两条独立条目:`getModel()` 返回它的对话操作,`getModelOfType('image', ...)` 返回它的图像操作。失败从不 reject;它们返回带 `stopReason: "error"` 的 `AssistantImages`,包括未知的提供商、未配置的认证,以及没有图像实现的提供商。

提供商用 [`createProvider()`](#createprovider) 的 `images` 选项声明图像支持:一个从 `model.api` 映射到带 `generateImages()` 的实现的表。图像模型和对话模型放进同一个 `models` 列表。有 `images` 时 `api` 变成可选,所以只有图像的提供商就是一个没有对话模型的提供商:

```typescript
import { createProvider, envApiKeyAuth } from '@earendil-works/pi-ai';

const pixels = createProvider({
  id: 'pixels',
  auth: { apiKey: envApiKeyAuth('Pixels API key', ['PIXELS_API_KEY']) },
  models: [{
    type: 'image',
    id: 'flux-pro',
    name: 'FLUX Pro',
    api: 'pixels-images',
    provider: 'pixels',
    baseUrl: 'https://api.pixels.test/v1',
    input: ['text'],
    output: ['image'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  }],
  images: {
    'pixels-images': { generateImages: async (model, context, options) => { /* ... */ } },
  },
});
models.setProvider(pixels);
```

旧的全局 API(`getImageModel()` / `getImageModels()` / `getImageProviders()` / `generateImages()`)在 [compat 入口点](#migrating-from-the-old-global-api)上仍可用:

```typescript
import { getImageModel, generateImages } from '@earendil-works/pi-ai/compat';

const model = getImageModel('openrouter', 'google/gemini-2.5-flash-image');
const result = await generateImages(model, {
  input: [{ type: 'text', text: 'Generate a red circle on a plain white background.' }]
}, {
  apiKey: process.env.OPENROUTER_API_KEY
});
```

有些模型也支持图像输入:

```typescript
import { readFileSync } from 'fs';

const imageBuffer = readFileSync('input.png');
const result = await models.generateImages(model, {
  input: [
    { type: 'text', text: 'Create a variation of this image with a blue background.' },
    { type: 'image', data: imageBuffer.toString('base64'), mimeType: 'image/png' }
  ]
});
```

在模型元数据上查看能力:

```typescript
console.log(model.input);  // ['text'] or ['text', 'image']
console.log(model.output); // ['image'] or ['image', 'text']
```

### Pi Image

`pi-image` API 把 pi 的图像生成类型直接发给后端,不做提供商转换,和 `pi-messages`、`pi-decision` 类似。每次调用向 `<baseUrl>/image` 发一个 `POST`,带 bearer 认证(`Authorization: Bearer <apiKey>`)和 `{ model, context: { input }, options? }` 请求体(`PiImageRequest`),其中 `options` 可以带 `aspectRatio`、`size`、`sessionId` 和 `metadata`。

`200 OK` 响应返回 `{ output, usage?, responseId? }`(`PiImageResponse`),其中 `output` 是 `TextContent` 和 base64 `ImageContent` 块组成的数组。存在 `usage.cost.total` 时(包括只有成本、没有 token 计数的响应),pi 把它当作权威值;否则 pi 用模型目录算成本。非 2xx 响应用 `{ error: { message, code?, details? } }` 信封。`model.input` 不含 `"image"` 时,带输入图像的请求在客户端就被拒绝。

```typescript
import { createProvider, envApiKeyAuth } from '@earendil-works/pi-ai';
import { piImageApi } from '@earendil-works/pi-ai/api/pi-image.lazy';

const gateway = createProvider({
  id: 'my-gateway',
  name: 'My Gateway',
  auth: { apiKey: envApiKeyAuth('My Gateway API key', ['MY_GATEWAY_API_KEY']) },
  models: [
    {
      type: 'image',
      id: 'gemini-2.5-flash-image',
      name: 'Gemini 2.5 Flash Image',
      api: 'pi-image',
      provider: 'my-gateway',
      baseUrl: 'https://gateway.example/v1',
      input: ['text', 'image'],
      output: ['image', 'text'],
      cost: { input: 0.3, output: 2.5, cacheRead: 0.03, cacheWrite: 0.083333 },
    },
  ],
  images: { 'pi-image': piImageApi() },
});
```

### 注意事项与限制

- 图像模型和对话模型共享 `Models` 与 `Provider`;用 `getModelsOfType('image')` 列出它们,用 `generateImages()` 运行,绝不用对话/流式 API。
- 图像生成模型不参与工具调用。
- 输出在 `AssistantImages.output` 里返回,可以同时包含 base64 编码的 `ImageContent` 块和 `TextContent` 块。
- 有些模型只返回图像,另一些返回图像加文本。查看 `model.output`。
- 有些模型接受图像输入,另一些只能文生图。查看 `model.input`。
- 和流式 API 一样,图像生成支持 `apiKey`、`signal`、`headers`、`onPayload` 和 `onResponse` 等选项,结果里可能有 `stopReason`、`responseId` 和 `usage`。
- 想让模型在对话中分析图像或调用工具,用普通的对话 API 和支持图像输入的模型。
- 内置的图像生成通过 OpenRouter 可用,Radius 则动态提供(走 `pi-image`);自定义提供商也可以注册 `pi-image` 或自定义的图像 API。

<a id="classification"></a>

## 分类

决策模型(模型类型 `"classifier"`)读取结构化 JSON 状态、可选地读取图像,并回答一个或多个带类型的提问。它们不用对话或图像生成 API。TypeSafe 的 Jev 模型、Cloudflare 的 Clef 模型、OpenAI 的 GPT-6 Luna、GPT-6 Luna Decisions、Microsoft-Decision-1、Gemini Decision 1、GPT-6 Luna Decision,以及 Baseten 的 bison-1、groundhog-1、elephant-1、mammoth-1 和 joey-1,都可以从这些内置提供商获得:

| 提供商 | 模型 ID | 认证 |
| --- | --- | --- |
| `typesafe` | `jev-latest` | `TYPESAFE_API_KEY` |
| `openrouter` | `typesafe/jev-1.13`, `typesafe/jev-1.14`, `~typesafe/jev-latest`, `cloudflare/clef`, `cloudflare/clef-flash`, `cloudflare/clef-omni` | `OPENROUTER_API_KEY` 或 OpenRouter OAuth |
| `cloudflare-workers-ai` | `typesafe/jev`, `typesafe/jev-1.14.0`, `@cf/cloudflare/clef-2`, `@cf/cloudflare/clef`, `@cf/cloudflare/clef-flash`, `@cf/cloudflare/clef-omni` | `CLOUDFLARE_API_KEY` 和 `CLOUDFLARE_ACCOUNT_ID` |
| `vercel-ai-gateway` | `typesafe-ai/jev` | `AI_GATEWAY_API_KEY` |
| `opencode` | `jev-1.13`, `jev-1.13-free`, `jev-1.14`, `gemini-decision-1`, `gpt-6-luna-decision` | `OPENCODE_API_KEY` |
| `opencode-go` | `jev-1.14`, `gemini-decision-1`, `gpt-6-luna-decision` | `OPENCODE_API_KEY` |
| `openai` | `gpt-6-luna` | `OPENAI_API_KEY` |
| `baseten` | `decision-models/baseten-bison-latest`, `decision-models/baseten-groundhog-latest`, `decision-models/baseten-elephant-9b-latest`, `decision-models/baseten-mammoth-27b-latest`, `decision-models/baseten-joey-2b-latest` | `BASETEN_API_KEY` |
| `github-copilot` | `gpt-6-luna-decisions`, `microsoft-decision-1` | `COPILOT_GITHUB_TOKEN` 或 GitHub Copilot OAuth |

GitHub Copilot 的 OAuth 凭据会在该账号的 Copilot 模型目录里记录决策模型,`getAvailableOfType('classifier')` 只列出这些。Microsoft-Decision-1 仅限 Business 和 Enterprise 套餐。`gpt-6-luna-decisions` 用账号 `/v1/decisions` 端点上的 `openai-decisions` API。`radius` 提供商也通过 `pi-decision` API 从 `/v1/config` 动态加载决策模型。

```typescript
import { builtinModels } from '@earendil-works/pi-ai/providers/all';

const models = builtinModels();
const model = models.getModelOfType('classifier', 'typesafe', 'jev-latest')!;
const result = await models.classify(model, {
  state: { message: 'The change works perfectly, thanks.' },
  questions: {
    category: {
      type: 'choice',
      instructions: 'Classify the message.',
      criteria: {
        approval: 'The user approves of the result',
        correction: 'The user requests a correction'
      }
    },
    satisfaction: {
      type: 'score',
      instructions: 'Score user satisfaction.',
      criteria: ['dissatisfied', 'neutral', 'satisfied']
    },
    approved: {
      type: 'bool',
      instructions: 'Does the user approve?',
      criteria: { true: 'Approval', false: 'No approval' }
    }
  }
});

console.log(result.answers);
```

公开契约用 `bool` 提问和 `{ type: "bool", probability }` 答案。TypeSafe 适配器把它们与自己的 `noul` 线路表示互转。和图像生成一样,`classify()` 在提供商、认证或响应错误时解析为带 `stopReason: "error"` 的结果,而不是 reject。

服务上报 token 计数时,`result.usage` 带着它们和按模型目录价格算出的成本,形状与对话消息的 `Usage` 相同。所有 System One 服务都上报 token 计数;用格式错误的答案应答的请求也保留用量。像 `llama-cpp-classify` 这样的本地分类器不上报用量。

在 OpenRouter 上,System One 的结果还把生成 ID 放在 `result.responseId`。OpenRouter 上报它实际计费的金额时,`result.usage.cost.total` 就是那个金额,`cost.totalFromProvider` 为 `true`,和对话消息一样。

`ClassifierOptions.temperature` 在归一化之前用给定的值去除答案的 logits;大于 1 的值让分布变平缓。用不上它的 API(如 System One 和 OpenAI Decisions)会忽略它。

`ClassifierContext.images` 放着和状态一起判定的图像块(`{ type: "image", data, mimeType }`)。只有 `input` 含 `"image"` 的模型接受它们;其他模型下 `classify()` 返回错误结果。

### System One 图像

System One 服务以三种形式接受图像。模型的 `compat.imageInput` 选择形式(`"assets"`、`"images"` 或 `"state-image-urls"`),`compat.sendImageOptInHeader` 控制 TypeSafe 的显式启用请求头:

- **TypeSafe**(`typesafe`,以及 Workers AI 上的 Jev)以 `assets` 接受 PNG 和 JPEG 图像:`{ "<image-1>": { type: "image", format: "png", data_base64 } }`。每个 asset 都必须被请求引用到,所以状态以 `["<image-1>", ..., state]` 发送。图像在 TypeSafe 自己的 API 上还是实验性的,需要 `TypeSafe-Danger-Zone-Images: true` 请求头,API 会在带图像的请求里发出它。
- **Workers AI 上的 Clef** 以 data URL 组成的 `images` 列表接受 PNG、JPEG 或 WebP 图像,放在不变的状态旁边:Clef 2 最多 32 张,其他 Clef 模型最多四张。上限是模型的 `inputLimits.images.maxPerRequest`;超出的图像在请求发出前就失败。
- **OpenRouter** 以状态之前的 `{ type: "image_url", image_url: { url } }` 部分接受图像:`[part, ..., state]`。它会应答带 `assets` 的请求,但把图像丢掉,也不报错。

内置目录条目显式设置 `compat`,所以 `baseUrl` 指向代理时它们仍保持自己的形式。没有它的模型由 API 探测形式:提供商是 `openrouter`、或 `baseUrl` 含 `openrouter.ai` 时判为 OpenRouter;模型 ID 以 `@cf/cloudflare/clef` 开头时判为 Clef;其余情况用带显式启用请求头的 TypeSafe 形式。经代理访问 OpenRouter 的自定义提供商两个判断都不匹配,必须设 `compat.imageInput: "state-image-urls"` 和 `compat.sendImageOptInHeader: false`;否则 OpenRouter 会丢掉它的图像。

Vercel AI Gateway 和 OpenCode 列出的 Jev 模型只有文本输入。

### OpenAI Decisions

`openai-decisions` API 调用 OpenAI 的 [Decisions API](https://developers.openai.com/api/docs/guides/decisions)(`POST /v1/decisions`)。GPT-6 Luna 是它唯一的模型。状态以 JSON 文本发送;带图像时,输入是一条用户消息:状态在前,随后是以 data URL 给出的图像(最多 128 张)。`choice` 和 `score` 提问映射到同名的 Decisions 类型。`bool` 提问变成 `predicate` 提问;predicate 没有 criteria 字段,所以 true 和 false 的含义追加在 instructions 后面。OpenAI 拒绝回答某个提问时,整个结果就是错误。用量只上报输入 token,按目录的输入费率加 OpenAI 的长上下文倍数计价。

这个端点需要 OpenAI API key;Sign in with ChatGPT 的凭据会被拒绝,所以 `openai` 提供商在用 OAuth 时把 `gpt-6-luna` 从 `getAvailableOfType('classifier')` 的结果里隐藏起来。API 拒绝超过 922K token 的输入,但运行超过约五秒的请求(目前大约超过 600K 输入 token)会以网关超时(504)失败。

### Pi Decision

`pi-decision` API 把 pi 的决策类型直接发给后端,不做提供商转换,和 `pi-messages` 类似。每次调用向 `<baseUrl>/decision` 发一个 `POST`,带 bearer 认证(`Authorization: Bearer <apiKey>`)和 `{ model, context: { state, images?, questions }, options? }` 请求体(`PiDecisionRequest`),其中 `options` 可以带 `sessionId`。

`200 OK` 响应返回 `{ answers, usage?, responseId? }`(`PiDecisionResponse`),其中 `answers` 把每个提问 ID 映射到一个带类型的 `ClassifierAnswer`(`choice`、`score` 或 `bool`),并按请求的准则和概率界限校验。存在 `usage.cost.total` 时,pi 把它当作权威值;否则 pi 用模型目录算成本。非 2xx 响应用 `{ error: { message, code?, details? } }` 信封。`model.input` 不含 `"image"` 时,带 `context.images` 的请求在客户端就被拒绝。

```typescript
import { createProvider, envApiKeyAuth } from '@earendil-works/pi-ai';
import { piDecisionApi } from '@earendil-works/pi-ai/api/pi-decision.lazy';

const gateway = createProvider({
  id: 'my-gateway',
  name: 'My Gateway',
  auth: { apiKey: envApiKeyAuth('My Gateway API key', ['MY_GATEWAY_API_KEY']) },
  models: [
    {
      type: 'classifier',
      id: 'jev',
      name: 'TypeSafe: Jev',
      api: 'pi-decision',
      provider: 'my-gateway',
      baseUrl: 'https://gateway.example/v1',
      input: ['text', 'image'],
      cost: { input: 0.042, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 262144,
    },
  ],
  classifiers: { 'pi-decision': piDecisionApi() },
});
```

### llama.cpp 上的聊天模型

llama.cpp 也通过 `/v1/systemone` 原生提供 Julia-1 或 Kev 这类决策模型。从 llama.cpp 0.6.0 起,这些模型的 `GET /models` 会在 `architecture.output_modalities` 里列出 `decisions`。它们用 `typesafe-system-one` API,把服务器的 `/v1` URL 作为 `baseUrl`(例如 `http://127.0.0.1:9931/v1`);这需要 `apiKey`,llama.cpp 只有在以 `--api-key` 启动时才检查,否则会忽略。对话模型的回退是 `llama-cpp-classify` API。

`llama-cpp-classify` API 把 llama.cpp 的 `llama-server` 提供的对话模型变成分类器。每个提问变成一条对话提示词:状态、请求里的每个提问、再来一遍状态,以及带单 token 标签(choice 用字母,bool 用 `Yes`/`No`,score 用数字)的提问及其答案。到最后一个提问为止的提示词被一个请求的所有提问共享,所以服务器的提示词缓存每个请求只求值一次状态。服务器返回下一个 token 的对数概率,答案是对标签 token 做 softmax。choice 最多支持 62 个选项,score 最多 10 级。模型的 `baseUrl` 就是服务器 URL;末尾的 `/v1` 会被忽略。路由模式下由模型 ID 选择模型。

```typescript
import { createProvider } from '@earendil-works/pi-ai';
import { llamaCppClassifyApi } from '@earendil-works/pi-ai/api/llama-cpp-classify.lazy';

const provider = createProvider({
  id: 'local-llama',
  auth: { apiKey: { name: 'llama.cpp', resolve: async () => ({ auth: {} }) } },
  models: [{
    type: 'classifier',
    id: 'qwen3-4b',
    name: 'Qwen3 4B',
    api: 'llama-cpp-classify',
    provider: 'local-llama',
    baseUrl: 'http://127.0.0.1:9931',
    input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 32768
  }],
  classifiers: { 'llama-cpp-classify': llamaCppClassifyApi() }
});
```

标签的原始概率通常过于自信;传大于 1 的 `temperature` 让它们平缓些。

自定义提供商按 API ID 注册决策模型和实现:

```typescript
createProvider({
  id: 'classifier-service',
  auth,
  models: [model],
  classifiers: {
    'classifier-api': { classify: async (model, context, options) => result }
  }
});
```

<a id="thinkingreasoning"></a>

## 思考/推理

许多模型支持思考/推理能力,能展示内部的思考过程。用 `reasoning` 属性检查模型是否支持推理。把推理选项传给不支持推理的模型时,它们会被静默忽略。

<a id="unified-interface-streamsimplecompletesimple"></a>

### 统一接口(streamSimple/completeSimple)

```typescript
// Many models across providers support thinking/reasoning
const model = models.getModel('anthropic', 'claude-sonnet-4-5')!;
// or models.getModel('openai', 'gpt-5-mini');
// or models.getModel('google', 'gemini-2.5-flash');
// or models.getModel('xai', 'grok-4.7');

// Check if model supports reasoning
if (model.reasoning) {
  console.log('Model supports reasoning/thinking');
}

// Use the simplified reasoning option
const response = await models.completeSimple(model, {
  messages: [{ role: 'user', content: 'Solve: 2x + 5 = 13', timestamp: Date.now() }]
}, {
  reasoning: 'medium'  // 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
});

// Access thinking and text blocks
for (const block of response.content) {
  if (block.type === 'thinking') {
    console.log('Thinking:', block.thinking);
  } else if (block.type === 'text') {
    console.log('Response:', block.text);
  }
}
```

`xhigh` 和 `max` 是模型专属、需要显式启用的等级。用 `getSupportedThinkingLevels(model)` 判断某个具体模型是否提供这两个等级;像 GPT-5.6 这样的模型可以两个都提供。

<a id="provider-specific-options-streamcomplete"></a>

### 提供商专属选项(stream/complete)

`models.stream()`/`complete()` 接受所属 API 的完整选项集。用 `hasApi()` 把动态查到的模型收窄到它的 API,以获得完整的选项类型:

```typescript
import { hasApi } from '@earendil-works/pi-ai';

// OpenAI Reasoning (o1, o3, gpt-5)
const openaiModel = models.getModel('openai', 'gpt-5-mini')!;
if (hasApi(openaiModel, 'openai-responses')) {
  await models.complete(openaiModel, context, {
    reasoningEffort: 'medium',
    reasoningSummary: 'detailed'  // OpenAI Responses API only
  });
}

// Anthropic Thinking
const anthropicModel = models.getModel('anthropic', 'claude-sonnet-4-5')!;
if (hasApi(anthropicModel, 'anthropic-messages')) {
  await models.complete(anthropicModel, context, {
    thinkingEnabled: true,
    thinkingBudgetTokens: 8192  // Optional token limit
  });
}

// Google Gemini Thinking
const googleModel = models.getModel('google', 'gemini-2.5-flash')!;
if (hasApi(googleModel, 'google-generative-ai')) {
  await models.complete(googleModel, context, {
    thinking: {
      enabled: true,
      budgetTokens: 8192  // -1 for dynamic, 0 to disable
    }
  });
}
```

<a id="streaming-thinking-content"></a>

### 流式接收思考内容

流式时,思考内容通过特定事件送达:

```typescript
const s = models.streamSimple(model, context, { reasoning: 'high' });

for await (const event of s) {
  switch (event.type) {
    case 'thinking_start':
      console.log('[Model started thinking]');
      break;
    case 'thinking_delta':
      process.stdout.write(event.delta);  // Stream thinking content
      break;
    case 'thinking_end':
      console.log('\n[Thinking complete]');
      break;
  }
}
```

<a id="stop-reasons"></a>

## 停止原因

每条 `AssistantMessage` 都带一个 `stopReason` 字段,说明生成是怎么结束的:

- `"pending"` - 只出现在部分消息里,此时还不知道停止原因会是什么
- `"stop"` - 这是模型本轮会产出的最后一条消息
- `"length"` - 输出达到最大 token 上限
- `"toolUse"` - 模型正在调用工具,等待工具结果
- `"error"` - 生成过程中出错
- `"aborted"` - 请求通过中止信号被取消

`AssistantMessage` 还可能带 `responseId`:底层 API 暴露上游响应或消息标识时,它是提供商专属的。不要假定它在各提供商上都存在。

<a id="telemetry"></a>

## 遥测

通过 `telemetry` 传入显式的父级 span(`TelemetrySpan`,不是适配器);省略时用空操作的 span:

```typescript
import { InMemoryTelemetryContext } from '@earendil-works/pi-telemetry';

const telemetry = new InMemoryTelemetryContext();
await telemetry.startSpan({ name: 'application.turn' }, async (span) => {
  await models.completeSimple(model, context, { telemetry: span });
});
```

`Models.stream()` 和 `streamSimple()` 创建 `pi.ai.request`;`streamDeferred()` 每次轮询创建一个 `pi.ai.poll`。它们的完成助手用同样的 span。这些 span 包含认证和准备阶段,在终态结果处结束,不要求调用方消费事件。直接的提供商/API 调用不做埋点。

`AI_TELEMETRY_SCHEMA` 从根入口和 `@earendil-works/pi-ai/models` 导出,定义类型化的 pi 自有词汇表:

- 起始属性:`provider`、`api`、`model`,以及只在 `options.reasoning` 是字符串时记录的 `reasoning`。提供商原生的推理对象被忽略。
- 结束属性:`stop`、`usage.input`、`usage.output`、`usage.cache_read`、`usage.cache_write`、`cost.total`,以及可选的 `response.id`。`stop: "error"` 把状态设为错误,类别固定为 `provider_error`,并把 `AssistantMessage.errorMessage` 截断到 500 个字符(缺失时为空)。取消时状态保持 `ok`,带 `stop: "aborted"`。
- `pi.ai.first_chunk` 标记第一个归一化事件,包括准备阶段的错误。每个完成的文本、思考或工具调用块发出带 `type`、`index` 和 `chars` 的 `pi.ai.block`;只有工具调用带 `tool`。字符数用 JavaScript 字符串长度;工具计数累加参数 delta 的长度,不序列化参数。

有 `options.telemetry.metrics` 时,同样的请求还会记录指标:

| 指标 | 单位 | 属性 |
| --- | --- | --- |
| `pi.ai.request.duration` | `ms` | `provider`, `model`, `stop` |
| `pi.ai.first_chunk.duration` | `ms` | `provider`, `model` |
| `pi.ai.tokens` | `token` | `provider`, `model`, `kind` (`input`, `output`, `cache_read`, `cache_write`) |
| `pi.ai.cost` | `USD` | `provider`, `model` |

耗时用 `performance.now()`。待定/延后的轮询不加 token 或成本;最终的完成/错误轮询会加。没有指标能力的父级 span 依然有效,只是不记录指标。适配器创建的 span 与它的根带同样的可选指标和传播能力。

遥测不在属性/事件里记录提示词、生成的文本、推理内容或参数。错误状态最多包含 500 个字符的提供商错误文本,其中可能有敏感数据;按你的导出策略处理。遥测观察现有的转发路径,不额外增加流消费方或按 delta 的事件。响应标识和错误消息绝不会成为指标属性。

<a id="error-handling"></a>

## 错误处理

流返回之后的请求失败从不抛出:请求以错误结束(包括中止和工具调用校验错误)时,流式 API 发出一个 error 事件,最终消息带着细节。准备阶段的失败可能只发 `error` 而不发 `start`;生成开始后的失败发出 `start`、已观察到的更新,然后 `error`。直接调用 API 的 `streamSimple()` 在缺少请求认证时同步抛出:

```typescript
// In streaming
for await (const event of s) {
  if (event.type === 'error') {
    // event.reason is either "error" or "aborted"
    // event.error is the AssistantMessage with partial content
    console.error(`Error (${event.reason}):`, event.error.errorMessage);
    console.log('Partial content:', event.error.content);
  }
}

// The final message will have the error details
const message = await s.result();
if (message.stopReason === 'error' || message.stopReason === 'aborted') {
  console.error('Request failed:', message.errorMessage);
  // message.content contains any partial content received before the error
  // message.usage contains partial token counts and costs
}
```

使用提供商集合时,认证失败(OAuth 刷新失败、未知提供商)以带 `stopReason: "error"` 的流错误呈现。直接调用 API 的 `streamSimple()` 则在缺少所需认证时同步抛出。

<a id="aborting-requests"></a>

### 中止请求

中止信号让你取消进行中的请求。被中止的请求满足 `stopReason === 'aborted'`:

```typescript
const controller = new AbortController();

// Abort after 2 seconds
setTimeout(() => controller.abort(), 2000);

const s = models.stream(model, {
  messages: [{ role: 'user', content: 'Write a long story', timestamp: Date.now() }]
}, {
  signal: controller.signal
});

for await (const event of s) {
  if (event.type === 'text_delta') {
    process.stdout.write(event.delta);
  } else if (event.type === 'error') {
    // event.reason tells you if it was "error" or "aborted"
    console.log(`${event.reason === 'aborted' ? 'Aborted' : 'Error'}:`, event.error.errorMessage);
  }
}

// Get results (may be partial if aborted)
const response = await s.result();
if (response.stopReason === 'aborted') {
  console.log('Request was aborted:', response.errorMessage);
  console.log('Partial content received:', response.content);
  console.log('Tokens used:', response.usage);
}
```

<a id="continuing-after-abort"></a>

### 中止后继续

被中止的消息可以加进对话上下文,并在后续请求里接着用:

```typescript
const context = {
  messages: [
    { role: 'user', content: 'Explain quantum computing in detail', timestamp: Date.now() }
  ]
};

// First request gets aborted after 2 seconds
const controller1 = new AbortController();
setTimeout(() => controller1.abort(), 2000);

const partial = await models.complete(model, context, { signal: controller1.signal });

// Add the partial response to context
context.messages.push(partial);
context.messages.push({ role: 'user', content: 'Please continue', timestamp: Date.now() });

// Continue the conversation
const continuation = await models.complete(model, context);
```

<a id="debugging-provider-payloads"></a>

### 调试提供商载荷

用 `onPayload` 回调查看发给提供商的请求载荷。它适合调试请求格式问题或提供商的校验错误。

```typescript
const response = await models.complete(model, context, {
  onPayload: (payload) => {
    console.log('Provider payload:', JSON.stringify(payload, null, 2));
  }
});
```

`stream`、`complete`、`streamSimple` 和 `completeSimple` 都支持这个回调。

<a id="observing-provider-stream-events"></a>

### 观察提供商流事件

用 `onProviderStreamEvent` 查看 pi 没有放进 `AssistantMessage` 的提供商专属字段。回调收到的是适配器在 pi 归一化之前拿到的已解析事件。把它当作只读,因为改动会影响归一化。它不保证是原始的 HTTP 字节或 SSE 帧。

```typescript
const openRouterModel = models.getModel('openrouter', 'openrouter/auto')!;
const response = await models.complete(openRouterModel, context, {
  headers: { "X-OpenRouter-Metadata": "enabled" },
  onProviderStreamEvent: (data) => {
    const chunk = data as Record<string, unknown>;
    if (chunk.openrouter_metadata) {
      console.log(chunk.openrouter_metadata);
    }
  },
});
```

回调按流顺序 await,所以慢回调会拖慢流的消费,抛出的错误会让请求失败。基于 SDK 的适配器只能暴露其 SDK 保留下来的字段。

<a id="custom-providers"></a>

## 自定义提供商

### createProvider()

`createProvider()` 用这些部件拼出一个提供商:身份、认证、模型列表和 API 实现(对话模型用 `api`,图像生成用 `images`,分类用 `classifiers`;至少给一个,见[图像生成](#image-generation))。本地推理服务器、代理,或任何兼容 OpenAI/Anthropic 的端点都可以用它:

```typescript
import { createModels, createProvider, envApiKeyAuth, type Model } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';

const ollamaModel: Model<'openai-completions'> = {
  id: 'llama-3.1-8b',
  name: 'Llama 3.1 8B (Ollama)',
  api: 'openai-completions',
  provider: 'ollama',
  baseUrl: 'http://localhost:11434/v1',
  reasoning: false,
  input: ['text'],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 128000,
  maxTokens: 32000
};

const ollama = createProvider({
  id: 'ollama',
  name: 'Ollama',
  baseUrl: 'http://localhost:11434/v1',
  // Every provider declares auth; keyless local servers resolve as configured with no key.
  auth: { apiKey: { name: 'Ollama', resolve: async () => ({ auth: {} }) } },
  models: [ollamaModel],
  api: openAICompletionsApi(),
});

const models = createModels();
models.setProvider(ollama);

await models.complete(models.getModel('ollama', 'llama-3.1-8b')!, context);
```

有真实 key 的提供商用 `envApiKeyAuth(displayName, envVars)` 得到标准行为(已存凭据优先,其次是第一个设了值的 env var):

```typescript
const proxy = createProvider({
  id: 'my-proxy',
  auth: { apiKey: envApiKeyAuth('My proxy API key', ['MY_PROXY_API_KEY']) },
  models: [/* ... */],
  api: openAICompletionsApi(),
});
```

混合 API 的提供商传一个以 `model.api` 为键的表;每个模型派发到它那个 API 的实现:

```typescript
import { anthropicMessagesApi } from '@earendil-works/pi-ai/api/anthropic-messages.lazy';
import { openAIResponsesApi } from '@earendil-works/pi-ai/api/openai-responses.lazy';

const gateway = createProvider({
  id: 'my-gateway',
  auth: { apiKey: envApiKeyAuth('Gateway key', ['GATEWAY_API_KEY']) },
  models: [/* models with api: 'anthropic-messages' or 'openai-responses' */],
  api: {
    'anthropic-messages': anthropicMessagesApi(),
    'openai-responses': openAIResponsesApi(),
  },
});
```

提供商范围的端点或请求转换放在提供商的 API 实现里:包装你作为 `api` 传入的 `ProviderStreams`,让每个请求在派发前都经过这个转换。Cloudflare 提供商就是这样,从解析后的提供商环境里实体化 account/gateway 端点占位符:

```typescript
function tenantStreams(streams: ProviderStreams): ProviderStreams {
  const withTenant = (model: Model<Api>) => ({ ...model, baseUrl: model.baseUrl.replace('{tenant}', tenantId) });
  return {
    stream: (model, context, options) => streams.stream(withTenant(model), context, options),
    streamSimple: (model, context, options) => streams.streamSimple(withTenant(model), context, options),
  };
}

const tenantGateway = createProvider({
  id: 'tenant-gateway',
  auth: { apiKey: envApiKeyAuth('Gateway key', ['GATEWAY_API_KEY']) },
  models: [/* ... */],
  api: tenantStreams(openAICompletionsApi()),
});
```

动态模型列表用 `fetchModels`,它可以返回所有类型的模型。`Models.refresh()` 刷新每个已配置的动态提供商,传入它生效的 API key 或刷新后的 OAuth 凭据。`ModelsStore` 持久化动态目录;两种存储默认都是内存实现。它的 `read`、`write` 和 `delete` 操作接受可选的取消,而 `Models` 把这些等待绑定到提供商刷新的信号上。

```typescript
const models = createModels({ credentials, modelsStore });
const llamacpp = createProvider({
  id: 'llamacpp',
  auth: { apiKey: { name: 'llama.cpp', resolve: async () => ({ auth: {} }) } },
  models: [],
  fetchModels: async ({ signal }) => fetchModelsFromServer('http://localhost:9931', signal),
  api: openAICompletionsApi(),
});

models.setProvider(llamacpp);
const result = await models.refresh({ signal });
if (result.aborted) console.log('refresh cancelled');
for (const [provider, error] of result.errors) console.error(provider, error);
```

省略 `Models.refresh()` 可选的信号时,它不设上限。提供商总能收到一个具体的 `RefreshModelsContext.signal`,网络请求和其他阻塞工作必须响应该信号。调用方给了信号时,即使自定义提供商不配合,`Models.refresh()` 也会在取消后很快带着 `aborted: true` 返回;提供商仍须响应该信号来停掉底层工作。

用 `models.refresh({ providers: ['openrouter'] })` 把工作报告限制在选定的提供商,用 `models.refresh({ allowNetwork: false })` 在不联网的情况下恢复已持久化的目录,或用 `models.refresh({ force: true })` 绕过提供商的新鲜度检查。模型读取保持同步,返回最近恢复或刷新的列表。

`createProvider()` 自动处理动态发布和持久化。手写的 `Provider.refreshModels()` 实现收到只读的 `context.stored` 快照,并通过 `context.publish({ persist?, update? })` 发布。省略 `persist` 表示存储不变;传一个 `ModelsStoreEntry` 就写入它;传 `persist: null` 删除它。`ModelsStoreEntry.models` 含所有类型的模型。发布会检查世代;把同步的内存目录改动放在 `update` 里,不要在发布前直接改状态。

自定义模型可以带 `headers`(例如藏在机器人检测后面的代理)和 `compat` 标记。`Models.getAuth(model)` 会包含这些模型请求头,流式方法在显式的请求请求头和 `transformHeaders` 之前把它们合并进来。见 [OpenAI 兼容性设置](#openai-compatibility-settings)。

`developer` 角色是 OpenAI 在推理模型上对 `system` 的替代,而许多其他兼容 OpenAI 的服务器拒绝它。因此 `openai-completions` 把系统消息(系统提示词和对话中途的系统消息)作为 `system` 发送,除非端点是 `api.openai.com`。设 `compat.supportsDeveloperRole` 覆盖这个行为。服务器不支持 `reasoning_effort` 时,把 `compat.supportsReasoningEffort` 设为 `false`。这常见于 Ollama、vLLM、SGLang 和类似的兼容 OpenAI 的服务器。

用模型级的 `thinkingLevelMap` 描述模型专属的思考控制。键是 pi 的思考等级(`off`、`minimal`、`low`、`medium`、`high`、`xhigh`、`max`)。到 `high` 为止缺少的标准等级用提供商默认值;`xhigh` 和 `max` 需要显式启用,且要求映射里有非 null 的条目。字符串值会发给提供商,`null` 表示该等级不受支持,映射可以跳过某些等级。

```typescript
const ollamaReasoningModel: Model<'openai-completions'> = {
  id: 'gpt-oss:20b',
  name: 'GPT-OSS 20B (Ollama)',
  api: 'openai-completions',
  provider: 'ollama',
  baseUrl: 'http://localhost:11434/v1',
  reasoning: true,
  input: ['text'],
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 131072,
  maxTokens: 32000,
  thinkingLevelMap: {
    minimal: null,
    low: null,
    medium: null,
    high: 'high',
    xhigh: null,
  },
  compat: {
    supportsDeveloperRole: false,
    supportsReasoningEffort: false,
  }
};
```

<a id="calling-api-implementations-directly"></a>

### 直接调用 API 实现

API 实现可以单独导入。每个模块恰好导出 `stream` 和 `streamSimple`,带该 API 的完整选项类型。直接调用绕过提供商认证和上下文归一化,所以要显式传 `apiKey`,并用 `normalizeContext()` 包装上下文:

```typescript
import { normalizeContext } from '@earendil-works/pi-ai';
import { stream } from '@earendil-works/pi-ai/api/anthropic-messages';

const s = stream(claudeModel, normalizeContext(context), {
  apiKey: process.env.ANTHROPIC_API_KEY,
  thinkingEnabled: true,
  thinkingBudgetTokens: 2048,
});
```

内置的 API 实现在 `./api/<api-id>` 下:

| API id | 选项类型 |
|--------|--------------|
| `anthropic-messages` | `AnthropicOptions` |
| `openai-completions` | `OpenAICompletionsOptions` |
| `openai-responses` | `OpenAIResponsesOptions` |
| `openai-codex-responses` | `OpenAICodexResponsesOptions` |
| `azure-openai-responses` | `AzureOpenAIResponsesOptions` |
| `google-generative-ai` | `GoogleOptions` |
| `google-vertex` | `GoogleVertexOptions` |
| `mistral-conversations` | `MistralOptions` |
| `bedrock-converse-stream` | `BedrockOptions` |

导入实现模块会加载它的 SDK。`./api/<id>.lazy` 包装器(提供商工厂用的就是它)在运行时或打包器支持动态 import 分块时,把这个加载推迟到第一次请求。旧版本遗留的原始 API 子路径(`./anthropic`、`./google`、`./mistral`、`./openai-completions` 等)已移除;改用 `@earendil-works/pi-ai/api/<api-id>`。

**Anthropic 消息线程:** 设了 `sessionId` 且 `cacheRetention` 不是 `"none"` 时,Anthropic 请求在服务器上从上一次回复继续(`message-threads-2026-08-12` beta),只发送新消息。请求里更早的部分有变动,或服务器无法继续时,发送完整请求。token 计数和提示词缓存不变。只有 `anthropic` 提供商在 `api.anthropic.com` 上默认开启;设 `compat.supportsMessageThreads` 改变这一点,例如对透传 `thread` 字段的网关。重复之前某个请求时用 `disableContinuation: true`,比如预热缓存。会话结束时调用 `cleanupSessionResources(sessionId)`。

<a id="openai-compatibility-settings"></a>

### OpenAI 兼容性设置

`openai-completions` API 由许多提供商实现,细节各有差异。默认情况下,库对少数已知的兼容 OpenAI 的提供商(Cerebras、xAI、Chutes、DeepSeek、NVIDIA NIM、Together AI、zAi、OpenCode、Cloudflare Workers AI 等)按 `baseUrl` 自动探测兼容性设置。自定义代理或未知端点可以通过 `compat` 字段覆盖这些设置。对 `openai-responses` 模型,compat 字段支持 Responses 专属的标记。

```typescript
interface OpenAICompletionsCompat {
  supportsStore?: boolean;           // Whether provider supports the `store` field (default: true)
  supportsDeveloperRole?: boolean;   // Send system messages of reasoning models as `developer` instead of `system` (default: true only for `api.openai.com`)
  supportsReasoningEffort?: boolean; // Whether provider supports `reasoning_effort` (default: true)
  supportsUsageInStreaming?: boolean; // Whether provider supports `stream_options: { include_usage: true }` (default: true)
  supportsStrictMode?: boolean;      // Whether provider supports `strict` in tool definitions (default: false; enabled in metadata for capable built-in models)
  supportsOpenAIGrammarTools?: boolean; // Whether to emit OpenAI custom Lark/regex grammar tools; false falls back to normal function tools (default: false; the generated catalog enables it for capable models)
  supportsMidConvoSystemMessages?: boolean; // Whether the model accepts system messages after the conversation started; false folds them into the leading prompt (default: false; the generated catalog enables it for verified models)
  supportsMidConvoToolAdditions?: boolean; // Whether system messages can add tools mid-conversation via Kimi-style `tools` system messages; requires supportsMidConvoSystemMessages (default: false)
  sendSessionAffinityHeaders?: boolean; // Send session-affinity data from `sessionId` (default: true for OpenRouter, false otherwise)
  sessionAffinityFormat?: 'openai' | 'openai-nosession' | 'openrouter'; // Format for session affinity: 'openai' uses `prompt_cache_key`, `session_id`, `x-client-request-id`, and `x-session-affinity`; 'openai-nosession' uses `prompt_cache_key`, `x-client-request-id`, and `x-session-affinity`; 'openrouter' uses `x-session-id` (default: auto-detected)
  maxTokensField?: 'max_completion_tokens' | 'max_tokens';  // Which field name to use (default: max_completion_tokens)
  requiresToolResultName?: boolean;  // Whether tool results require the `name` field (default: false)
  requiresAssistantAfterToolResult?: boolean; // Whether tool results must be followed by an assistant message (default: false)
  requiresNonNullAssistantContent?: boolean; // Whether replayed assistant messages with no text must send "" instead of null content (default: false)
  requiresThinkingAsText?: boolean;  // Whether thinking blocks must be converted to text (default: false)
  requiresReasoningContentOnAssistantMessages?: boolean; // Whether all replayed assistant messages must include empty reasoning_content when reasoning is enabled (default: auto-detected for DeepSeek)
  thinkingFormat?: 'openai' | 'openrouter' | 'deepseek' | 'together' | 'baseten' | 'zai' | 'qwen' | 'chat-template' | 'qwen-chat-template' | 'string-thinking'; // Format for reasoning param: 'openai' uses reasoning_effort, 'openrouter' uses reasoning: { effort }, 'deepseek' uses thinking: { type } plus reasoning_effort when supported, 'together' uses reasoning: { enabled } plus reasoning_effort when supported, 'baseten' uses configurable chat_template_args plus reasoning_effort when supported, 'zai' uses thinking: { type }, 'qwen' uses enable_thinking, 'chat-template' uses configurable chat_template_kwargs, 'qwen-chat-template' uses chat_template_kwargs.enable_thinking and preserve_thinking, 'string-thinking' uses top-level thinking (default: openai)
  chatTemplateKwargs?: Record<string, string | number | boolean | null | { '$var': 'thinking.enabled' | 'thinking.effort' | 'thinking.budget'; omitWhenOff?: boolean }>; // chat_template_kwargs values; use $var for pi-controlled thinking values
  chatTemplateArgs?: Record<string, string | number | boolean | null | { '$var': 'thinking.enabled' | 'thinking.effort' | 'thinking.budget'; omitWhenOff?: boolean }>; // chat_template_args values for thinkingFormat: 'baseten'; use $var for pi-controlled thinking values
  thinkingTokenBudgetField?: 'thinking_token_budget' | 'thinking_budget' | 'thinking_budget_tokens'; // Top-level field that caps reasoning tokens from thinkingBudgets (vLLM / Qwen / llama.cpp). Off by default.
  supportsThinkingTokenBudget?: boolean; // Alias for thinkingTokenBudgetField: 'thinking_token_budget' (vLLM). Prefer thinkingTokenBudgetField. Default: false.
  cacheControlFormat?: 'anthropic';  // Anthropic-style cache_control on system prompt, last tool, and last user/assistant text content
  openRouterRouting?: OpenRouterRouting; // OpenRouter routing preferences (default: {})
  vercelGatewayRouting?: VercelGatewayRouting; // Vercel AI Gateway routing preferences (default: {})
}

interface OpenAIResponsesCompat {
  supportsDeveloperRole?: boolean;   // Whether provider supports `developer` role vs `system` (default: true)
  sessionAffinityFormat?: 'openai' | 'openai-nosession' | 'openrouter'; // Session-affinity header format: 'openai' sends `session_id` and `x-client-request-id`; 'openai-nosession' sends `x-client-request-id`; 'openrouter' sends `x-session-id`. Does not affect the `prompt_cache_key` body param (default: auto-detected)
  supportsLongCacheRetention?: boolean; // Whether provider supports `prompt_cache_retention: "24h"` (default: true)
  supportsStrictMode?: boolean;      // Whether provider supports strict JSON-schema function tools (default: false; enabled in metadata for built-in OpenAI models)
  supportsOpenAIGrammarTools?: boolean; // Whether to emit OpenAI custom Lark/regex grammar tools; false falls back to normal function tools (default: false; the generated catalog enables it for capable models)
}
```

开启提示词缓存时,OpenRouter 请求会从 `sessionId` 发出 `x-session-id`。除非显式把 `sendSessionAffinityHeaders` 设为 false,Chat Completions 和 Anthropic Messages 都会自动探测 OpenRouter 端点。在兼容 Anthropic 的模型上,`sessionAffinityFormat: "openrouter"` 选择 `x-session-id`;未设置时用现有的 `x-session-affinity` 格式。显式的请求头优先于生成的请求头。

没有设 `compat` 时,库回退到基于 URL 的探测。只设了部分 `compat` 时,未指定的字段用探测出的默认值。这适用于:

- **LiteLLM 代理**:可能不支持 `store` 字段
- **自定义推理服务器**:可能用非标准的字段名
- **自托管端点**:功能支持可能不同

<a id="faux-provider-for-tests"></a>

## 用于测试的 Faux 提供商

`fauxProvider()` 构建一个带脚本化响应的内存提供商,供测试和演示用:

```typescript
import {
  createModels,
  fauxAssistantMessage,
  fauxProvider,
  fauxText,
  fauxThinking,
  fauxToolCall,
} from '@earendil-works/pi-ai';

const faux = fauxProvider({
  tokensPerSecond: 50 // optional
});

const models = createModels();
models.setProvider(faux.provider);

const model = faux.getModel();
const context = {
  messages: [{ role: 'user', content: 'Summarize package.json and then call echo', timestamp: Date.now() }]
};

faux.setResponses([
  fauxAssistantMessage([
    fauxThinking('Need to inspect package metadata first.'),
    fauxToolCall('echo', { text: 'package.json' })
  ], { stopReason: 'toolUse' })
]);

const first = await models.complete(model, context, {
  sessionId: 'session-1',
  cacheRetention: 'short'
});
context.messages.push(first);

context.messages.push({
  role: 'toolResult',
  toolCallId: first.content.find((block) => block.type === 'toolCall')!.id,
  toolName: 'echo',
  content: [{ type: 'text', text: 'package.json contents here' }],
  isError: false,
  timestamp: Date.now()
});

faux.setResponses([
  fauxAssistantMessage([
    fauxThinking('Now I can summarize the tool output.'),
    fauxText('Here is the summary.')
  ])
]);

const s = models.stream(model, context);
for await (const event of s) {
  console.log(event.type);
}

// Optional: multiple faux models for model-switching tests
const multiModel = fauxProvider({
  provider: 'faux-multi',
  models: [
    { id: 'faux-fast', reasoning: false },
    { id: 'faux-thinker', reasoning: true }
  ]
});
models.setProvider(multiModel.provider);
const thinker = multiModel.getModel('faux-thinker');

console.log(thinker?.reasoning);
console.log(faux.getPendingResponseCount());
console.log(faux.state.callCount);
```

说明:
- 响应按请求开始顺序从一个队列里取出。
- 队列为空时,faux 提供商返回一条助手错误消息,`errorMessage: "No more faux responses queued"`。
- 用 `faux.setResponses([...])` 替换剩下的队列,用 `faux.appendResponses([...])` 追加更多响应。
- `faux.models` 暴露所有 faux 模型。`faux.getModel()` 返回第一个,`faux.getModel(id)` 返回指定的那个。
- 脚本化的助手回复用 `fauxAssistantMessage(...)`。用 `fauxText(...)`、`fauxThinking(...)` 和 `fauxToolCall(...)` 构建内容块,不必手动填底层字段。
- 用量按大约每 4 个字符 1 token 估算。有 `sessionId` 且 `cacheRetention` 不是 `"none"` 时,自动模拟提示词缓存的读和写。
- 工具调用参数通过 `toolcall_delta` 分片增量流式传输。
- 默认每个流式分片在自己的 microtask 里发出。设 `tokensPerSecond` 按真实速度控制分片的投递节奏。
- 预期用法是每个句柄一条确定性的脚本流程。需要相互独立的并发流程时,用不同的 `provider` id 建多个 faux 提供商。

<a id="cross-provider-handoffs"></a>

## 跨提供商交接

这个库支持同一段对话在不同 LLM 提供商之间无缝交接。你可以在对话中途换模型,同时保留上下文,包括文本、工具调用和工具结果。

把一个提供商的消息发给另一个提供商时,库会自动转换它们以兼容:

- **用户消息和工具结果消息**原样传递
- **来自同一提供商、API 和模型的助手消息**原样保留,包括思考块
- **来自不同模型的助手消息**会丢掉思考块。签名和加密的推理只对产生它们的模型有效,而以纯文本发送的可读思考会让新模型把它当作回复的一部分
- **工具调用和普通文本**原样保留

```typescript
import { createModels, type Context } from '@earendil-works/pi-ai';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';
import { googleProvider } from '@earendil-works/pi-ai/providers/google';

const models = createModels();
models.setProvider(anthropicProvider());
models.setProvider(openaiProvider());
models.setProvider(googleProvider());

const context: Context = { messages: [] };

// Start with Claude
const claude = models.getModel('anthropic', 'claude-sonnet-4-5')!;
context.messages.push({ role: 'user', content: 'What is 25 * 18?', timestamp: Date.now() });
context.messages.push(await models.completeSimple(claude, context, { reasoning: 'medium' }));

// Switch to GPT-5 - it sees Claude's answer, but not Claude's thinking
const gpt5 = models.getModel('openai', 'gpt-5-mini')!;
context.messages.push({ role: 'user', content: 'Is that calculation correct?', timestamp: Date.now() });
context.messages.push(await models.complete(gpt5, context));

// Switch to Gemini
const gemini = models.getModel('google', 'gemini-2.5-flash')!;
context.messages.push({ role: 'user', content: 'What was the original question?', timestamp: Date.now() });
const geminiResponse = await models.complete(gemini, context);
```

所有提供商都能处理来自其他提供商的消息:文本、工具调用和结果(含图像)、思考块(换模型时丢掉),以及带部分内容的被中止消息。这支持灵活的工作流:先用快模型起步,复杂推理时换更强的模型,或在提供商故障期间保持连续。

<a id="system-messages"></a>

## 系统消息

`Context.systemPrompt` 和 `Context.tools` 是一条前置系统消息的简写。公开入口点(`Models.stream()`、`streamSimple()`、`complete()`、`completeSimple()`)接受一个 `Context` 并调用一次 `normalizeContext()`;它们下面的一切,包括 `Provider.stream()`、`ProviderStreams` 和 API 实现模块,收到的是由此得到的 `TranscriptContext`,它只有 `messages`。转录本也可以在对话后面带系统消息,从而不改写历史就改变提示词或工具集:

```typescript
interface SystemMessage {
  role: "system";
  content: string | TextContent[];             // leading: base prompt; later: added instructions
  sections?: Record<string, string | null>;    // named prompt sections; later messages patch by name, null removes
  toolsAdded?: Tool[];                         // tools that become available here
  toolsRemoved?: ToolReference[];              // tools that stop being available here
  timestamp: number;
}
```

各段是不透明的文本,原样渲染在 `content` 之后,用空行连接。让每一段自身可界定(一个标签、一个标题),模型才能把更新和原文对应起来。按顺序重放每条系统消息就得到当前的提示词和工具;重放助手接收消息列表作为输入:

```typescript
import { getCurrentSystemPrompt, getCurrentTools } from "@earendil-works/pi-ai";

const messages: Message[] = [
  { role: "system", content: "You are helpful.", sections: { rules: "<rules>Be brief.</rules>" }, toolsAdded: [readTool], timestamp: 1 },
  { role: "user", content: "hi", timestamp: 2 },
  { role: "system", content: "", sections: { rules: "<rules>Be thorough.</rules>" }, toolsRemoved: [{ name: "read" }], timestamp: 3 },
];
getCurrentSystemPrompt(messages); // "You are helpful.\n\n<rules>Be thorough.</rules>"
getCurrentTools(messages);        // []
```

自定义的 `Provider` 或 `ProviderStreams` 实现用同样方式从 `context.messages` 读取提示词和工具;在那一层,`context.systemPrompt` 和 `context.tools` 并不存在。

接受对话中途系统消息的模型(compat 设置里的 `supportsMidConvoSystemMessages`,生成的目录为已验证的模型设了它)就地收到后面每条系统消息,所以缓存的前缀保持不变;段的改动以名字框好给模型看。其他所有模型收到 `collapseSystemMessages(transcript)`:重放出的提示词和当前工具作为前置系统消息,后面的系统消息被丢掉。同时设了 `supportsMidConvoToolChanges` 的 Anthropic 模型把工具改动作为原生块发送(`inline-tools-2026-09-15` beta):顶层工具列表放着初始工具加一个稳定的延迟占位符,从不变化;后面的工具在 `tool_addition` 块里按值定义(同名下的新定义替换旧定义),移除则是 `tool_removal` 引用,所以工具改动不会让提示词缓存失效。这至少需要一个初始工具;否则当前工具列表连同系统文本一起放在顶层发送。带 `supportsAdditionalTools` 的 OpenAI Responses 模型像 Codex 一样,把每个工具声明在 `additional_tools` 条目里:初始工具在输入头部的一条里,后面的新增和重定义在它们的消息里,没有顶层工具列表。较后的条目替换较早条目的同名定义,但不能替换顶层工具或移除任何工具,所以移除以文本形式告知,后续更新重申仍不可用的工具,调用被移除的工具在执行时失败。只有 `supportsToolSearch` 的 OpenAI Responses 模型,以及带 `supportsMidConvoToolAdditions` 的 Kimi 模型,把新工具锚在它们的消息上;一次移除或重新声明名字时,会把截至那一点的工具状态一次性移入顶层列表。其余情况都在顶层发送当前工具列表。

<a id="context-serialization"></a>

## 上下文序列化

`Context` 对象可以用标准 JSON 方法轻松序列化和反序列化,所以持久化对话、实现聊天历史或在服务之间传递上下文都很简单:

```typescript
const context: Context = {
  systemPrompt: 'You are a helpful assistant.',
  messages: [
    { role: 'user', content: 'What is TypeScript?', timestamp: Date.now() }
  ]
};

const model = models.getModel('openai', 'gpt-4o-mini')!;
const response = await models.complete(model, context);
context.messages.push(response);

// Serialize the entire context
const serialized = JSON.stringify(context);

// Save to database, localStorage, file, etc.
localStorage.setItem('conversation', serialized);

// Later: deserialize and continue the conversation
const restored: Context = JSON.parse(localStorage.getItem('conversation')!);
restored.messages.push({ role: 'user', content: 'Tell me more about its type system', timestamp: Date.now() });

// Continue with any model
const newModel = models.getModel('anthropic', 'claude-3-5-haiku-20241022')!;
const continuation = await models.complete(newModel, restored);
```

模型也是普通可序列化的数据,不附带函数或实现,所以记录"这段对话用的是哪个模型"只需一次 `JSON.stringify`。

> **注意:** 上下文包含图像时(按图像输入一节的做法编码成 base64),它们也会被序列化。

<a id="browser-usage"></a>

## 浏览器用法

这个库支持浏览器环境。核心入口点和提供商工厂没有副作用,打包干净。浏览器里拿不到环境变量,所以显式传 API key;或者注入一个 `CredentialStore`(例如基于 localStorage),让提供商认证从已存凭据里解析:

```typescript
import { createModels } from '@earendil-works/pi-ai';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';

const models = createModels();
models.setProvider(anthropicProvider());

const model = models.getModel('anthropic', 'claude-3-5-haiku-20241022')!;
const response = await models.complete(model, {
  messages: [{ role: 'user', content: 'Hello!', timestamp: Date.now() }]
}, {
  apiKey: 'your-api-key'
});
```

> **安全警告:** 在前端代码里暴露 API key 很危险。任何人都能提取并滥用你的 key。这种方式只用于内部工具或演示。生产应用请用后端代理来保管 API key。

浏览器兼容性说明:

- Amazon Bedrock(`bedrock-converse-stream`)在浏览器环境里不受支持。它仍可能出现在模型列表里;调用会在运行时失败。
- OAuth 登录流程只在 Node 上可用。它们在打包器无法识别的 import 后面懒加载,所以注册一个支持 OAuth 的提供商不会把 Node 专属代码拉进浏览器包,只有真正登录时才会。
- Web 应用里需要 Bedrock 或基于 OAuth 的认证时,用服务端代理或后端服务。

<a id="bundling-and-tree-shaking"></a>

## 打包与 Tree Shaking

想要小的打包产物和低开销的免打包脚本时,只导入模型运行时和你需要的提供商:

```typescript
import { createModels } from '@earendil-works/pi-ai/models';
import { openaiProvider } from '@earendil-works/pi-ai/providers/openai';

const models = createModels();
models.setProvider(openaiProvider());
```

规则:

- `@earendil-works/pi-ai/models` 导出模型运行时(`createModels`、`createProvider`、模型助手及其类型),不含 schema 校验、内置目录和 SDK 实现。其他类型仍可从根入口用 `import type`。
- `@earendil-works/pi-ai` 是核心入口点,不导入内置目录、真实提供商工厂或 SDK 实现,但会立即导入 schema 校验(pi-schema)。免打包的 Node 脚本不会对它用不到的导出做 tree shaking;只需要那些子路径时,优先用 `./models`、`./providers/faux` 和具体的 `./utils/*`。
- `@earendil-works/pi-ai/providers/<provider>` 只导入该提供商的目录和懒加载的 API 包装器。
- `@earendil-works/pi-ai/providers/all` 导入每个内置提供商工厂和所有目录。只在想要完整的内置集合时用它们。
- 有代码分块时,提供商 SDK 留在懒加载的分块里,第一次请求时才加载。
- 没有代码分块时,打包器会把可达的懒加载 API 实现折进单个产物里。于是单提供商的产物包含该提供商的 SDK;`providers/all` 包含所有静态可见的 SDK。Bedrock 是例外:它的 AWS SDK 实现通过打包器无法识别的 Node 专属 import 加载。
- 直接导入 `@earendil-works/pi-ai/api/<api-id>` 会立即加载该 API 实现及其 SDK。

新的打包应用避免用 `@earendil-works/pi-ai/compat`;它保留旧的全局 API,并导入完整的内置目录接口面。

单文件 Node ESM 产物里,某些 SDK 依赖内部仍可能用动态的 CommonJS `require()`。看到 `Dynamic require of "child_process" is not supported` 这类错误时,给产物加一个 Node `require` shim。用 esbuild:

```bash
esbuild app.js --bundle --platform=node --format=esm \
  --banner:js='import { createRequire } from "module";const require = createRequire(import.meta.url);' \
  --outfile=app.bundle.js
```

这只适用于 Node 产物;不是浏览器或 Cloudflare Workers 的解决办法。

Bedrock 只在 Node 上可用。像其他提供商一样添加它:

```typescript
import { createModels } from '@earendil-works/pi-ai';
import { amazonBedrockProvider } from '@earendil-works/pi-ai/providers/amazon-bedrock';

const models = createModels();
models.setProvider(amazonBedrockProvider());
```

普通的 Node 包用法和代码分块产物里,Bedrock 懒加载它的 AWS SDK 实现。必须包含 Bedrock 支持的独立单文件产物,要显式注册实现模块:

```typescript
import { setBedrockProviderModule } from '@earendil-works/pi-ai/api/bedrock-converse-stream.lazy';
import { bedrockProviderModule } from '@earendil-works/pi-ai/bedrock-provider';

setBedrockProviderModule(bedrockProviderModule);
```

那个显式覆盖会把 AWS SDK 打包进来。没有它时,Bedrock 不透明的运行时 import 期望包的 Bedrock 实现文件在运行时可用。

按动态 import 分块的 Node 产物(esbuild `splitting: true`)可以把 Bedrock 和 OAuth 登录流程留在产物里但保持懒加载:用字面的动态 import 注册加载器,打包器会把它们变成首次使用时才加载的分块:

```typescript
import { registerLazyBedrockProvider } from '@earendil-works/pi-ai/lazy-bedrock-provider';
import { registerLazyOAuthFlows } from '@earendil-works/pi-ai/lazy-oauth';

registerLazyBedrockProvider();
registerLazyOAuthFlows();
```

这两个模块只在 Node 上可用;绝不要导入浏览器包。

### 按提供商限定的环境覆盖

在流式选项里传 `env`,把提供商配置限定到一次请求。`env` 里的值优先于进程环境变量,用于提供商认证和配置,例如 Cloudflare account ID、Azure OpenAI 设置、Vertex 项目/位置、Bedrock 设置、`PI_CACHE_RETENTION` 以及 `HTTP_PROXY`/`HTTPS_PROXY`。

```typescript
const models = builtinModels();
const model = models.getModel('cloudflare-ai-gateway', 'workers-ai/@cf/zai-org/glm-5.3')!;

const response = await models.complete(model, context, {
  env: {
    CLOUDFLARE_API_KEY: '...',
    CLOUDFLARE_ACCOUNT_ID: 'account-id',
    CLOUDFLARE_GATEWAY_ID: 'gateway-id'
  }
});
```

一个进程需要按请求给不同提供商设置,或希望环境里的环境变量不漏进某次提供商调用时,用它。

<a id="oauth-providers"></a>

## OAuth 提供商

几个提供商支持用 OAuth 认证代替静态 API key:

- **Anthropic**(Claude Pro/Max 套餐)
- **OpenAI**(Sign in with ChatGPT:用 ChatGPT 套餐接 OpenAI API)
- **OpenAI Codex**(ChatGPT Plus/Pro 套餐,可访问 GPT-5.x Codex 模型)
- **GitHub Copilot**(Copilot 套餐)
- **OpenRouter**(OAuth PKCE,签出一个由用户控制的 API key)
- **Google AI Ultra 套餐**(需要你应用自己的 Google client,见下文)

这些提供商都在 `provider.auth.oauth` 上带一个 `OAuthAuth`,有三个操作:`login(interaction)` 用与提供商无关的 `AuthInteraction.prompt()`/`notify()` 协议并返回凭据,`refresh(credential, signal)` 在适用时刷新即将过期的凭据,`toAuth(credential)` 推导出请求认证(GitHub Copilot 按账号的 base URL 就来自这里)。提供商的登录交互和刷新调用总带一个具体的中止信号。刷新是自动的:`models.getAuth(providerId)` 和请求路径在凭据存储锁下刷新过期 token,所以并发请求和进程不会重复刷新。OpenRouter 的 OAuth 流程返回的是一个永久 API key,所以它的刷新操作是空操作。

```typescript
import { createModels } from '@earendil-works/pi-ai';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';

const models = createModels({ credentials: myStore }); // persistent CredentialStore
models.setProvider(anthropicProvider());

// Login: Models drives the flow and persists the credential
await models.login('anthropic', 'oauth', {
  prompt: async (p) => {
    // p.type: 'text' | 'secret' | 'select' | 'manual_code'
    // manual_code prompts race a local callback server; p.signal aborts them when the server wins
    // a select may name a default option (p.default) an app can pick without asking
    return await askUser(p.message);
  },
  notify: (event) => {
    // event.type: 'info' | 'auth_url' | 'device_code' | 'progress'
    if (event.type === 'info') {
      console.log(event.message);
      for (const link of event.links ?? []) console.log(`${link.label ?? 'More information'}: ${link.url}`);
    }
    if (event.type === 'auth_url') console.log(`Open: ${event.url}`);
    if (event.type === 'device_code') console.log(`Code: ${event.userCode} at ${event.verificationUri}`);
    if (event.type === 'progress') console.log(event.message);
  },
});

// From here on, requests resolve and refresh the token automatically
const model = models.getModel('anthropic', 'claude-sonnet-4-5')!;
await models.complete(model, context);

// Logout
await models.logout('anthropic');
```

浏览器登录会把浏览器送回流程在这台机器上启动的 loopback 回调服务器。浏览器到不了它的(例如为远程机器提供服务的 web 应用),可以用交互里可选的 `catchRedirect` 成员自己接住跳转。流程调用它时给出提供商接受的地址(`accepts`:`exact`、`loopback` 或 `any`)、跳转将携带的 `state`,以及流程不再等待后就中止的 `signal`。应用回答让浏览器回到的地址,以及一个 `wait()`:它在浏览器到达的完整地址上 resolve,接不住这个请求时返回 `undefined`,流程于是自己监听。两种情况下都可以把跳转 URL 粘贴进 `manual_code` 提示。目前只有 Radius 用它;其他流程自己监听。

```typescript
await models.login('radius', 'oauth', {
  prompt, notify,
  catchRedirect: async ({ accepts, state, signal }) => {
    if (accepts.type === 'exact' || !state) return undefined; // this app cannot serve that address
    const uri = `${myAppOrigin}/oauth/callback`;           // e.g. http://127.0.0.1:8080/oauth/callback
    return { uri, wait: () => myCallbackRoute.next(state, signal) }; // resolves with the full callback URL
  },
});
```

Google AI Ultra 套餐提供商不属于 `builtinProviders()`。Google 逐个批准各应用的 OAuth client,不允许应用共用一个,所以 pi-ai 不自带。在自己的 Google Cloud 项目里注册一个 `Desktop app` client,让 Google 批准它,再用它添加这个提供商。Google 还用 `User-Agent`(`<app>/<version>`)识别应用,所以要设置你应用的身份(见[客户端身份](#client-identity)):

```typescript
import { googleAiUltraProvider } from '@earendil-works/pi-ai/providers/google-ai-ultra';

models.setProvider(googleAiUltraProvider({ clientId: '<your client id>', clientSecret: '<your client secret>' }));
```

### Vertex AI

Vertex AI 模型支持 Google Cloud API key 或 Application Default Credentials(ADC)之一。它自带的 API key 登录流程可以配置其中任一种方式:

- **API key**:设 `GOOGLE_CLOUD_API_KEY`,或在调用选项里传 `apiKey`。
- **本地开发(ADC)**:运行 `gcloud auth application-default login`
- **CI/生产(ADC)**:把 `GOOGLE_APPLICATION_CREDENTIALS` 指向服务账号的 JSON key 文件

用 ADC 时,还要设 `GOOGLE_CLOUD_PROJECT`(或 `GCLOUD_PROJECT`)和 `GOOGLE_CLOUD_LOCATION`。也可以在调用选项里传 `project`/`location`。用 `GOOGLE_CLOUD_API_KEY` 时,`project` 和 `location` 不是必需的。

```bash
# Local (uses your user credentials)
gcloud auth application-default login
export GOOGLE_CLOUD_PROJECT="my-project"
export GOOGLE_CLOUD_LOCATION="us-central1"

# CI/Production (service account key file)
export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
```

官方文档:[Application Default Credentials](https://cloud.google.com/docs/authentication/application-default-credentials)

<a id="cli-login"></a>

### CLI 登录

最快的认证方式:

```bash
npx @earendil-works/pi-ai login              # interactive provider selection
npx @earendil-works/pi-ai login anthropic    # login to specific provider
npx @earendil-works/pi-ai list               # list available providers
```

凭据保存在当前目录的 `auth.json` 里。

<a id="programmatic-oauth"></a>

### 编程式 OAuth

内置的登录和刷新流程是私有的提供商实现。用提供商自带的 `OAuthAuth`:它能与 `CredentialStore` 组合,并通过 `Models` 获得带锁的自动刷新。`@earendil-works/pi-ai/oauth` 入口点只保留 coding-agent 扩展 OAuth 兼容性所需的类型声明。

各提供商说明:

**OpenAI Codex**:已被 OpenAI 提供商上的 Sign in with ChatGPT 取代。需要 ChatGPT Plus 或 Pro 套餐。它提供 GPT-5.x Codex 模型的访问,带扩展的上下文窗口和推理能力。流式选项里给了 `sessionId`、且 `cacheRetention` 不是 `"none"` 时,库自动处理基于会话的提示词缓存。你可以在流式选项里把 `transport` 设为 `"sse"`、`"websocket"` 或 `"auto"`,选择 Codex Responses 的传输方式。用 WebSocket 且带 `sessionId`、开启缓存保留时,连接按会话复用,闲置 5 分钟后过期。用完调用 `cleanupSessionResources(sessionId)`,免得池化的连接让进程一直活着。

**Azure OpenAI (Responses)**:只用 Responses API。设 `AZURE_OPENAI_API_KEY`,以及 `AZURE_OPENAI_BASE_URL` 或 `AZURE_OPENAI_RESOURCE_NAME` 之一。`AZURE_OPENAI_BASE_URL` 同时支持 `https://<resource>.openai.azure.com` 和 `https://<resource>.cognitiveservices.azure.com`;根端点自动规整为 `.../openai/v1`。需要时用 `AZURE_OPENAI_API_VERSION`(默认 `v1`)覆盖 API 版本。部署名默认被当作模型 ID;要覆盖,用 `azureDeploymentName`,或用逗号分隔的 `model-id=deployment` 对(例如 `gpt-4o-mini=my-deployment,gpt-4o=prod`)设 `AZURE_OPENAI_DEPLOYMENT_NAME_MAP`。基于旧部署的 URL 是有意不支持的。

**GitHub Copilot**:遇到 "The requested model is not supported" 错误时,在 VS Code 里手动启用该模型:打开 Copilot Chat,点击模型选择器,选中该模型(警告图标),然后点 "Enable"。

<a id="migrating-from-the-old-global-api"></a>

## 从旧的全局 API 迁移

旧版本暴露了一个全局 API:靠全局注册表按 `model.api` 派发的 `stream()`/`complete()`、同步的 `getModel()`/`getModels()`/`getProviders()` 目录读取、`registerApiProvider()`、`getEnvApiKey()`,以及每个 API 各自的懒加载流函数。这套接口原样留在 **compat 入口点**上:

```typescript
// Before
import { getModel, complete } from '@earendil-works/pi-ai';

// After (verbatim behavior, one import-path change)
import { getModel, complete } from '@earendil-works/pi-ai/compat';
```

compat 是根入口点的严格超集,所以一个文件可以整体换掉导入路径。它会在未来某个版本移除;迁移到 `createModels()` 加提供商工厂:

| 旧 | 新 |
|-----|-----|
| `getModel('openai', 'gpt-4o-mini')` | `models.getModel('openai', 'gpt-4o-mini')`,或 `providers/all` 的 `getBuiltinModel()` |
| `getModels('anthropic')` / `getProviders()` | `models.getModels('anthropic')` / `models.getProviders()`,或 `getBuiltin*` |
| `stream(model, ctx, opts)`(注入环境 key) | `models.stream(model, ctx, opts)`(提供商认证解析) |
| `registerApiProvider({ api, stream, streamSimple })` | `createProvider({ id, auth, models, api })` + `models.setProvider()` |
| `getEnvApiKey('openai')` | `await models.getAuth(model.provider)` |
| `streamAnthropic(model, ctx, opts)` | `@earendil-works/pi-ai/api/anthropic-messages` 的 `stream`,或集合里的一个提供商 |
| `registerFauxProvider()` | `fauxProvider()` + `models.setProvider()` |
| `getImageModel('openrouter', id)` / `generateImages(model, ctx, { apiKey })` | `models.getModelOfType('image', 'openrouter', id)` / `models.generateImages(model, ctx)` |

短暂存在过的独立 `ImagesModels`/`ImagesProvider` 集合(`createImagesModels()`、`createImagesProvider()`、`openrouterImagesProvider()`、`builtinImagesModels()`)已经去掉了:图像模型现在住在普通提供商上。把 `builtinImagesModels()` 换成 `builtinModels()`,`imagesModels.getModel()` 换成 `models.getModelOfType('image', ...)`,`createImagesProvider({ models, api })` 换成 `createProvider({ models, images })`。旧的复数图像类型名已移除;改用 `ImageModel` 和 `ImageApi`,并给图像模型字面量加上 `type: "image"`。

<a id="development"></a>

## 开发

### 添加新提供商

添加一个新的 LLM 提供商要改多个文件。分层布局:API 实现在 `src/api/`,提供商工厂在 `src/providers/`,稳定的生成目录包装器在 `src/providers/<id>.models.ts`,由 `src/models.generated.ts` 注册它们。这份清单覆盖所有必要步骤:

#### 1. 核心类型(`src/types.ts`)

- 如果是新 API,把 API 标识符加进 `KnownApi`(例如 `"bedrock-converse-stream"`)
- 把提供商名加进 `KnownProvider`(例如 `"amazon-bedrock"`)
- 把选项类型加进 `ApiOptionsMap`

#### 2. API 实现(`src/api/<api-id>.ts`,只有新 API 才需要)

新建一个 API 实现文件(例如 `bedrock-converse-stream.ts`),恰好导出 `stream` 和 `streamSimple`,外加:

- 一个扩展 `StreamOptions` 的选项接口(例如 `BedrockOptions`)
- 消息转换函数,把 `TranscriptContext` 的消息转成提供商格式;用 `getInitialSystemMessage()`、`getCurrentTools()` 和 `resolveTranscript()` 从转录本读取提示词和工具
- 提供商支持工具时的工具转换
- 响应解析,发出标准化事件(`text`、`tool_call`、`thinking`、`usage`、`stop`)

加一个懒加载包装器 `src/api/<api-id>.lazy.ts`(通过 `lazyApi()` 的 `<name>Api()`),让提供商能引用实现而不导入它的 SDK。需要在 `@earendil-works/pi-ai` 里保持可用的根级 `export type` 再导出,加到 `src/index.ts`。

#### 3. 模型目录(`catalog/providers/<id>.ts`)

- 添加提供商定义并在 `catalog/providers/index.ts` 里注册;构建顺序和辅助函数见 `catalog/README.md`
- 把对话和支持工具的提供商数据映射为 `Model`,图像生成数据映射为 `ImageModel`,models.dev 的 `type: "decision"` 条目映射为 `ClassifierModel`;水合按 API 分组那些被忽略的 `src/providers/data/<id>.json` 值,而稳定的 `src/providers/<id>.models.ts` 包装器直接从这些 JSON 键推导精确的模型/API 类型
- 让模型 id 在每个提供商和模型类型内唯一;一个上游模型支持多种操作时发出独立条目
- 提供商专属的差异(定价格式、能力标记、模型 ID 转换)在提供商定义里处理

#### 4. 提供商工厂(`src/providers/<id>.ts`)

- 用 `createProvider()` 把目录 + 认证 + 懒加载 API 包装器接起来
- 认证:标准 key 的提供商用 `envApiKeyAuth`,环境凭据(AWS profile、ADC)用自定义的 `ApiKeyAuth`,有 OAuth 流程的地方用 `lazyOAuth`
- 在 `src/providers/all.ts` 里注册这个工厂
- 如果是新 API:在 `src/compat.ts` 的内置列表里注册它;`package.json` 里的 `./api/*` 子路径导出已经覆盖了这个新模块

#### 5. 测试(`test/`)

新建或更新测试文件,覆盖这个新提供商:

- `stream.test.ts` - 基本的流式和工具使用
- `tokens.test.ts` - token 用量上报
- `abort.test.ts` - 请求取消
- `empty.test.ts` - 空消息处理
- `context-overflow.test.ts` - 上下文上限错误
- `unicode-surrogate.test.ts` - Unicode 处理
- `tool-call-without-result.test.ts` - 没有结果的工具调用
- `image-tool-result.test.ts` - 工具结果里的图像
- `total-tokens.test.ts` - token 计数准确性
- `cross-provider-handoff.test.ts` - 跨提供商的上下文重放
- `providers.test.ts` - 提供商列表和认证解析

对 `cross-provider-handoff.test.ts`,至少加一组提供商/模型。提供商暴露多个模型家族时(例如 GPT 和 Claude),每个家族至少加一组。

认证非标准的提供商(AWS、Google Vertex),建一个像 `bedrock-utils.ts` 这样的工具文件,放凭据检测的辅助函数。

#### 6. Coding Agent 集成(`../coding-agent/`)

更新 `src/core/model-resolver.ts`:

- 在 `defaultModelPerProvider` 里给这个提供商加一个默认模型 ID

更新 `src/cli/args.ts`:

- 在帮助文本里加上环境变量的说明

更新 `docs/providers.md`:

- 加设置说明、环境变量和 `auth.json` 里的 key

#### 7. 文档

更新 `packages/ai/README.md`:

- 加到支持的提供商一节
- 记录任何提供商专属的选项或认证要求
- 把环境变量加到环境变量一节

#### 8. 变更日志

在 `packages/ai/CHANGELOG.md` 的 `## [Unreleased]` 下加一条:

```markdown
### Added
- Added support for [Provider Name] provider ([#PR](link) by [@author](link))
```

<a id="license"></a>

## 许可

MIT
