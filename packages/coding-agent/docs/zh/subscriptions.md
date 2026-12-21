# 订阅

几家 AI 提供商允许你用已在付费的套餐使用 Pi,而不必通过其 API 按次付费。用量计入套餐的限制。

取决于提供商,Pi 以两种方式之一连接套餐:

- 用账号登录:Pi 打开浏览器页面,或显示一个要在提供商网站上输入的代码。
- 使用套餐的 API key:你在提供商网站上为套餐创建 key 并交给 Pi。

下方[表格](#supported-subscriptions)显示每个套餐用哪种方式。

## 用账号登录

在 Pi 中运行 `/login`,选择**用账号登录**,然后选择订阅。

Pi 打开浏览器页面,或显示一个要在提供商网站上输入的代码。登录后,Pi 把凭据保存到 [`auth.json`](configuration.md),并在提供商允许的范围内自行续期。然后用 `/model` 选择模型。每个订阅的模型都带有其提供商 ID 作为标签,例如 `[openai-codex]`。

在远程或无头机器上,在任何有浏览器的机器上打开登录链接。之后浏览器到不了 Pi 时,把浏览器地址栏的最终 URL(或它显示的代码)粘贴进 Pi。

要登出,运行 `/logout`。这只移除本机的凭据,不会取消提供商处的访问;那要用提供商的账户设置。

## 使用套餐的 API key

在提供商网站上为套餐创建 API key。有些提供商给套餐单独的 key,与按次付费的 key 不同;要用套餐的 key。

在 Pi 中运行 `/login`,选择**用 API key 登录**,选择套餐并粘贴 key。Pi 把它保存到 [`auth.json`](configuration.md)。

<a id="supported-subscriptions"></a>

## 支持的订阅

| 订阅 | 提供商 ID | 连接方式 |
|---|---|---|
| [ChatGPT 套餐](#chatgpt-plan) | `openai`, `openai-codex` | 登录 |
| [GitHub Copilot](#github-copilot) | `github-copilot` | 登录 |
| [Google AI Ultra 套餐](#google-ai-ultra-plan) | `google-ai-ultra` | 登录 |
| [Kimi Code](#kimi-code) | `kimi-coding` | 登录或 API key |
| [Meta Muse](#meta-muse) | `meta` | 登录 |
| [SuperGrok 或 X Premium](#supergrok-or-x-premium) | `xai` | 登录 |
| [OpenCode Go](#opencode-go) | `opencode-go` | API key |
| [Z.AI GLM Coding Plan](#zai-glm-coding-plan) | `zai`, `zai-coding-cn` | API key |
| [Qwen Token Plan](#qwen-token-plan) | `qwen-token-plan`, `qwen-token-plan-individual` 及其 `-cn` 变体 | API key |
| [Xiaomi MiMo Token Plan](#xiaomi-mimo-token-plan) | `xiaomi-token-plan-ams`, `xiaomi-token-plan-sgp`, `xiaomi-token-plan-cn` | API key |

哪些套餐包含 API 使用、你能用哪些模型、额度有多少,都由各提供商决定。查看提供商自己的条款。

<a id="chatgpt-plan"></a>

### ChatGPT 套餐

使用 ChatGPT 套餐有两种方式:

- 用 ChatGPT 登录(`openai`):运行 `/login openai`,选择**用 ChatGPT 登录**。Pi 在你的 ChatGPT 套餐上使用 OpenAI API 模型。适用于 Go、Plus、Pro 和 Business 套餐。这种登录方式不能用决策模型。
- Codex(`openai-codex`):运行 `/login openai-codex`,选择**用账号登录**。Pi 通过 ChatGPT 使用 Codex 模型——与 Codex 应用相同的服务——受你套餐的 Codex 限制约束。见 OpenAI 的 [Using Codex with your ChatGPT plan](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)。

ChatGPT Business 工作区有自己的用量限制;达到时,请工作区管理员提高它。

<a id="github-copilot"></a>

### GitHub Copilot

运行 `/login github-copilot`。Pi 询问 GitHub Enterprise 域名(github.com 留空),然后显示一个要在 GitHub 上输入的代码。模型列表取决于你的 Copilot 套餐包含的内容。

<a id="google-ai-ultra-plan"></a>

### Google AI Ultra 套餐

在你的 Google AI Ultra 套餐上使用 Gemini 模型。

1. 运行 `/login google-ai-ultra`,或 `/login`、**用账号登录**、**Google AI Ultra 套餐**。
2. 在浏览器中,用拥有 AI Ultra 套餐的 Google 账户继续并允许访问。
3. Pi 显示 "Google AI Ultra plan connected"。用 `/model` 选择模型。

模型:Gemini Helium、Gemini Hydrogen、Gemini Neon、Gemini Carbon 和 Gemini 3.5 Flash-Lite。

须知:

- 套餐包含 Pi 中 Gemini 模型的每月额度,由全部五个模型共享。用完后,Pi 停止并显示 Google 的消息(Google 发送时会带重置时间)。在那之前改用 Gemini API key。
- Google 在 7 天后结束登录。Pi 随后会要求你重新运行 `/login`。
- 套餐上的请求遵循 Google 的 [Unpaid Services 条款](https://ai.google.dev/gemini-api/terms#unpaid-services):Google 可能记录并审查提示词和回复。
- 要改用 Gemini API key,在 `/login` 的 API key 下选择 **Google**,或设置 `GEMINI_API_KEY`。这些请求计入该 key。

Google 的指南:https://ai.dev/connect

<a id="kimi-code"></a>

### Kimi Code

运行 `/login kimi-coding`,选择**用 Kimi Code 登录**。Pi 显示一个要在 kimi.com 上输入的代码。或使用 Kimi Code 会员的 API key:`/login kimi-coding`、**用 API key 登录**,或设置 `KIMI_API_KEY`。

<a id="meta-muse"></a>

### Meta Muse

运行 `/login meta`,选择**用 Meta 登录**。Pi 显示一个要在 meta.com 上输入的代码。Meta 的登录无法自动续期:结束时,Pi 会要求你重新登录。

<a id="supergrok-or-x-premium"></a>

### SuperGrok 或 X Premium

运行 `/login xai`,选择**用 SuperGrok 或 X Premium 登录**。Pi 显示一个要在 x.ai 上输入的代码。

<a id="opencode-go"></a>

### OpenCode Go

在 [opencode.ai](https://opencode.ai) 创建 key,然后用 `/login opencode-go` 或设置 `OPENCODE_API_KEY`。同一个变量也用于 OpenCode Zen(`opencode`)——它是按次付费,不是套餐。

<a id="zai-glm-coding-plan"></a>

### Z.AI GLM Coding Plan

为 GLM Coding Plan 创建 key(不是按次付费的 key)。全球服务用 `zai` 加 `ZAI_API_KEY`,中国服务用 `zai-coding-cn` 加 `ZAI_CODING_CN_API_KEY`。

<a id="qwen-token-plan"></a>

### Qwen Token Plan

Token Plan 有个人版和团队版。中国之外在 [QwenCloud](https://docs.qwencloud.com/token-plan/overview)销售;中国之内在阿里云百炼(Alibaba Cloud Model Studio)。订阅后,在 Token Plan 页面生成套餐自己的 API key(QwenCloud 的 key 以 `sk-sp-` 开头)。按次付费的 key 无效。按你的版本和购买地点选择提供商:

| 套餐 | 提供商 ID | 环境变量 |
|---|---|---|
| 团队版 | `qwen-token-plan` | `QWEN_TOKEN_PLAN_TEAM_API_KEY` |
| 团队版(中国) | `qwen-token-plan-cn` | `QWEN_TOKEN_PLAN_TEAM_CN_API_KEY` |
| 个人版 | `qwen-token-plan-individual` | `QWEN_TOKEN_PLAN_INDIVIDUAL_API_KEY` |
| 个人版(中国) | `qwen-token-plan-individual-cn` | `QWEN_TOKEN_PLAN_INDIVIDUAL_CN_API_KEY` |

<a id="xiaomi-mimo-token-plan"></a>

### Xiaomi MiMo Token Plan

订阅后,从 [Token Plan 页面](https://platform.xiaomimimo.com/#/console/plan-manage)复制套餐的 API key(以 `tp-` 开头,团队版为 `ttp-`)。按次付费的 key(`sk-`)无效。同一页面显示你套餐的 Base URL;选择区域与之匹配的提供商:

| 区域 | 提供商 ID | 环境变量 |
|---|---|---|
| 欧洲(`token-plan-ams`) | `xiaomi-token-plan-ams` | `XIAOMI_TOKEN_PLAN_AMS_API_KEY` |
| 新加坡(`token-plan-sgp`) | `xiaomi-token-plan-sgp` | `XIAOMI_TOKEN_PLAN_SGP_API_KEY` |
| 中国(`token-plan-cn`) | `xiaomi-token-plan-cn` | `XIAOMI_TOKEN_PLAN_CN_API_KEY` |