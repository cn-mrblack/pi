# 提供商

大多数托管提供商支持以下一种或两种认证方式:

- 通过浏览器,或基于 OAuth 的设备流程登录。
- 提供 API key。

运行 `/login [provider]` 查看某提供商支持的方式。Amazon Bedrock 和 Google Vertex AI 还可以使用环境中的云凭据。

想使用已在付费的套餐,见[订阅](subscriptions.md)。

## 交互式认证

运行 `/login` 并选择提供商。Pi 会引导你完成其 OAuth 或 API key 流程,并把得到的凭据保存到 [`auth.json`](configuration.md)。

在远程或无头机器上,OAuth 回调可能到不了本地进程。收到提示时,把最终的跳转 URL 或授权码粘贴回 Pi。

运行 `/logout` 并选择提供商,移除其已存凭据。这不会取消环境变量、移除 `models.json` 中的认证,也不会在提供商处撤销该凭据。

`auth.json` 可能包含 API key 和 OAuth token。保持私密,不要提交它。

## 从环境使用 API key

环境变量在 CI 以及任何 Pi 不应存储 key 的地方很有用。启动 Pi 前设置变量:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
pi
```

下表覆盖只有单一主要 API key 变量的提供商。需要额外配置或支持环境凭据的提供商,见[各提供商专属配置](#provider-specific-config)。

| 提供商 | 环境变量 |
|---|---|
| Anthropic | `ANTHROPIC_API_KEY` |
| Ant Ling | `ANT_LING_API_KEY` |
| OpenAI | `OPENAI_API_KEY` |
| DeepSeek | `DEEPSEEK_API_KEY` |
| NVIDIA NIM | `NVIDIA_API_KEY` |
| Google Gemini | `GEMINI_API_KEY` |
| GitHub Copilot | `COPILOT_GITHUB_TOKEN` |
| Mistral | `MISTRAL_API_KEY` |
| Groq | `GROQ_API_KEY` |
| Cerebras | `CEREBRAS_API_KEY` |
| xAI | `XAI_API_KEY` |
| OpenRouter | `OPENROUTER_API_KEY` |
| Vercel AI Gateway | `AI_GATEWAY_API_KEY` |
| ZAI Coding Plan (Global) | `ZAI_API_KEY` |
| ZAI Coding Plan (China) | `ZAI_CODING_CN_API_KEY` |
| OpenCode Zen and Go | `OPENCODE_API_KEY` |
| Radius | `RADIUS_API_KEY` |
| TypeSafe([决策模型](models.md)) | `TYPESAFE_API_KEY` |
| Hugging Face | `HF_TOKEN` |
| Fireworks | `FIREWORKS_API_KEY` |
| Together AI | `TOGETHER_API_KEY` |
| Baseten | `BASETEN_API_KEY` |
| Kimi For Coding | `KIMI_API_KEY` |
| Meta | `META_API_KEY` |
| MiniMax | `MINIMAX_API_KEY` |
| MiniMax (China) | `MINIMAX_CN_API_KEY` |
| Moonshot AI (Global and China) | `MOONSHOT_API_KEY` |
| Qwen Token Plan Team | `QWEN_TOKEN_PLAN_TEAM_API_KEY` |
| Qwen Token Plan Team (China) | `QWEN_TOKEN_PLAN_TEAM_CN_API_KEY` |
| Qwen Token Plan Individual | `QWEN_TOKEN_PLAN_INDIVIDUAL_API_KEY` |
| Qwen Token Plan Individual (China) | `QWEN_TOKEN_PLAN_INDIVIDUAL_CN_API_KEY` |
| Xiaomi MiMo | `XIAOMI_API_KEY` |
| Xiaomi MiMo Token Plan (China) | `XIAOMI_TOKEN_PLAN_CN_API_KEY` |
| Xiaomi MiMo Token Plan (Amsterdam) | `XIAOMI_TOKEN_PLAN_AMS_API_KEY` |
| Xiaomi MiMo Token Plan (Singapore) | `XIAOMI_TOKEN_PLAN_SGP_API_KEY` |

Anthropic 还识别 `ANTHROPIC_OAUTH_TOKEN` 作为 API 凭据,以及 `ANTHROPIC_AUTH_TOKEN` 作为 bearer 认证。

未设置 key 或 token 时,如果设置了 `ANTHROPIC_FEDERATION_RULE_ID`、`ANTHROPIC_ORGANIZATION_ID` 和 `ANTHROPIC_IDENTITY_TOKEN_FILE`,Anthropic 使用工作负载身份联合:Anthropic SDK 用身份令牌换取短期访问令牌并自行刷新(重新读取身份令牌文件,长会话要保持该文件新鲜)。设置了 `ANTHROPIC_SERVICE_ACCOUNT_ID` 和 `ANTHROPIC_WORKSPACE_ID` 时会透传。

## 从命令加载 API key

想使用密钥管理器又不把解析出的 key 写到磁盘,把提供商在 `auth.json` 中的 `key` 设为以 `!` 开头的命令:

```json
{
  "anthropic": {
    "type": "api_key",
    "key": "!security find-generic-password -ws 'anthropic'"
  }
}
```

Pi 在首次需要该 key 时运行命令,并把其标准输出缓存到进程结束。空输出、超时或非零退出码会让 key 无法解析:`/login` 把该提供商显示为 `存储的密钥未能解析`。要重试(例如登录密钥管理器之后),在 `/login` 中再次输入相同的 `!command`,或重启 Pi。

<a id="provider-specific-config"></a>

## 各提供商专属配置

以下提供商有额外的设置步骤、需要额外配置,或可以使用其平台提供的凭据。

已存的 API key 凭据可以包含一个 `env` 对象。它的值对该提供商优先于进程环境:

```json
{
  "cloudflare-workers-ai": {
    "type": "api_key",
    "key": "...",
    "env": {
      "CLOUDFLARE_ACCOUNT_ID": "account-id"
    }
  }
}
```

### Radius

Radius 是 Pi 的构建者 Earendil Works 为 Pi 打造的服务。它提供可定制的 AI 网关,内置组织级控制和数据分析,还有用于分享你与 Pi 共同创作内容的产物(artifact)。

开始使用:在 Pi 中运行 `/login radius`。这会把 Radius 添加为提供商,其模型像其他提供商一样出现在 `/model` 中。

Radius 还有一个 MCP 服务器,Pi 可以借此替你管理 Radius。

Radius 目前处于早期 alpha 阶段,迭代很快。详见 [radius.earendil.com](https://radius.earendil.com)。

Pi 先尝试恢复的会话中的模型,然后是你保存的 `/model` 选择。两者都不可用时,Pi 向 Radius 询问你账户推荐的模型。Pi 缓存模型列表,不缓存推荐结果。目录无法刷新时,Pi 在内置默认值可用时使用它。

每个自定义 Radius 网关的目录都与公共目录分开保存。使用自定义网关时,显式配置它的凭据:否则它可能从你的环境继承 `RADIUS_API_KEY`。

### OpenRouter

用 `/login openrouter` 或 `OPENROUTER_API_KEY` 认证。

有 key 时,Pi 只列出该 key 可用的 OpenRouter 聊天模型,附带该 key 的上下文大小、最大输出和价格。这些信息来自 OpenRouter 的 `/models/user` 端点,反映 OpenRouter 中设置的护栏和提供商限制。图像和决策模型不过滤。

Pi 在交互模式启动时、打开 `/model` 时、`/login` 之后以及运行 `pi update --models` 时,在后台刷新这个列表。上次的列表会被保存,离线时以及 `pi -p` 和 RPC 模式下使用它。在 `/login` 之外切换 key 后,旧 key 的列表会保留到下次刷新。

区域端点会把模型过滤到对应区域。要使用它,在 [`models.json`](models.md)中设置 base URL:

```json
{
  "providers": {
    "openrouter": { "baseUrl": "https://us.openrouter.ai/api/v1" }
  }
}
```

如果 base URL 在 `/models/user` 处拒绝了该 key,或者没有这个端点(例如把代理配置成了 OpenRouter 的 base URL),Pi 会列出所有 OpenRouter 模型。

### Azure OpenAI

提供商 ID 是 `azure`(旧称 `azure-openai-responses`)。在 `auth.json`、`models.json`、`settings.json` 中用它作键,模型引用如 `--model azure/gpt-5.4` 同样如此。

`azure` 提供商通过 Responses API 提供 OpenAI 模型,通过 Chat Completions 提供 Microsoft Foundry 模型(如 `azure/deepseek-v4-pro`)。

设置 API key,再加 base URL 或资源名之一:

```bash
export AZURE_OPENAI_API_KEY=...
export AZURE_OPENAI_BASE_URL=https://your-resource.ai.azure.com
# 或:
export AZURE_OPENAI_RESOURCE_NAME=your-resource
```

`ai.azure.com`、`cognitiveservices.azure.com` 和 `openai.azure.com` 下的资源根 URL 会规范化为 OpenAI API 路径。

Pi 把模型 ID 作为部署名称发送。部署名不同时,用 `AZURE_OPENAI_DEPLOYMENT_NAME_MAP` 映射:

```bash
export AZURE_OPENAI_DEPLOYMENT_NAME_MAP=gpt-5.4=my-gpt-deployment,deepseek-v4-pro=my-deepseek
```

`AZURE_OPENAI_API_VERSION` 覆盖 OpenAI 模型的 API 版本(默认 `v1`)。

要使用 Pi 未收录的 Foundry 模型,在 [`models.json`](models.md)的 `azure` 下以 `api: "openai-completions"` 添加它。自定义模型需要 `baseUrl`;设置了 `AZURE_OPENAI_BASE_URL` 和 `AZURE_OPENAI_RESOURCE_NAME` 时它们优先:

```json
{
  "providers": {
    "azure": {
      "baseUrl": "https://your-resource.services.ai.azure.com",
      "models": [
        { "id": "your-deployment", "api": "openai-completions" }
      ]
    }
  }
}
```

### Amazon Bedrock

Bedrock 可以使用 bearer token 或环境中的 AWS 凭据来源:

```bash
# 命名配置文件
export AWS_PROFILE=your-profile

