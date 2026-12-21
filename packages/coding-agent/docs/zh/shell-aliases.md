# 配置 shell 命令

Pi 为每条 Bash 命令启动一个单独的、非交互的 shell 进程。非交互 Bash 默认不展开别名,通常也不加载与交互终端相同的启动文件。

用 `shellPath` 选择 Bash 可执行文件,用 `shellCommandPrefix` 在每条命令前运行准备工作。

## 了解 Pi 使用的 shell

| 命令来源 | shell |
|---|---|
| 模型调用内置的 `bash` 工具 | Pi 解析出的 Bash 可执行文件 |
| 你输入 `!command` 或 `!!command` | 同一个解析出的 Bash 可执行文件 |
| 模型调用可选的 `powershell` 工具 | PowerShell 7(`pwsh.exe`)或 Windows PowerShell |
| 扩展提供或替换了 shell 工具 | 该扩展实现的操作 |

Pi 通常用 `bash -c` 调用 Bash。在 Unix 系统上,依次使用 `/bin/bash`、`PATH` 上的 `bash`,Bash 不可用时最后用 `sh`。原生 Windows 先检查配置的路径,然后是 Program Files 下的 Git Bash,再是 `PATH` 上 `git.exe` 所在的 Git Bash,最后是 `PATH` 上的 `bash.exe`。

## 选择 Bash 可执行文件

希望 Pi 使用特定可执行文件时,在 `~/.pi/agent/settings.json` 中设置 `shellPath`:

```json
{
  "shellPath": "~/.local/bin/bash"
}
```

Windows 上使用正斜杠或转义反斜杠:

```json
{
  "shellPath": "C:\\cygwin64\\bin\\bash.exe"
}
```

更改设置后运行 `/reload`。原生 Windows 的默认值见[在 Windows 上运行 Pi](windows.md)。

## 在每条 Bash 命令前运行准备

设置 `shellCommandPrefix`,把 shell 准备工作加到内置 `bash` 工具和用户输入的 `!`/`!!` 命令之前:

```json
{
  "shellCommandPrefix": "export CI=1"
}
```

Pi 用换行把前缀和请求的命令连接起来。每条命令都会再次运行前缀,所以保持它快速、不含交互提示。

## 启用 Bash 别名

把 Pi 需要的别名存进一个 Bash 兼容的文件,而不是解析整个交互式 shell 配置。

创建 `~/.bash_aliases`:

```bash
alias ll='ls -la'
alias gs='git status --short'
```

然后配置 Pi 启用别名展开并加载该文件:

```json
{
  "shellCommandPrefix": "shopt -s expand_aliases\nsource ~/.bash_aliases"
}
```

运行 `/reload`,然后通过 Pi 验证别名:

```text
!ll
```

该命令应产生与 `ls -la` 相同的列表。

别名必须使用 Bash 兼容的语法。不要把任意的 `.zshrc` source 进 Bash,zsh 的选项、函数和插件在那里可能无法正确解析或表现异常。

## 排查问题

### 前缀对 `!` 有效,但对扩展工具无效

`shellCommandPrefix` 配置的是 Pi 内置的 Bash 执行。替换了 `bash` 工具或提供自己 shell 操作的扩展,由其自行控制准备步骤。查看那个扩展的文档。

### 找不到 `shopt`

Pi 回退到了 `sh`,或 `shellPath` 指向非 Bash 的 shell。使用 `shopt` 这类 Bash 专属的准备步骤之前,先安装 Bash,或把 `shellPath` 设为 Bash 可执行文件。

### 准备命令在等待输入

从 `shellCommandPrefix` 中移除交互式命令。前缀在每条 Bash 命令前的非交互进程中运行。

完整的设置定义见 [Shell 设置](settings.md)。