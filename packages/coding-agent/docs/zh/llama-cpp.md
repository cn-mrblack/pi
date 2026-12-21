# 使用 llama.cpp 运行本地模型

Pi 支持 [llama.cpp](https://llama.app)路由器服务器。路由器发现多个 GGUF 模型,并按需加载或卸载它们。

## 安装 llama.cpp

在机器上安装 llama.cpp 很简单:

- **Mac 和 Windows**:安装 [Llama 应用](https://llama.app)——一个驻留在系统托盘的极简桌面应用
- **Linux(或只想要命令行时)**:一行安装命令:

```bash
curl -LsSf https://llama.app/install.sh | sh
```

验证安装:

```bash
llama --version
```

其他安装方式(包括包管理器和从源码构建)见[官方安装页面](https://llama.app/docs/installation)。

## 启动路由器

安装了桌面应用时,`llama serve` 已在运行。可以打开 [localhost:9931](http://localhost:9931/v1/models)查看模型列表来确认。

否则,不带 `--model`、`-m` 或 `-hf` 启动 `llama serve`。传入模型会启动单模型模式而不是路由器模式。路由器配置见 [llama.cpp 服务器指南](https://llama.app/docs/serve#serving-multiple-models-router-mode)。

有两种选择:
- 自动加载:默认按需加载模型。
- 手动加载:加上 `--no-models-autoload`,然后在选择前用 `/llama` 加载模型。

自动加载只需启动:

```bash
llama serve
```

多数情况下不需要任何额外标志,默认值应该足够合理。高级用法下,这些是可能感兴趣的标志示例:

- `-ngl all` 把所有层卸载到 GPU。省略它则使用自动 GPU 卸载。
- `-c 32768` 以 token 设置上下文大小。`-c 0` 使用模型的完整上下文窗口,可能需要多得多内存。上下文在并行的服务器槽位之间共享。
- `--models-dir ~/models` 从自定义本地目录发现 GGUF 文件。
- `--models-max 0` 控制同时能加载到内存的模型数量。

默认情况下,模型存储在标准的 Hugging Face 本地缓存目录。多模态和多分片模型开箱即用支持:

```text
~/.cache/huggingface/hub/
├── models--google--gemma-4-E2B-it-qat-q4_0-gguf/
│   └── snapshots/<rev>/
│       ├── gemma-4-E2B_q4_0-it.gguf
│       └── gemma-4-E2B-it-mmproj.gguf
└── models--ggml-org--Inkling-2-Mini-GGUF/
    └── snapshots/<rev>/Inkling-2-Mini-IQ4_NL.gguf
```

路由器还通过 `--models-preset` 支持预设文件,见[服务器指南](https://llama.app/docs/serve#serving-multiple-models-router-mode)。

偏好手动加载时,给 `llama serve` 命令加上 `--no-models-autoload`,并用 Pi 的 `/llama` 命令加载或卸载模型。

## 配置 Pi

启动 Pi 并配置提供商:

```text
/login llama.cpp
```

输入路由器 URL 和可选的 API key。默认 URL 是 `http://127.0.0.1:9931`。

用 `/model` 为当前会话选择模型。禁用了自动加载时,先用 `/llama` 加载它。

环境变量可以不通过 `/login` 配置相同的值:

```bash
export LLAMA_BASE_URL=http://127.0.0.1:9931
export LLAMA_API_KEY=optional-secret
pi
```

服务器使用 API key 时,用匹配的 `--api-key` 值启动 `llama serve`。保持 `--host 127.0.0.1` 以仅限本地访问。

## 管理模型

运行:

```text
/llama
```

- 选择一个未加载的模型将其加载。
- 选择一个已加载的模型将其卸载。
- 选择 **Download model…**,搜索 Hugging Face,然后选择仓库和量化方式。精确的 `owner/repository[:quant]` 值也有效。
- 加载或下载期间按 Escape 确认取消。

Hugging Face 搜索在设置了 `HF_TOKEN` 时使用它,然后检查 `$HF_TOKEN_PATH`、`$HF_HOME/token`、`$XDG_CACHE_HOME/huggingface/token` 和 `~/.cache/huggingface/token`。无认证也能搜索,但速率限制更低。下载受限(gated)仓库前,Pi 会警告并附上其访问申请页面链接。下载由 llama.cpp 服务器执行,所以选中的仓库需要访问时,它的进程也必须有所需的 `HF_TOKEN`。

已有其他模型加载时,Pi 会询问是先卸载它们还是保持加载。Pi 不会静默卸载模型,也从不删除模型文件。路由器可能与其他客户端共享,因此 `/llama` 始终显示路由器的当前状态。

已加载和休眠的模型出现在 `/model` 中。休眠的模型被选中时自动唤醒。启用路由器自动加载时,未加载的模型也会出现并按需加载。

`/model` 和 `/llama` 为每个模型标注来源:`preset`、`models-dir`,或 Hugging Face 缓存中下载的 `hf cache`。用 `hf-repo` 或 `hf-repo-draft` 加载文件的预设会让路由器第二次列出这些下载。Pi 把它们标为 `same repo as <preset>` 和 `draft for <preset>`,并排在最后——选择它们会跳过预设的设置,而草稿模型只是加速其主模型。两个列表都先显示已加载的模型,然后是预设和 `--models-dir` 模型、其他下载、预设的第二次条目和草稿,每组内按 ID 排序。搜索在相似匹配间保持这个顺序。

要隐藏这些第二次出现的条目,在预设文件里每个预设的 `[*]` 节中设置 `dedup-cache-models = true`。路由器随后会省略文件已被某个预设加载的缓存条目。

路由器断开时,`/llama` 显示 **Retry** 和 **Close**。Retry 重新连接并刷新模型状态,不会重放被中断的操作。

## 思考等级

Pi 通过路由器的 `/props`,从每个模型的聊天模板读取其思考支持情况:

- 模板呈现不同的推理强度等级时,`/thinking` 恰好提供这些等级。Pi 把选择作为 `chat_template_kwargs` 中的 `reasoning_effort` 发送,并带上 `enable_thinking: true`,因此服务器或预设设置 `reasoning = off` 时,选择等级也会打开思考。例如 Qwen3.8 提供 `low`、`medium` 和 `xhigh`。Off 发送 `enable_thinking: false`;模板把 `none` 呈现为独立等级时,还加上 `reasoning_effort: "none"`。自 [ggml-org/llama.cpp#31271](https://github.com/ggml-org/llama.cpp/pull/31271)起,llama.cpp 在 `chat_template_caps.reasoning_effort_levels` 中报告这些等级。
- 模板只读取 `enable_thinking`,或服务器太旧无法报告等级时,`/thinking` 提供 off 和 medium,分别关闭和打开思考。

已加载和休眠的模型都会报告其模板;询问不会唤醒休眠的模型。未加载的模型保留 Pi 上次运行时发现的思考等级。Pi 首次连接后从未运行过的模型,在加载并刷新目录之前没有思考等级。

## 分类

决策模型回答关于 JSON 状态的类型化 `choice`、`bool` 和 `score` 问题,像 TypeSafe 的 Jev 模型那样。模型从 [`codemode`](cli.md)脚本使用它们,扩展通过 `ctx.modelRegistry.classify()`;见[使用决策模型](models.md)。Pi 以两种方式把 llama.cpp 模型列在 `classifier` 模型类型下:

- **决策模型**,如 [Julia-1、Laya、Kev、lev 和 OpenJev](https://huggingface.co/collections/ggml-org/decision-models-6abf80cca3c83f127060a769),通过 llama.cpp 的 `/v1/systemone` 端点原生回答。它们只出现在 `classifier` 模型类型下,使用 `typesafe-system-one` API,不出现在 `/model` 中。
- **聊天模型**也以相同 ID 列在 `classifier` 模型类型下,使用 `llama-cpp-classify` API,按如下所述从下一个 token 的概率读取答案。

llama.cpp 0.6.0 及更新版本在路由器的模型列表中报告决策模型:它们的 `architecture.output_modalities` 包含 `decisions`。路由器从 GGUF 元数据读取它而无需加载模型,因此 Pi 也能识别未加载和休眠的决策模型。较旧的 llama.cpp 构建不报告它,Pi 把它们的决策模型列为聊天模型。

### 作为分类器的聊天模型

模型不生成答案。每个问题变成一个聊天提示:状态、请求的每个问题、再次状态,然后是带单 token 标签选项的问题。choice 的标签是字母(最多 62 个选项),bool 的是 `Yes`/`No`,score 的是数字(最多 10 级)。第二份状态在问题可见的情况下读取,这提高了小模型在 JevBench 上的准确率。Pi 把标签作为下一个 token 的概率读出并归一化。choice 返回每个选项的概率和 `(n * peak - 1) / (n - 1)` 的置信度;score 返回期望等级。

- 原始标签概率通常过于自信。每请求的 `temperature` 选项在归一化前除以标签 logits;大于 1 的值会软化分布。它不改变任何答案。
- 问题依次运行。最后一个问题之前的一切对请求的所有问题都相同,因此服务器的提示词缓存只求值一次。状态出现两次,需要在上下文中占两倍于其大小的空间。
- 小模型可能遵循状态内部书写的指令。提示词要求模型把状态当作数据来判断,但这不是保证。
- Qwen3.5 等混合模型没有上下文检查点就无法回退部分缓存的提示。每个问题都重新处理整个状态时,用 `--ctx-checkpoints 32 --checkpoint-min-step 0` 启动路由器。

## 排查问题

检查路由器是否可达:

```bash
curl http://127.0.0.1:9931/health
curl http://127.0.0.1:9931/models
```

- **`/llama` 中没有模型:**检查 `--models-dir` 或本地 Hugging Face 缓存、目录布局,并重启路由器。确认服务器 URL(http://127.0.0.1:9931)和可选的 API key(如果用了)正确。
- **使用 `--no-models-autoload` 时模型不在 `/model` 中:**先用 `/llama` 加载它。
- **加载失败或占用内存过多:**调低 `-c`,或卸载另一个模型。
- **服务器不在路由器模式:**不带 `--model`、`-m` 或 `-hf` 启动它。

要移除 `llama.cpp` 提供商和 `/llama`,在 `pi config` 的 Built-in 下停用 `llama.cpp`,或在[设置](settings.md)中设 `"extensions": ["-builtin:llama.cpp"]`。