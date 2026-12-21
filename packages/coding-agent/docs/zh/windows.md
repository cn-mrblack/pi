# 在 Windows 上运行 Pi

Pi 既可作为原生 Windows 进程运行,也可在 Windows Subsystem for Linux(WSL)中运行。原生 Windows 默认用 Git Bash 执行 Bash 命令,也可以选择性地向模型暴露 PowerShell。WSL 中的 Pi 使用 Linux 环境及其 Bash 安装。

按主[快速上手](quickstart.md)安装并认证 Pi。本页用于选择和配置它的命令环境。

## 选择原生 Windows 还是 WSL

| 环境 | 命令环境 | 适用场景 |
|---|---|---|
| 带 Git Bash 的原生 Windows | 内置 `bash` 工具和 `!` 命令用 Git Bash | 你的文件和开发工具主要在 Windows 上 |
| 带 `powershell` 工具的原生 Windows | 模型的工具调用用 PowerShell;Bash 仍可用于 `!` 命令 | 任务依赖 PowerShell 模块或 Windows 原生命令 |
| WSL | 所选 WSL 发行版内的 Linux Bash 和工具 | 你的文件和工具链已经在 Linux 或 WSL 中 |

## 在原生 Windows 上使用 Git Bash

对大多数原生 Windows 用户,安装 [Git for Windows](https://git-scm.com/download/win)就够了。

Pi 按以下顺序解析 Bash:

1. `~/.pi/agent/settings.json` 中的 `shellPath`
2. `%ProgramFiles%\Git\bin\bash.exe` 处的 Git Bash
3. `%ProgramFiles(x86)%\Git\bin\bash.exe` 处的 Git Bash
4. `git.exe` 在 `PATH` 上的那套 Git for Windows 安装所在的 Git Bash,无论装在哪里(Git 2.47 及更新版本)
5. `PATH` 上的 `bash.exe`,包括 Cygwin、MSYS2 或旧版 WSL 的 Bash

启动 Pi,输入这条命令验证 shell:

```text
!printf 'Bash is working\n'
```

Pi 找不到 Bash 时,会报告它检查过的位置。安装 Git for Windows、把其他 Bash 可执行文件放进 `PATH`,或配置 `shellPath`。

## 让模型使用 PowerShell

可选的 `powershell` 工具在可用时通过 `pwsh.exe` 运行命令,否则回退到 Windows PowerShell。它以 `-NoProfile -NonInteractive -ExecutionPolicy Bypass` 启动 PowerShell。管理员强制的执行策略仍可能优先。

PowerShell 的发现按顺序检查这些位置:

1. `PATH` 上的 `pwsh.exe`
2. `%ProgramFiles%\PowerShell\7\pwsh.exe`
3. `PATH` 上的 `powershell.exe`
4. `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`

要用 `powershell` 替换面向模型的 `bash` 工具,把这段加入 `~/.pi/agent/settings.json`:

```json
{
  "defaultTools": ["read", "powershell", "edit", "write"]
}
```

`["-bash", "+powershell"]` 效果相同,同时保留你配置的其他默认工具。

重启 Pi,然后让它运行一条无害的 PowerShell 命令。`!` 和 `!!` 编辑器命令继续使用 Bash。`powershell` 工具只在 Pi 作为原生 Windows 进程运行时可用。

其他工具组合见[设置](settings.md)。

## WSL

Windows 上的 WSL 路径转换和 WSL 中额外的 Git 分支轮询只识别 `/mnt/<盘符>`,不识别自定义挂载根。

从 Windows 使用旧版 WSL 的 `bash.exe` 启动器时,Pi 通过 stdin 发送命令,以避免命令行引号问题。

## 使用自定义 Bash 可执行文件

Bash 装在 Pi 无法自动发现的位置时,设置 `shellPath`:

```json
{
  "shellPath": "C:\\cygwin64\\bin\\bash.exe"
}
```

JSON 用反斜杠表示转义序列。写带反斜杠的 Windows 路径时,每个反斜杠写两次,如上所示。

命令前缀、别名和完整的 shell 解析行为见[配置 shell 命令](shell-aliases.md)。

## 选择终端

Windows 终端通过控制台主机(conhost)运行 Pi。有些自带最新的 conhost;另一些用 Windows 内置的旧版本,其中有影响 Pi 的缺陷。

推荐使用 [Windows Terminal](https://aka.ms/terminal)。它始终附带最新的 conhost,Pi 也在它之上测试得最充分。

最后更新:2026 年 10 月。

| 终端 | Conhost | 状态 |
|---|---|---|
| [Windows Terminal](https://aka.ms/terminal) | 自带,最新 | 推荐 |
| [VS Code](https://code.visualstudio.com)、[Tabby](https://tabby.sh)、[WezTerm](https://wezterm.org) nightly | 自带,最新 | 可用 |
| [Alacritty](https://alacritty.org) | 内置,除非 Windows Terminal 的 `conpty.dll` 和 `OpenConsole.exe` 放在 `alacritty.exe` 旁边 | 只有这些文件齐备时可用 |
| WezTerm 20240203 及更旧 | 自带,旧版 | [已知问题](#known-issues) |
| 经典控制台(不带 Windows Terminal 的 `cmd.exe` 或 PowerShell)、mintty(Git Bash)、ConEmu、Cmder、[Hyper](https://hyper.is)、Windows OpenSSH | 内置 | [已知问题](#known-issues) |

## 配置 Windows Terminal

Windows Terminal 会保留或改写一些带修饰键的按键。配置 `Shift+Enter` 和 `Alt+Enter` 见 [Windows Terminal](terminal-setup.md),Pi 在 Windows 和 WSL 上的快捷键默认值见[键绑定](keybindings.md)。

<a id="known-issues"></a>

## 已知问题

这些问题来自 conhost。微软已在源码中修复,但尚未说明内置 conhost 何时获得修复。

| 问题 | 影响 | 解决办法 |
|---|---|---|
| 从全屏切换到普通模式,或在全屏中按 `Ctrl+G`,会令会话崩溃([#9186](https://github.com/earendil-works/pi/issues/9186)、[microsoft/terminal#17515](https://github.com/microsoft/terminal/issues/17515)) | 内置 conhost | 使用带最新 conhost 的终端,或以 `--tui-mode regular` 启动 Pi |
| 提示符中出现 `;0;rgb:0000/0000/0000` 之类的文本,且 BEL 打开外部编辑器([#10256](https://github.com/earendil-works/pi/issues/10256)) | 其他终端背后的内置 conhost:mintty、Windows OpenSSH | 使用带最新 conhost 的终端 |
| 提示符中出现 `79` 或 `55` 之类的片段([#10717](https://github.com/earendil-works/pi/issues/10717)) | WezTerm 20240203 | 使用 WezTerm nightly |
| 普通模式下,每次按键都在新行上重绘输入行([#6300](https://github.com/earendil-works/pi/issues/6300)) | 内置 conhost、经典控制台 | 使用全屏模式(默认),或带最新 conhost 的终端 |