# IAM 密钥
export AWS_ACCESS_KEY_ID=AKIA...
export AWS_SECRET_ACCESS_KEY=...
# 临时凭据必需
export AWS_SESSION_TOKEN=...

# Bedrock bearer token
export AWS_BEARER_TOKEN_BEDROCK=...

# 区域(配置文件或 AWS SDK 配置未提供时)
export AWS_REGION=us-west-2
# 也支持 AWS_DEFAULT_REGION
```

Pi 还通过标准的 `AWS_CONTAINER_CREDENTIALS_*` 和 `AWS_WEB_IDENTITY_TOKEN_FILE` 变量支持 ECS 任务凭据和 IRSA。

### Cloudflare AI Gateway

网关需要 token、账户 ID 和网关 ID:

```bash
export CLOUDFLARE_API_KEY=...
export CLOUDFLARE_ACCOUNT_ID=...
export CLOUDFLARE_GATEWAY_ID=...
```

账户 ID 和网关 ID 可以来自进程环境,或 `auth.json` 中凭据的 `env` 对象。

`CLOUDFLARE_API_KEY` 让 Pi 通过网关认证。上游访问可以使用 Cloudflare 统一计费、存储在网关中的凭据,或在 `models.json` 中为提供商配置的 `Authorization` 头。

### Cloudflare Workers AI

Workers AI 需要 token 和账户 ID:

```bash
export CLOUDFLARE_API_KEY=...
export CLOUDFLARE_ACCOUNT_ID=...
```

账户 ID 也可以存储在凭据的 `env` 对象中。

### Google Vertex AI

使用 Google Cloud API key:

```bash
export GOOGLE_CLOUD_API_KEY=...
```

要使用应用默认凭据(Application Default Credentials),配置项目和位置:

```bash
export GOOGLE_CLOUD_PROJECT=your-project
# 也支持 GCLOUD_PROJECT
export GOOGLE_CLOUD_LOCATION=us-central1
```

然后认证:

```bash
gcloud auth application-default login
```

要改用服务账户密钥文件,设置 `GOOGLE_APPLICATION_CREDENTIALS`,连同项目和位置。