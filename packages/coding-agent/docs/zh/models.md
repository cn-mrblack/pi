# 选择模型

内置提供商先用 `/login` 登录,再用 `/model` 选择模型。只有当 Pi 尚未包含你需要的提供商或端点时,才使用自定义模型配置。

## 选择连接方式

| 你有什么 | 推荐设置 |
|---|---|
| 支持的[订阅](subscriptions.md) | 通过 `/login` 登录 |
| 提供商 API key | 通过 `/login` 存储,或设置对应的环境变量 |
| 本地 GGUF 模型 | 把 Pi 连接到 llama.cpp 路由器 |
| OpenAI、Anthropic 或 Google 兼容的端点 | 添加到 `models.json` |
| 使用自定义协议或认证流程的提供商 | 编写或安装提供商扩展 |

在[模型目录](https://pi.dev/models)中查看当前的提供商、模型 ID、能力、上下文限制和定价。Pi 启动时使用内置目录,并可以用 pi.dev 上更新的目录数据覆盖。已缓存的目录数据离线时仍然可用;运行 `pi update --models` 强制刷新。

<a id="authenticate"></a>

## 认证

运行 `/login` 并选择提供商。Pi 把凭据存储在 [`auth.json`](configuration.md)中。运行 `/logout` 移除某个提供商的已存凭据。

你也可以通过提供商的环境变量提供 API key。这在 CI 和其他 Pi 不应写入凭据的环境中很有用。[提供商](providers.md)列出了各环境变量和提供商专属的设置步骤。

配置了多个凭据来源时,Pi 优先使用运行时的 `--api-key`,其次是已存的 `auth.json` 凭据、`models.json` 中的 `apiKey`,最后是提供商的环境变量或环境中的云凭据。提供商扩展可以定义自己的认证行为。

保持 `auth.json` 和凭据命令私密。信任项目之后,项目设置和扩展可以在 Pi 进程内执行。从不受信任的目录加载配置之前,先阅读[安全](security.md)。

## 选择模型

运行 `/model` 搜索可用模型。选择器只显示提供商有可用认证的模型。在某个模型上按 `Ctrl+S`,把它保存为新会话的默认模型。

运行 `/thinking` 为当前模型选择思考等级。在这里按 `Ctrl+S` 保存启动时的等级。Pi 把选项限制为所选模型支持的等级。

`Ctrl+P` 在可用模型间循环。用 `/scoped-models` 控制这个循环并保存选择,或通过[设置](settings.md)配置模型模式。

会话会记录模型和思考等级的变更。恢复会话时它们随之恢复,不影响新会话的默认值。

## 连接本地模型

Pi 与 llama.cpp 路由器直接集成。路由器发现 GGUF 文件并按需加载模型。Pi 的 `/llama` 命令管理路由器,`/model` 从中选择已加载的模型。

服务器启动、模型布局、下载和连接排查见[使用 llama.cpp 运行本地模型](llama-cpp.md)。

Ollama、LM Studio、vLLM、SGLang 等兼容服务器,在 `models.json` 中配置兼容端点(见下文)。

<a id="configure-a-compatible-endpoint"></a>

## 配置兼容端点

当端点使用 Pi 已支持的 API 时,用 [`models.json`](configuration.md)接入。这包括大多数 Ollama、LM Studio、vLLM、SGLang 和代理部署。

```json
{
  "$schema": "https://pi.dev/schemas/models.schema.json",
  "providers": {
    "ollama": {
      "baseUrl": "http://localhost:11434/v1",
      "api": "openai-completions",
      "apiKey": "ollama",
      "models": [
        { "id": "qwen2.5-coder:7b" }
      ]
    }
  }
}
```

这个占位 key 让模型对 Pi 可用;Ollama 会忽略它。需要认证的端点,`apiKey` 和 header 值可以使用 `$NAME` 或 `${NAME}` 环境变量插值、字面值,或以 `!command` 开头的命令。`$$` 和 `$!` 分别产生字面的 `$` 和 `!`。`models.json` 中的命令在请求时运行,Pi 不缓存它们。

打开 `/model` 会重新加载该文件。一个 `models` 条目会在该提供商上添加或替换同类型、同 ID 的模型;未设置 `type` 的条目都是聊天模型(见[声明决策与图像模型](#declare-decision-and-image-models))。用 `modelOverrides` 在不替换提供商机型列表的情况下修改已有内置或扩展聊天模型的元数据,用 `imageModelOverrides` 或 `classifierModelOverrides` 修改图像和决策模型。未知的覆盖 ID 会被忽略。

要让内置提供商走代理,只设置它的 `baseUrl`。它的模型和认证保持不变:

```json
{
  "providers": {
    "anthropic": { "baseUrl": "https://proxy.example.com/v1" }
  }
}
```

[模型配置参考](models-configuration.md)列出所有字段。

### 描述模型输入与缓存

用 `inputLimits.images.resize` 控制 Pi 在把新的图片附件、`read` 结果和工具结果中的图片存入对话历史之前如何编码它们:

```json
{
  "id": "vision-model",
  "input": ["text", "image"],
  "inputLimits": {
    "images": {
      "resize": {
        "maxWidth": 1568,
        "maxHeight": 1568,
        "maxBytes": 524288,
        "jpegQuality": 75
      }
    }
  }
}
```

`maxBytes` 限制 base64 编码后的大小。省略的 resize 字段使用保守默认值:2000×2000 像素、编码后 4.5 MiB、JPEG 质量 80。图片只编码一次;更换模型不会重写历史图片。目录也可以用 `inputLimits.maxRequestBytes`、`images.maxPerMessage` 和 `images.maxPerRequest` 描述硬性请求限制,但 Pi 尚未据此重写或拒绝历史。

<a id="prompt-cache-lifetimes"></a>

用 `promptCache` 声明提供商在 `short` 或 `long` 保留层级上的尽力缓存生命周期(单位秒):

```json
{ "id": "claude-sonnet-5", "promptCache": { "short": 300, "long": 3600 } }
```

取公布范围内的保守值。没有当前生效层级的生命周期的模型不参与缓存预热。`modelOverrides` 条目可以为内置或扩展模型设置 `inputLimits` 或 `promptCache`,包括通过已验证代理访问的模型。见 [`cacheWarming`](settings.md)。

### 映射思考等级

用 `thinkingLevelMap` 选择 `/thinking` 提供哪些思考等级,以及 Pi 为每个等级向提供商发送什么值:

```json
{
  "id": "reasoning-model",
  "reasoning": true,
  "thinkingLevelMap": { "minimal": null, "xhigh": "xhigh", "max": "max" }
}
```

字符串会作为 effort 值发送给提供商,`null` 隐藏该等级。未列出的等级对 `off` 到 `high` 使用提供商的默认值。`xhigh` 和 `max` 需要显式启用:只有映射给它们指定了字符串时 Pi 才提供,且该字符串必须是提供商接受的值。在 `models.json` 中设置这个映射——自定义模型上或内置模型的 `modelOverrides` 条目里——而不是在 `settings.json` 中。

### 按思考等级配置采样参数

OpenAI 兼容 API 支持自由形式的 `samplingParams` 模型默认值和 `samplingParamsByThinkingLevel` 覆盖。后者使用 Pi 的思考等级键(`off`、`minimal`、`low`、`medium`、`high`、`xhigh` 和 `max`),而不是来自 `thinkingLevelMap` 的提供商值:

```json
{
  "id": "qwen-thinking-model",
  "reasoning": true,
  "samplingParams": {
    "temperature": 1.0,
    "top_p": 0.95
  },
  "samplingParamsByThinkingLevel": {
    "off": {
      "temperature": 0.7,
      "top_p": 0.8
    },
    "high": {
      "top_k": 20
    }
  }
}
```

Pi 先钳制不支持的思考等级,然后按顺序合并模型的 `samplingParams`、生效等级的覆盖和请求级的 `samplingParams`。同一键上后面的值优先。缺失的等级继承模型默认值。`modelOverrides` 的每层级条目与基础模型按键合并。这些字段只适用于 `openai-completions`、`openai-responses` 和 `azure-openai-responses`;其他 API 会忽略它们。

兼容性设置应描述端点请求或响应行为中已验证的差异。不要仅凭端点自称兼容 OpenAI 或 Anthropic 就启用它们。

<a id="use-classifier-models"></a>

## 使用决策模型

决策模型(Pi API 中列为 `classifier` 模型类型)不聊天。它们回答关于 JSON 状态的类型化问题:从若干选项中选择一个、回答是或否,或给出分数,每项都带概率。Pi 包含以下来源的模型:TypeSafe 的 Jev;Cloudflare 在 Workers AI 和 OpenRouter 上的 Clef、Clef Flash 与 Clef Omni,以及 Workers AI 上的 Clef 2;OpenAI 通过 [Decisions API](https://developers.openai.com/api/docs/guides/decisions)的 GPT-6 Luna;GitHub Copilot 上的 GPT-6 Luna Decisions 和 Microsoft-Decision-1;OpenCode Zen 与 Go 上的 Gemini Decision 1 和 GPT-6 Luna Decision;以及 Baseten 的 bison-1、groundhog-1、elephant-1、mammoth-1 和 joey-1:

| 提供商 | 模型 ID | 认证 |
|---|---|---|
| `typesafe` | `jev-latest` | `TYPESAFE_API_KEY` |
| `openrouter` | `typesafe/jev-1.13`, `typesafe/jev-1.14`, `~typesafe/jev-latest`, `cloudflare/clef`, `cloudflare/clef-flash`, `cloudflare/clef-omni` | `OPENROUTER_API_KEY` 或 `/login` |
| `cloudflare-workers-ai` | `typesafe/jev`, `typesafe/jev-1.14.0`, `@cf/cloudflare/clef-2`, `@cf/cloudflare/clef`, `@cf/cloudflare/clef-flash`, `@cf/cloudflare/clef-omni` | `CLOUDFLARE_API_KEY` 和 `CLOUDFLARE_ACCOUNT_ID` |
| `vercel-ai-gateway` | `typesafe-ai/jev` | `AI_GATEWAY_API_KEY` |
| `opencode` | `jev-1.13`, `jev-1.13-free`, `jev-1.14`, `gemini-decision-1`, `gpt-6-luna-decision` | `OPENCODE_API_KEY` |
| `opencode-go` | `jev-1.14`, `gemini-decision-1`, `gpt-6-luna-decision` | `OPENCODE_API_KEY` |
| `openai` | `gpt-6-luna` | `OPENAI_API_KEY` |
| `baseten` | `decision-models/baseten-bison-latest`, `decision-models/baseten-groundhog-latest`, `decision-models/baseten-elephant-9b-latest`, `decision-models/baseten-mammoth-27b-latest`, `decision-models/baseten-joey-2b-latest` | `BASETEN_API_KEY` |
| `github-copilot` | `gpt-6-luna-decisions`, `microsoft-decision-1` | `COPILOT_GITHUB_TOKEN` 或 `/login` |

[llama.cpp 路由器](llama-cpp.md)上的聊天模型也列在 `classifier` 模型类型下。

OpenAI 的 Decisions API 需要 API key。ChatGPT 登录凭据对它无效:即使设置了 `OPENAI_API_KEY`,只要 `openai` 通过 `/login` 处于登录状态,`gpt-6-luna` 就不列为可用;要使用这个 key,先登出 `openai`。该 API 拒绝超过 922K token 的输入,但运行超过约五秒的请求——目前约为输入超过 600K token——会以网关超时失败。

账户能用哪些 GitHub Copilot 决策模型取决于其套餐:Microsoft-Decision-1 仅限 Business 和 Enterprise,组织也可以关闭模型。通过 `/login`,pi 只列出该账户 Copilot 模型目录中的决策模型;用 `COPILOT_GITHUB_TOKEN` 则两者都列出。

决策模型不出现在 `/model` 中。模型通过 [`codemode`](cli.md)工具使用它们;除非某个 MCP 服务器打开了它,该工具默认关闭。在[设置](settings.md)中用 `"defaultTools": ["+codemode"]` 启用。脚本然后用 `models.getAvailableOfType("classifier")` 列出决策模型,并调用 `models.classify(model, { state, questions })`:

```js
const jev = await models.getModelOfType("classifier", "typesafe", "jev-latest");
const result = await models.classify(jev, {
  state: { message: "The change works, thanks." },
  questions: {
    approved: {
      type: "bool",
      instructions: "Does the user approve of the result?",
      criteria: { true: "Approval", false: "No approval" },
    },
  },
});
return result.answers;
```

[Codemode](codemode.md)描述了问题与答案类型。

`input` 包含 `"image"` 的决策模型也能判断通过 `images` 传入的图片;其他决策模型对图片返回错误。图像输入适用于 GPT-6 Luna、来自 `typesafe` 和 `cloudflare-workers-ai` 的 Jev、来自 `cloudflare-workers-ai` 的 Clef、Baseten 各模型,以及目录中列出图像输入的 OpenRouter 模型。Jev 接受 PNG 和 JPEG 图片;在 TypeSafe 自己的 API 上图像输入仍是实验性的。Clef 接受 PNG、JPEG 和 WebP 图片:每个请求最多 32 张(Clef 2),其他 Clef 模型为四张。来自 `vercel-ai-gateway` 和 `opencode` 的 Jev 只接受文本。

每个 System One 服务以自己的请求格式接收图片,由模型的 `compat.imageInput` 决定。内置模型已设置它,所以覆盖提供商的 `baseUrl` 不会丢失。代理其他服务的决策模型的自定义提供商,要在 `models.json` 的提供商级 `compat` 中设置它(见 [System One 兼容性](models-configuration.md))。特别是 OpenRouter:它会以 TypeSafe 格式应答请求而不报错,但会丢弃图片。

服务报告 token 计数时(所有 System One 服务都会),`result.usage` 连同其成本一并携带。Pi 把脚本中 `classify()` 调用的用量加进 `codemode` 工具结果,因此计入底栏和 `/session` 的会话成本。成本使用模型在目录中的价格;没有价格的模型(如 TypeSafe 直连的 `jev-latest`)报告 token 但不计成本。

扩展通过 `ctx.modelRegistry.classify()` 调用决策模型,无需 codemode。[虚拟模型](virtual-models.md)可以用它们路由请求;见 `jev-router.ts` 示例。

<a id="declare-decision-and-image-models"></a>

### 声明决策与图像模型

带 `"type": "classifier"` 的 `models.json` 条目声明决策模型,带 `"type": "image"` 的声明图像模型。它们需要自己的 `api`(提供商级 `api` 只适用于聊天模型)和来自条目或提供商的 base URL,除非它们替换的是提供商上同类型、同 ID 的模型——那时沿用其 `api` 和 base URL。聊天模型和决策模型可以共用一个 ID,比如同一服务器为两者提供相同权重时:

```json
{
  "providers": {
    "home": {
      "baseUrl": "http://localhost:4000/v1",
      "api": "openai-completions",
      "apiKey": "home",
      "models": [
        { "id": "gemma4" },
        { "type": "classifier", "id": "gemma4", "api": "typesafe-system-one", "contextWindow": 32768 }
      ]
    }
  }
}
```

早于决策与图像条目的 Pi 版本会忽略 `type`:它们把第二个条目读作聊天模型,从而替换掉第一个。

每个内置的决策与图像 API 都能用在任何提供商上:决策模型用 `typesafe-system-one`、`cloudflare-workers-ai-system-one`、`openai-decisions`、`llama-cpp-classify` 和 `pi-decision`,图像模型用 `openrouter-images`、`openrouter-chat-images` 和 `pi-image`。提供商对某个 API 的自有实现优先,例如 Cloudflare 的实现会填入账户 ID。在另一种模型类型的内置 API 上的条目会被拒绝,例如 `typesafe-system-one` 上不带 `type` 的条目。

`modelOverrides` 修改聊天模型。`imageModelOverrides` 和 `classifierModelOverrides` 修改图像与决策模型,所以同 ID 的聊天模型和图像模型(如 OpenRouter 的 `google/gemini-3-pro-image`)可以分别被修改:

```json
{
  "providers": {
    "typesafe": {
      "classifierModelOverrides": { "jev-latest": { "name": "Jev", "inputLimits": { "images": { "maxPerRequest": 2 } } } }
    }
  }
}
```

## 使用图像模型

图像模型根据提示词和可选的输入图片生成图片。Pi 列出来自 OpenRouter(如 `google/gemini-2.5-flash-image` 和 `black-forest-labs/flux.2-pro`)以及 Radius(为组织启用时)的图像模型;它们与各自的聊天模型使用相同的 API key 或 `/login` 凭据。

和决策模型一样,图像模型不出现在 `/model` 中;模型通过 [`codemode`](cli.md)工具使用它们。脚本用 `models.getAvailableOfType("image")` 列出它们,并调用 `models.generateImages(model, { input }, options?)`。结果的 `output` 保存 base64 图片块,`image()` 把它们附到 `codemode` 结果上让模型看到:

```js
const painter = await models.getModelOfType("image", "openrouter", "google/gemini-2.5-flash-image");
const result = await models.generateImages(
  painter,
  { input: [{ type: "text", text: "A red fox in the snow, watercolor" }] },
  { aspectRatio: "16:9", size: "2K" },
);
if (result.stopReason !== "stop") return result.errorMessage;
for (const block of result.output) if (block.type === "image") image(block);
```

`input` 也可以包含 `{ type: "image", data, mimeType }` 块用于编辑或作为参考。Pi 把脚本中图像调用的用量加进 `codemode` 工具结果,和分类器调用一样。生成的图片不保存到磁盘。[Codemode](codemode.md)描述完整 API。

扩展通过 `ctx.modelRegistry.generateImages()` 生成图片,无需 codemode。

## 添加自定义提供商

提供商需要自定义流式传输、模型发现或认证行为时使用扩展。扩展工作流见[自定义提供商](custom-provider.md)。

## 排查问题

### 模型不出现

确认其提供商有可用的认证。自定义模型可以从 `models.json` 加载,但在 Pi 能解析出凭据之前,它们不会出现在 `/model` 中。llama.cpp 只显示路由器当前已加载的模型。

### 认证只在某个 shell 里生效

检查这个 key 是来自环境变量还是 `auth.json`。环境变量必须存在于启动 Pi 的进程中。

### 登录在远程机器上打开了浏览器

提供商支持无头认证流程时,用它完成登录。有些提供商允许把最终的跳转 URL 或授权码粘贴回 Pi。见[交互式认证](providers.md)。

### 兼容端点拒绝请求

检查它在 `models.json` 中的 API 类型和兼容性设置。上游服务器必须支持相应的请求字段和行为。