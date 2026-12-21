# 在 NVIDIA RTX 上用 llama.cpp 运行 Pi

[NVIDIA Local AI Inference Recipes](https://nvidia.github.io/local-ai-inference-recipes/index.html)为特定的 NVIDIA 硬件和模型提供了调整好的 llama.cpp 设置。每条配方给出单模型的 `llama-server` 命令。Pi 配合 llama.cpp 路由器工作,路由器可以服务和管理多个模型,因此本指南把配方命令转换为路由器预设,并用 `llama serve` 启动。`llama serve` 接受与 `llama-server` 相同的选项。

下面的示例使用 Windows PowerShell。Pi 完整的路由器和模型管理参考见[使用 llama.cpp 运行本地模型](llama-cpp.md)。

## 开始之前

1. 打开[配方目录](https://nvidia.github.io/local-ai-inference-recipes/index.html),选择你的硬件、操作系统和模型,然后选择 **llama.cpp**。查看前提条件和内存要求。保留配方的启动命令,供下面的转换使用。
2. 按配方的安装说明安装 llama.cpp。配方的设置取决于其构建版本,例如 CUDA 支持或投机解码选项。
3. 运行 `llama serve --help`,确认它列出了 `--models-preset`。构建版本没有 `llama` 程序或缺少该选项时,无法把配方作为路由器预设加载。使用仍满足配方要求的更新构建。
4. 按[快速上手](quickstart.md)安装 Pi。原生 Windows 上还见[在 Windows 上运行 Pi](windows.md)。

## 把配方转换为预设

预设列出一个或多个模型的设置。每个节名成为 Pi 中显示的模型 ID。把预设保存在 llama.cpp 文件夹中,或启动路由器时传入其完整路径。

把配方命令中的每个选项转换为一条预设行:

- 去掉开头的连字符:`--ctx-size 65536` 变成 `ctx-size = 65536`。
- 没有值的选项写成 `true`:`--jinja` 变成 `jinja = true`。
- 去掉值周围的引号和 PowerShell 续行反引号。
- 省略 `--host` 和 `--port`。它们属于路由器命令行。
- 加上 `load-on-startup = true`,让路由器启动时加载模型。
- 用长的预设键替换短的模型文件选项:

| 配方选项 | 预设键 |
|---|---|
| `-hf` | `hf-repo` |
| `-hff` | `hf-file` |
| `-hfrd` | `hf-repo-draft` |
| `--spec-draft-model` | `spec-draft-model` |

例如,这条配方命令:

```powershell
llama-server.exe -hf "unsloth/Qwen3.8-27B-GGUF" `
  -hff "Qwen3.8-27B-UD-Q4_K_M.gguf" `
  -hfrd "z-lab/Qwen3.8-27B-DFlash2-GGUF" `
  --spec-draft-model "Qwen3.8-27B-DFlash2-Q4_K_M.gguf" `
  --no-mmproj `
  --host 127.0.0.1 `
  --port 9931 `
  --batch-size 4096 `
  --ubatch-size 1024 `
  --ctx-size 65536 `
  --parallel 1 `
  -ngl 999 `
  --jinja `
  --chat-template-kwargs '{"preserve_thinking":true}' `
  --spec-type draft-dflash `
  --spec-draft-n-max 7 `
  --spec-draft-backend-sampling
```

变为 `qwen3.8-27b.ini`:

```ini
version = 1

[qwen3.8-27b]
load-on-startup = true
hf-repo = unsloth/Qwen3.8-27B-GGUF
hf-file = Qwen3.8-27B-UD-Q4_K_M.gguf
hf-repo-draft = z-lab/Qwen3.8-27B-DFlash2-GGUF
spec-draft-model = Qwen3.8-27B-DFlash2-Q4_K_M.gguf
no-mmproj = true
batch-size = 4096
ubatch-size = 1024
ctx-size = 65536
parallel = 1
ngl = 999
jinja = true
chat-template-kwargs = {"preserve_thinking":true}
spec-type = draft-dflash
spec-draft-n-max = 7
spec-draft-backend-sampling = true
```

## 启动路由器

在 llama.cpp 文件夹中打开 PowerShell 并运行:

```powershell
.\llama.exe serve --models-preset qwen3.8-27b.ini --host 127.0.0.1
```

配方需要 Hugging Face token 时,启动路由器前在同一个 PowerShell 窗口设置 `$env:HF_TOKEN`。首次启动时,路由器会下载模型文件。

用[路由器健康检查](llama-cpp.md)确认服务器就绪。Windows PowerShell 中用 `curl.exe` 而不是 `curl`(PowerShell 把它映射到另一个命令)。`/models` 列出 `qwen3.8-27b` 且状态为 `loaded` 时,模型即就绪。

## 在 Pi 中使用模型

按[配置 Pi](llama-cpp.md)操作并连接到 `http://127.0.0.1:9931`。预设的节名就是模型 ID,所以本例在 `/model` 中选择 `qwen3.8-27b`。

NVIDIA 配方的内存设置假设只有选中的模型使用 GPU。`/llama` 显示还有其他已加载模型时,先卸载它们再使用配方模型。