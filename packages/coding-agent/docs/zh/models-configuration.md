# 模型配置参考

<!-- 本文件由 TypeScript 源码生成。不要手动编辑;运行 npm run generate:references。 -->

本参考列出 `models.json` 的字段。示例见[配置兼容端点](models.md),文件位置见[配置](configuration.md)。

在 `models.json` 中加入 `"$schema": "https://pi.dev/schemas/models.schema.json"` 以获得编辑器校验和补全。

<a id="providers"></a>

## 提供商

`providers` 下的每个 key 都是一个提供商 ID。内置的提供商 ID 更改该提供商;其他任何 ID 添加一个提供商,它需要在提供商级或模型级给出 `baseUrl` 和 `api`。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `name` | string |  | 显示名。 |
| `baseUrl` | string |  | API base URL。也适用于该提供商的内置模型。 |
| `apiKey` | string |  | 字面量 key、"$NAME" 环境插值,或 "!command" 输出。 |
| `api` | string |  | 该提供商聊天模型的 API,如 "openai-completions"、"openai-responses"、"anthropic-messages" 或 "google-generative-ai"。 |
| `oauth` | `"radius"` |  | OAuth 登录流程。需要 baseUrl。 |
| `headers` | object |  | 请求头。值的解析方式与 apiKey 相同。 |
| `compat` | [object](#compatibility) |  | 提供商和模型的兼容性覆盖项。 |
| `authHeader` | boolean | `false` | 是否把解析出的 API key 作为 Authorization: Bearer 发送。 |
| `models` | [`object[]`](#models) |  |  |
| `modelOverrides` | [object](#model-overrides) |  |  |
| `imageModelOverrides` | [object](#image-model-overrides) |  |  |
| `classifierModelOverrides` | [object](#classifier-model-overrides) |  |  |

<a id="models"></a>

## 模型

每个 `models` 条目为该提供商添加一个模型。`type` 说明模型的用途:`"chat"`(默认)用于对话,`"image"` 用于图像生成,`"classifier"` 用于决策模型。`type` 和 `id` 与已有模型匹配的条目替换它;聊天模型和决策模型可以共用一个 `id`。

提供商的 `api` 适用于聊天模型。图像模型和决策模型自己设置 `api`,除非它们替换的是该提供商中同类型、同 ID 的模型(此时沿用它的 `api`)。其他模型类型的内置 API 会被拒绝。

<a id="chat-models"></a>

### 聊天模型

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `type` | `"chat"` | `"chat"` | 一个聊天模型。 |
| `id` | string |  | 必需。发给 API 的模型 ID。 |
| `name` | string |  | 显示名,--model 模式也会匹配它。 |
| `api` | string |  | 覆盖提供商的 api。 |
| `baseUrl` | string |  | 覆盖提供商的 baseUrl。 |
| `input` | `("text" \| "image")[]` | `["text"]` |  |
| `inputLimits` | [object](#input-limits) |  |  |
| `cost` | object |  |  |
| `cost.input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `cost.imageOutput` | number |  | 生成图像的模型的图像输出成本,单位 USD/百万 token。图像输出 token 用这个费率,输出的其余部分(文本和推理)用 `output`。未设置表示图像 token 按 `output` 计费。 |
| `cost.tiers` | `object[]` |  | 整个请求的计价档位。匹配到的最高输入阈值适用于整个请求。 |
| `cost.tiers[].inputTokensAbove` | number |  | 必需。请求总输入超过该 token 数时使用这一档。 |
| `cost.tiers[].input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.tiers[].output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.tiers[].cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.tiers[].cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `headers` | object |  | 请求头。值的解析方式与 apiKey 相同。 |
| `reasoning` | boolean | `false` | 模型是否支持思考。 |
| `thinkingLevelMap` | object |  | 每个思考等级发给提供商的值。字符串会发给提供商;null 隐藏该等级。未列出的等级使用提供商对 off 到 high 的默认值;xhigh 和 max 需显式选择,只在映射为字符串时提供。 |
| `promptCache` | object |  | 短、长两个保留档位的尽力而为提示词缓存存活秒数。Pi 只预热存活时间已知的档位。 |
| `contextWindow` | number | `128000` | 上下文窗口,单位 token。 |
| `maxTokens` | number | `16384` | 最大输出 token 数。 |
| `samplingParams` | object |  | 合并进每个请求体的字段。只适用于 OpenAI 兼容 API。 |
| `samplingParamsByThinkingLevel` | object |  | 按思考等级的 samplingParams,合并在 samplingParams 之上。 |
| `compat` | [object](#compatibility) |  | 提供商和模型的兼容性覆盖项。 |

<a id="image-models"></a>

### 图像模型

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `type` | `"image"` |  | 必需。一个图像生成模型。 |
| `id` | string |  | 必需。发给 API 的模型 ID。 |
| `name` | string |  | 显示名,--model 模式也会匹配它。 |
| `api` | string |  | 该模型的 API。必需,除非条目替换的是提供商中同类型、同 ID 的模型(此时沿用它的 api);提供商的 api 只适用于聊天模型。 |
| `baseUrl` | string |  | 覆盖提供商的 baseUrl。 |
| `input` | `("text" \| "image")[]` | `["text"]` |  |
| `inputLimits` | [object](#input-limits) |  |  |
| `cost` | object |  |  |
| `cost.input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `cost.imageOutput` | number |  | 生成图像的模型的图像输出成本,单位 USD/百万 token。图像输出 token 用这个费率,输出的其余部分(文本和推理)用 `output`。未设置表示图像 token 按 `output` 计费。 |
| `cost.tiers` | `object[]` |  | 整个请求的计价档位。匹配到的最高输入阈值适用于整个请求。 |
| `cost.tiers[].inputTokensAbove` | number |  | 必需。请求总输入超过该 token 数时使用这一档。 |
| `cost.tiers[].input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.tiers[].output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.tiers[].cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.tiers[].cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `headers` | object |  | 请求头。值的解析方式与 apiKey 相同。 |
| `output` | `("text" \| "image")[]` | `["image"]` | 输出模态。必须包含 "image";含 "text" 表示模型也能返回文本。 |

<a id="classifier-models"></a>

### 决策模型

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `type` | `"classifier"` |  | 必需。一个决策模型。 |
| `id` | string |  | 必需。发给 API 的模型 ID。 |
| `name` | string |  | 显示名,--model 模式也会匹配它。 |
| `api` | string |  | 该模型的 API。必需,除非条目替换的是提供商中同类型、同 ID 的模型(此时沿用它的 api);提供商的 api 只适用于聊天模型。 |
| `baseUrl` | string |  | 覆盖提供商的 baseUrl。 |
| `input` | `("text" \| "image")[]` | `["text"]` |  |
| `inputLimits` | [object](#input-limits) |  |  |
| `cost` | object |  |  |
| `cost.input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `cost.imageOutput` | number |  | 生成图像的模型的图像输出成本,单位 USD/百万 token。图像输出 token 用这个费率,输出的其余部分(文本和推理)用 `output`。未设置表示图像 token 按 `output` 计费。 |
| `cost.tiers` | `object[]` |  | 整个请求的计价档位。匹配到的最高输入阈值适用于整个请求。 |
| `cost.tiers[].inputTokensAbove` | number |  | 必需。请求总输入超过该 token 数时使用这一档。 |
| `cost.tiers[].input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.tiers[].output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.tiers[].cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.tiers[].cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `headers` | object |  | 请求头。值的解析方式与 apiKey 相同。 |
| `contextWindow` | number |  | 必需。上下文窗口,单位 token。 |
| `compat` | [object](#typesafe-system-one) |  | System One 分类器 API 的兼容性设置。 |

<a id="model-overrides"></a>

## 模型覆盖

每个 `modelOverrides` key 是一个内置或扩展聊天模型的 ID。未知的 ID 被忽略。对象字段(如 `cost`)与模型的值逐字段合并;其他字段替换它。`imageModelOverrides` 和 `classifierModelOverrides` 对图像模型和决策模型做同样的事,因此同 ID 的聊天模型和图像模型可以分别修改。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `name` | string |  | 显示名,--model 模式也会匹配它。 |
| `reasoning` | boolean |  | 模型是否支持思考。 |
| `thinkingLevelMap` | object |  | 每个思考等级发给提供商的值。字符串会发给提供商;null 隐藏该等级。未列出的等级使用提供商对 off 到 high 的默认值;xhigh 和 max 需显式选择,只在映射为字符串时提供。 |
| `input` | `("text" \| "image")[]` |  |  |
| `inputLimits` | [object](#input-limits) |  |  |
| `cost` | object |  |  |
| `cost.input` | number |  | 每百万 token 的输入成本,单位 USD。 |
| `cost.output` | number |  | 每百万 token 的输出成本,单位 USD。 |
| `cost.cacheRead` | number |  | 每百万 token 的缓存读取成本,单位 USD。 |
| `cost.cacheWrite` | number |  | 每百万 token 的缓存写入成本,单位 USD。 |
| `cost.imageOutput` | number |  | 生成图像的模型的图像输出成本,单位 USD/百万 token。图像输出 token 用这个费率,输出的其余部分(文本和推理)用 `output`。未设置表示图像 token 按 `output` 计费。 |
| `cost.tiers` | `object[]` |  | 整个请求的计价档位。匹配到的最高输入阈值适用于整个请求。 |
| `cost.tiers[].inputTokensAbove` | number |  | 必需。请求总输入超过该 token 数时使用这一档。 |
| `cost.tiers[].input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.tiers[].output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.tiers[].cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.tiers[].cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `promptCache` | object |  | 短、长两个保留档位的尽力而为提示词缓存存活秒数。Pi 只预热存活时间已知的档位。 |
| `contextWindow` | number |  | 上下文窗口,单位 token。 |
| `maxTokens` | number |  | 最大输出 token 数。 |
| `samplingParams` | object |  | 合并进每个请求体的字段。只适用于 OpenAI 兼容 API。 |
| `samplingParamsByThinkingLevel` | object |  | 按思考等级的 samplingParams,合并在 samplingParams 之上。 |
| `headers` | object |  | 请求头。值的解析方式与 apiKey 相同。 |
| `compat` | [object](#compatibility) |  | 提供商和模型的兼容性覆盖项。 |

<a id="image-model-overrides"></a>

### 图像模型覆盖

每个 `imageModelOverrides` key 是一个图像模型的 ID。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `name` | string |  | 显示名,--model 模式也会匹配它。 |
| `input` | `("text" \| "image")[]` |  |  |
| `inputLimits` | [object](#input-limits) |  |  |
| `cost` | object |  |  |
| `cost.input` | number |  | 每百万 token 的输入成本,单位 USD。 |
| `cost.output` | number |  | 每百万 token 的输出成本,单位 USD。 |
| `cost.cacheRead` | number |  | 每百万 token 的缓存读取成本,单位 USD。 |
| `cost.cacheWrite` | number |  | 每百万 token 的缓存写入成本,单位 USD。 |
| `cost.imageOutput` | number |  | 生成图像的模型的图像输出成本,单位 USD/百万 token。图像输出 token 用这个费率,输出的其余部分(文本和推理)用 `output`。未设置表示图像 token 按 `output` 计费。 |
| `cost.tiers` | `object[]` |  | 整个请求的计价档位。匹配到的最高输入阈值适用于整个请求。 |
| `cost.tiers[].inputTokensAbove` | number |  | 必需。请求总输入超过该 token 数时使用这一档。 |
| `cost.tiers[].input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.tiers[].output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.tiers[].cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.tiers[].cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `headers` | object |  | 请求头。值的解析方式与 apiKey 相同。 |
| `output` | `("text" \| "image")[]` |  | 输出模态。必须包含 "image";含 "text" 表示模型也能返回文本。 |

<a id="classifier-model-overrides"></a>

### 决策模型覆盖

每个 `classifierModelOverrides` key 是一个决策模型的 ID。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `name` | string |  | 显示名,--model 模式也会匹配它。 |
| `input` | `("text" \| "image")[]` |  |  |
| `inputLimits` | [object](#input-limits) |  |  |
| `cost` | object |  |  |
| `cost.input` | number |  | 每百万 token 的输入成本,单位 USD。 |
| `cost.output` | number |  | 每百万 token 的输出成本,单位 USD。 |
| `cost.cacheRead` | number |  | 每百万 token 的缓存读取成本,单位 USD。 |
| `cost.cacheWrite` | number |  | 每百万 token 的缓存写入成本,单位 USD。 |
| `cost.imageOutput` | number |  | 生成图像的模型的图像输出成本,单位 USD/百万 token。图像输出 token 用这个费率,输出的其余部分(文本和推理)用 `output`。未设置表示图像 token 按 `output` 计费。 |
| `cost.tiers` | `object[]` |  | 整个请求的计价档位。匹配到的最高输入阈值适用于整个请求。 |
| `cost.tiers[].inputTokensAbove` | number |  | 必需。请求总输入超过该 token 数时使用这一档。 |
| `cost.tiers[].input` | number |  | 必需。每百万 token 的输入成本,单位 USD。 |
| `cost.tiers[].output` | number |  | 必需。每百万 token 的输出成本,单位 USD。 |
| `cost.tiers[].cacheRead` | number |  | 必需。每百万 token 的缓存读取成本,单位 USD。 |
| `cost.tiers[].cacheWrite` | number |  | 必需。每百万 token 的缓存写入成本,单位 USD。 |
| `headers` | object |  | 请求头。值的解析方式与 apiKey 相同。 |
| `contextWindow` | number |  | 上下文窗口,单位 token。 |
| `compat` | [object](#typesafe-system-one) |  | System One 分类器 API 的兼容性设置。 |

<a id="input-limits"></a>

## 输入限制

见[描述模型输入与缓存](models.md)。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxRequestBytes` | integer |  | 序列化后的提供商请求最大字节数。 |
| `images` | object |  |  |
| `images.resize` | object |  | 一张新图像进入对话历史之前应用的、不破坏缓存的缩放设置。 |
| `images.resize.maxWidth` | integer |  |  |
| `images.resize.maxHeight` | integer |  |  |
| `images.resize.maxBytes` | integer |  | base64 编码载荷的最大字节数。 |
| `images.resize.jpegQuality` | integer |  |  |
| `images.maxPerMessage` | integer |  | 一条提供商消息接受的最大图像数。 |
| `images.maxPerRequest` | integer |  | 一次提供商请求接受的最大图像数。 |

<a id="compatibility"></a>

## 兼容性

`compat` 描述某个 API 的标准请求和响应行为之间已验证的差异。模型值逐字段覆盖提供商值。适用的字段取决于模型的 `api`。

### `openai-completions`

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `supportsStore` | boolean |  | 提供商是否支持 store 字段。默认:从 URL 自动检测。 |
| `supportsDeveloperRole` | boolean |  | 推理模型的系统消息(系统提示词和对话中途的系统消息)是否用 developer 角色而不是 system 发送。默认:仅 api.openai.com 为 true。 |
| `supportsReasoningEffort` | boolean |  | 提供商是否支持 reasoning_effort。默认:从 URL 自动检测。 |
| `supportsUsageInStreaming` | boolean | `true` | 提供商是否支持 stream_options.include_usage,用于流式响应中的 token 用量。 |
| `supportsFinishReason` | boolean | `true` | 流式响应是否包含 finish_reason。为 false 时,pi 在流结束时推断 stop 或 toolUse。 |
| `maxTokensField` | `"max_completion_tokens" \| "max_tokens"` |  | 用哪个字段表示最大 token 数。默认:从 URL 自动检测。 |
| `requiresToolResultName` | boolean |  | 工具结果是否需要 name 字段。默认:从 URL 自动检测。 |
| `requiresAssistantAfterToolResult` | boolean |  | 工具结果之后的 user 消息是否要求中间有一条助手消息。默认:从 URL 自动检测。 |
| `requiresNonNullAssistantContent` | boolean |  | 重放的、没有文本的助手消息(例如只有工具调用的消息)是否必须发送 "" 而不是 null 内容。默认:false。 |
| `requiresToolsWithToolHistory` | boolean |  | 对话中含有工具调用或工具结果时,不带工具的请求是否必须发送 "tools": []。某些位于 Anthropic 之前的代理需要它,如较旧的 LiteLLM 版本。默认:false,省略该字段。 |
| `requiresThinkingAsText` | boolean |  | 思考块是否必须转换为带 &lt;thinking> 分隔符的文本块。默认:从 URL 自动检测。 |
| `requiresReasoningContentOnAssistantMessages` | boolean |  | 启用推理时,所有重放的助手消息是否必须包含空的 reasoning_content 字段。默认:从 URL 自动检测。 |
| `thinkingFormat` | `"openai" \| "openrouter" \| "deepseek" \| "ant-ling" \| "together" \| "baseten" \| "zai" \| "qwen" \| "chat-template" \| "qwen-chat-template" \| "string-thinking"` |  | 推理或思考参数的格式。省略时,Pi 从提供商 URL 自动检测格式。"openai" 使用 reasoning_effort,"openrouter" 使用 reasoning.effort,"deepseek"(弃用别名 "ant-ling")在支持时使用 thinking.type 加 reasoning_effort,"together" 在支持时使用 reasoning.enabled 加 reasoning_effort,"baseten" 使用可配置的 chat_template_args 并在支持时加 reasoning_effort,"zai" 使用 thinking.type,"qwen" 使用顶层 enable_thinking,"qwen-chat-template" 使用 chat_template_kwargs.enable_thinking 和 preserve_thinking,"chat-template" 使用可配置的 chat_template_kwargs,"string-thinking" 使用顶层 thinking。 |
| `chatTemplateKwargs` | object |  | thinkingFormat 为 "chat-template" 时作为 chat_template_kwargs 发送的 kwargs。pi 控制的值用 $var 配 "thinking.enabled"、"thinking.effort" 或 "thinking.budget"。 |
| `chatTemplateArgs` | object |  | thinkingFormat 为 "baseten" 时作为 chat_template_args 发送的参数。pi 控制的值用 $var 配 "thinking.enabled"、"thinking.effort" 或 "thinking.budget"。 |
| `openRouterRouting` | object |  | OpenRouter 的提供商路由偏好。控制 OpenRouter 把请求路由到哪些上游提供商。作为 OpenRouter API 请求体中的 provider 字段发送。见 https://openrouter.ai/docs/guides/routing/provider-selection。 |
| `vercelGatewayRouting` | object |  | Vercel AI Gateway 的路由偏好。控制网关把请求路由到哪些上游提供商。见 https://vercel.com/docs/ai-gateway/models-and-providers/provider-options。 |
| `zaiToolStream` | boolean | `false` | z.ai 是否支持顶层 tool_stream,用于流式工具调用增量。 |
| `thinkingTokenBudgetField` | `"thinking_token_budget" \| "thinking_budget" \| "thinking_budget_tokens"` |  | 用 thinkingBudgets 限制推理 token 的顶层请求字段。这些端点上推理和答案共享 max_tokens。"thinking_token_budget" 是 vLLM,"thinking_budget" 是 Qwen、DashScope 或 SGLang,"thinking_budget_tokens" 是 llama.cpp。默认关闭,生成的目录中不设置。 |
| `supportsThinkingTokenBudget` | boolean | `false` | thinkingTokenBudgetField 的别名:"thinking_token_budget"(vLLM)。优先用 thinkingTokenBudgetField。 |
| `supportsOpenAIGrammarTools` | boolean | `false` | 提供商是否支持带 Lark 或 regex 语法格式的 OpenAI custom tools。为 false 时,语法约束的工具回退到普通 function tools。生成的目录为有能力模型启用它。 |
| `supportsMidConvoSystemMessages` | boolean | `false` | 该确切模型是否在对话开始后接受 system 或 developer 消息。为 false 时,后面的系统消息被折叠进开头的系统消息。生成的目录为已验证的模型启用它。 |
| `supportsMidConvoToolAdditions` | boolean | `false` | 系统消息能否在对话中途引入额外的工具。需要 supportsMidConvoSystemMessages。生成的目录为有能力模型启用它。 |
| `supportsStrictMode` | boolean | `false` | 提供商是否支持工具定义中的 strict 字段。生成的有能力模型显式启用它。 |
| `cacheControlFormat` | `"anthropic"` |  | 提示词缓存的缓存控制约定。Anthropic 在系统提示词、最后一个工具定义,以及最后的 user、assistant 或 tool-result 文本内容上应用 cache_control 标记。 |
| `sendSessionAffinityHeaders` | boolean |  | 是否从 options.sessionId 发送会话亲和数据。默认:OpenRouter 端点为 true,其他为 false。 |
| `sessionAffinityFormat` | `"openai" \| "openai-nosession" \| "openrouter"` |  | 会话亲和请求头格式。openai 发送 session_id、x-client-request-id 和 x-session-affinity;openai-nosession 发送 x-client-request-id 和 x-session-affinity;openrouter 发送 x-session-id。不影响 prompt_cache_key。默认:自动检测。 |
| `promptCacheKeyMode` | `"auto" \| "enabled" \| "disabled"` |  | 控制 prompt_cache_key 请求字段。auto 发给 api.openai.com,或在 supportsLongCacheRetention 为 true 且使用长缓存保留时发送;enabled 在缓存活动时总是发送,用于兼容的代理;disabled 从不发送。默认:auto。 |
| `supportsLongCacheRetention` | boolean |  | 提供商是否支持长的提示词缓存保留(按格式为 prompt_cache_retention: "24h" 或 Anthropic 风格的 cache_control.ttl: "1h")。默认:从提供商和 URL 自动检测。 |
| `vllmPriority` | number |  | 作为顶层 priority 请求字段发送的 vLLM 调度器优先级。值越低越先被处理,服务器默认为 0。只在配合 --scheduling-policy priority 时有意义。默认关闭,生成的目录中不设置。 |

### `openai-responses`

也适用于 `azure-openai-responses` 和 `openai-codex-responses`。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `supportsDeveloperRole` | boolean | `true` | 提供商是否支持 developer 角色而不是 system。 |
| `supportsMidConvoSystemMessages` | boolean | `false` | 该确切模型是否在对话开始后接受 developer 或 system 消息。为 false 时,后面的系统消息被折叠进开头的系统消息。生成的目录为已验证的模型启用它。 |
| `sessionAffinityFormat` | `"openai" \| "openai-nosession" \| "openrouter"` |  | 会话亲和请求头格式。openai 发送 session-id 和 x-client-request-id;openai-nosession 发送 x-client-request-id;openrouter 发送 x-session-id。不影响 prompt_cache_key。默认:自动检测。 |
| `promptCacheKeyMode` | `"auto" \| "enabled" \| "disabled"` |  | 控制 prompt_cache_key 请求字段。auto 和 enabled 在缓存活动时总是发送;disabled 从不发送,用于会拒绝它的兼容代理。默认:auto。 |
| `supportsLongCacheRetention` | boolean | `true` | 提供商是否支持长的提示词缓存保留。GPT-5.6+ 上用 prompt_cache_options.ttl: "30m",更早的模型用 prompt_cache_retention: "24h"。 |
| `supportsStrictMode` | boolean |  | 提供商是否支持 strict JSON-schema function tools。默认值随 API 而异;生成的 OpenAI 模型显式启用它。 |
| `supportsOpenAIGrammarTools` | boolean | `false` | 是否输出带 Lark 或 regex 语法格式的 OpenAI custom tools。为 false 时,语法约束的工具回退到普通 function tools。生成的目录为有能力模型启用它。 |
| `supportsAdditionalTools` | boolean | `false` | 模型是否支持以消息锚定的 additional_tools 输入项。 |
| `supportsToolSearch` | boolean | `false` | 模型是否支持由客户端执行的工具搜索,用于对话记录锚定的追加。 |
| `supportsExplicitPromptCacheMode` | boolean | `false` | 模型是否接受 prompt_cache_options。较旧的 OpenAI 模型会拒绝该参数。 |
| `supportsMidConvoEffort` | boolean | `false` | 思考等级变化是否作为 configuration_update 输入项发送,而不是改 reasoning.effort,从而让这次变化保留提示词缓存。由 openai-responses 和 openai-codex-responses API 使用;openai 提供商上用 Sign in with ChatGPT 登录时忽略。 |
| `supportsMaxOutputTokens` | boolean | `true` | 提供商是否接受 max_output_tokens。某些 Codex 协议网关会拒绝它。 |

### `anthropic-messages`

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `supportsEagerToolInputStreaming` | boolean | `true` | 提供商是否接受按工具的 eager_input_streaming。为 false 时,Anthropic 提供商省略 tools[].eager_input_streaming,并为启用工具的请求发送旧的 fine-grained-tool-streaming-2025-05-14 beta 头。 |
| `supportsLongCacheRetention` | boolean | `true` | 提供商是否通过 cache_control.ttl 支持 Anthropic 的长缓存保留。 |
| `sendSessionAffinityHeaders` | boolean |  | 缓存启用时是否从 options.sessionId 发送 x-session-affinity。像 Fireworks 这样用会话亲和做提示词缓存路由的提供商需要它;发往同一副本的请求最大化缓存命中。默认:OpenRouter 端点为 true,其他为 false。 |
| `sessionAffinityFormat` | `"openrouter"` |  | 会话亲和格式。openrouter 发送 x-session-id;未设置时发送 x-session-affinity。 |
| `supportsCacheControlOnTools` | boolean | `true` | 提供商是否支持工具定义上的 Anthropic 风格 cache_control 标记。为 false 时,cache_control 从工具参数中省略。某些 Anthropic 兼容提供商(如 Fireworks)不支持工具上的该字段,可能拒绝或忽略它。 |
| `supportsTemperature` | boolean | `true` | 模型是否接受 Anthropic 的 temperature 请求字段。Claude Opus 4.7+ 拒绝非默认值。 |
| `forceAdaptiveThinking` | boolean | `false` | 是否无论模型 ID 都强制自适应思考(thinking.type: adaptive 加 output_config.effort)。需要自适应思考的内置模型在生成的元数据中设置它。自定义的 Anthropic 兼容提供商可以为任何上游要求自适应格式的模型设为 true;在被覆盖的内置模型上要退出就设为 false。 |
| `allowEmptySignature` | boolean | `false` | 是否重放空的思考签名,而不是把思考转换为文本。 |
| `supportsStrictTools` | boolean | `false` | 提供商是否支持 Anthropic 的 strict 工具 schema。生成的 Anthropic 模型显式启用它。 |
| `supportsMidConvoEffort` | boolean | `false` | 该确切模型的传输层是否支持仅 effort 的系统消息和思考绑定控制。 |
| `supportsMidConvoSystemMessages` | boolean | `false` | 该确切模型是否在对话内部接受 system 角色的消息。为 false 时,后面的系统消息被折叠进顶层系统提示词。 |
| `supportsMidConvoToolChanges` | boolean | `false` | 该确切模型是否接受对话中途的 tool_addition 和 tool_removal 块。需要 supportsMidConvoSystemMessages。 |
| `supportsMessageThreads` | boolean |  | 端点是否支持 Anthropic 消息线程,它让带会话 ID 的请求只发送新消息并从上一条回复继续。默认:baseUrl 在 api.anthropic.com 上为 true,其他为 false。转发 thread 请求字段的网关设为 true。 |
| `allowedFallbackModels` | `object[]` |  | Anthropic 接受用于服务端拒答回退的模型,并带返回的回退响应所需的本地计价元数据。缺席或为空时,调用方必须省略回退;对没有允许的回退目标的模型,Anthropic 会拒绝该字段。 |

### `bedrock-converse-stream`

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `supportsStrictMode` | boolean | `false` | 模型是否支持 Bedrock 的 strict 工具 schema。 |
| `supportsReasoningReplay` | boolean | `true` | 模型是否接受更早助手消息中的 reasoning 块。为 false 时,更早的推理不再发回。生成的目录为 Kimi K3 模型关闭它,因为 Converse 上发送它会失败。 |

### `mistral-conversations`

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `supportsMidConvoSystemMessages` | boolean | `false` | 该确切模型是否在对话开始后接受系统消息。为 false 时,后面的系统消息被折叠进开头的系统消息。 |
| `supportsStrictMode` | boolean | `false` | 模型是否支持 strict(schema 约束)的 function tools。 |

### `google-generative-ai`

也适用于 `google-vertex`。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `supportsStrictMode` | boolean |  | 模型是否通过 Gemini 的 VALIDATED function-calling 模式强制执行 strict tools。内置目录为 Gemini 3 及更新版本设置它。省略时:模型 ID 含 gemini-3 或更高版本的为 true,如 gemini-3-pro 或 vendor-gemini-4-argon;其他为 false。以不含版本号的 ID 提供服务的 Gemini 3+ 模型(如 gemini-helium)设为 true。 |
| `thinkingConfig` | `"level" \| "budget"` |  | 模型如何接收它的思考设置。"level" 发送 thinkingConfig.thinkingLevel(Gemini 3 及更新版本、Gemma 4),"budget" 以 token 数发送 thinkingConfig.thinkingBudget(Gemini 2.5)。内置目录设置它。省略时,Gemini 3 Pro 或 Flash、Gemini 4 及更新版本、gemini-flash-latest、gemini-flash-lite-latest 和 Gemma 4 的模型 ID 为 "level",其他为 "budget"。以不含版本号的 ID 提供服务的 Gemini 3+ 模型(如 gemini-helium)设为 "level"。 |
| `requiresToolCallId` | boolean |  | function calls 和响应是否必须携带工具调用 ID。内置目录为 Gemini 3 及更新版本设置它。省略时:模型 ID 含 gemini-3 或更高版本的,以及 claude-* 和 gpt-oss-* 模型为 true;其他为 false。以不含版本号的 ID 提供服务的 Gemini 3+ 模型(如 gemini-helium)设为 true。 |

<a id="typesafe-system-one"></a>

### `typesafe-system-one`

也适用于 `cloudflare-workers-ai-system-one`。

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `imageInput` | `"assets" \| "images" \| "state-image-urls"` |  | 服务如何接收分类器图像。"assets" 发送 TypeSafe 的 assets 映射(PNG 和 JPEG),并从 state 引用这些图像,TypeSafe 和 Workers AI 上的 Jev 期待这样。"images" 发送 Clef 的 data URL 列表(支持 PNG、JPEG 和 WebP;数量受该模型 inputLimits.images.maxPerRequest 的限制),Workers AI 上的 Clef 期待这样。"state-image-urls" 把 image_url 部分放在 state 之前,OpenRouter 期待这样;OpenRouter 会不报错地丢弃 assets。从提供商、baseUrl 和模型 ID 自动检测。分类器模型从提供商级 compat、它们自己的 models 条目和 classifierModelOverrides 条目读取它。 |
| `sendImageOptInHeader` | boolean |  | 带图像的请求是否发送 TypeSafe-Danger-Zone-Images: true 头,TypeSafe 自己的 API 对其实验性图像输入要求这个头。默认对 typesafe-system-one API 为 true,除非模型被检测为 OpenRouter。 |