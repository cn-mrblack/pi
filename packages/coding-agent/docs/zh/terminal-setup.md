# 配置你的终端

大多数现代终端无需额外设置即可配合 Pi 工作。当带修饰键的按键、滚动、链接、图片、颜色或输入法(IME)定位表现不符预期时,参考本页。

Pi 使用扩展按键协议,让终端能区分 `Shift+Enter`、`Alt+Enter` 这类组合键与普通 `Enter`。终端代理、多路复用器和 IDE 内置终端可能更改或丢弃这些信息。

## 排查问题

| 症状 | 从这里开始 |
|---|---|
| `Shift+Enter` 提交而不是插入新行 | 下面你的终端一节;tmux 见[在 tmux 中运行 Pi](tmux.md) |
| `Alt+Enter` 没有排队跟进消息 | [WezTerm](#wezterm)、[Alacritty](#alacritty)或 [Windows Terminal](#windows-terminal) |
| 全屏滚动异常缓慢 | [iTerm2](#iterm2) |
| 链接可用但没有悬停预览 | [Ghostty](#ghostty) |
| 内联图片或颜色未被检测 | [覆盖检测到的终端能力](#override-detected-capabilities) |
| IME 候选窗口出现在错误位置 | [WezTerm](#wezterm)或 [IntelliJ IDEA](#intellij-idea-integrated-terminal) |
| 带修饰键的按键只在 tmux 内失效 | [在 tmux 中运行 Pi](tmux.md) |
| Pi 退出后,移动鼠标或打字把 `[<35;12;5M` 或 `[;;;129:3u` 之类的文本打进 shell 提示符 | [Pi 被杀死后恢复终端](#recover-the-terminal-after-pi-was-killed) |

用 `/hotkeys` 查看 Pi 当前生效的快捷键。修改见[键绑定](keybindings.md)。

## Kitty

Kitty 无需额外配置即支持所需的键盘协议。

<a id="iterm2"></a>

## iTerm2

普通终端模式无需额外配置即可工作。

### 修复缓慢的全屏滚动

全屏模式下,Pi 占用视口,iTerm2 发送鼠标滚轮报告而不是滚动终端原生的回滚历史。快速触控板手势因此每次只能移动大约一行。

要改变这个行为:

1. 打开 **iTerm2 > Settings > Advanced**。
2. 搜索 **Trackpad scrolls fast?**。
3. 把它设为 **No**。

这是 iTerm2 全局的设置,也可能改变原生触控板滚动。底层行为跟踪在 [iTerm2 issue 9619](https://gitlab.com/gnachman/iterm2/-/work_items/9619)。

## Apple Terminal

可用时,Pi 启用增强按键报告。Terminal.app 仍为 `Shift+Enter` 发送普通 Return 或 `ESC` + Return 时,Pi 使用本地 macOS 修饰键兜底,把它当作 `Shift+Enter`。未按住 Shift 的 `ESC` + Return 仍是 `Alt+Enter`。

兜底只在 Pi 与 Terminal.app 运行于同一台 Mac 时有效。Pi 通过 SSH 运行在另一台机器上时,无法检查本地修饰键状态。

<a id="ghostty"></a>

## Ghostty

`Alt+Backspace` 不工作时,把这条映射加入 Ghostty 的配置:

```text
keybind = alt+backspace=text:\x1b\x7f
```

配置文件在 macOS 上是 `~/Library/Application Support/com.mitchellh.ghostty/config`,在 Linux 上是 `~/.config/ghostty/config`。

旧版 Claude Code 配置可能包含:

```text
keybind = shift+enter=text:\n
```

它发送原始换行符,Pi 无法把它与 `Ctrl+J` 区分开。如果添加它只是因为装过旧版 Claude Code,移除这条映射。Pi 已把 `Ctrl+J` 绑定为换行的替代键,所以这条映射看似有效,却让 Pi 和 tmux 收不到真正的 `Shift+Enter` 事件。

### 在全屏模式下打开链接

全屏模式下链接仍可点击,但 Pi 捕获鼠标输入时,Ghostty 不显示正常的悬停下划线或 URL 预览。macOS 上按住 `Shift+Command`,Linux 上按住 `Shift+Ctrl`,使用 Ghostty 的原生链接处理。

<a id="wezterm"></a>

## WezTerm

WezTerm 通常通过 xterm 扩展按键报告 `Shift+Enter`。要显式启用 Kitty 键盘协议,创建 `~/.wezterm.lua`:

```lua
local wezterm = require 'wezterm'
local config = wezterm.config_builder()
config.enable_kitty_keyboard = true
return config
```

### 在 macOS 上转发 Alt+Enter

macOS 上 WezTerm 默认把 `Option+Enter` 绑定到全屏。要把它用于 Pi 的跟进消息队列,在 `config.keys` 表中加入这一项:

```lua
{
  key = 'Enter',
  mods = 'ALT',
  action = wezterm.action.SendString('\x1b[13;3u'),
}
```

完整的最小配置为:

```lua
local wezterm = require 'wezterm'
local config = wezterm.config_builder()
config.keys = {
  {
    key = 'Enter',
    mods = 'ALT',
    action = wezterm.action.SendString('\x1b[13;3u'),
  },
}
return config
```

### 在 WSL 中定位 IME 候选窗口

WSL 中 CJK 输入法候选框不跟随 Pi 的文本光标时,显示硬件光标:

```bash
export PI_HARDWARE_CURSOR=1
pi
```

也可以在 Pi 设置中把 `showHardwareCursor` 设为 `true`。

<a id="alacritty"></a>

## Alacritty

Alacritty 通常能报告 `Shift+Enter`。macOS 上 `Option+Enter` 可能以普通 `Enter` 到达。把这段加入 `~/.config/alacritty/alacritty.toml`,把它转发给 Pi:

```toml
[[keyboard.bindings]]
key = "Enter"
mods = "Alt"
chars = "\u001b[13;3u"
```

更改文件后重启 Alacritty。

## VS Code 集成终端

VS Code 1.109.5 及更新版本默认在集成终端中启用 Kitty 键盘协议。

旧版本把 `Shift+Enter` 的终端绑定加入 `keybindings.json`:

```json
{
  "key": "shift+enter",
  "command": "workbench.action.terminal.sendSequence",
  "args": { "text": "\u001b[13;2u" },
  "when": "terminalFocus"
}
```

用户的 `keybindings.json` 文件通常位于:

- macOS: `~/Library/Application Support/Code/User/keybindings.json`
- Linux: `~/.config/Code/User/keybindings.json`
- Windows: `%APPDATA%\\Code\\User\\keybindings.json`

## Zed 集成终端

把这些绑定加入 Zed 的 `keymap.json`:

```json
{
  "context": "Terminal",
  "bindings": {
    "shift-enter": ["terminal::SendText", "\u001b[13;2u"],
    "ctrl--": ["terminal::SendText", "\u001b[45;5u"],
    "ctrl-alt-]": ["terminal::SendText", "\u001b[93;7u"]
  }
}
```

<a id="windows-terminal"></a>

## Windows Terminal

Windows Terminal 使用 Pi 在 Windows 和 WSL 上的快捷键默认值。完整列表见[键绑定](keybindings.md)。

### 转发 Shift+Enter

Pi 原生运行在 Windows 上时,会检查本地 Shift 键状态,在按住 Shift 期间把普通 Return 或 `ESC` + Return 当作 `Shift+Enter`。这个兜底在 WSL 或 SSH 下无效。`Shift+Enter` 仍然提交时,显式转发它。

用 `Ctrl+Shift+,` 或 **Settings > Open JSON file** 打开 Windows Terminal 的 `settings.json`。把这个对象加入其 `actions` 数组:

```json
{
  "command": { "action": "sendInput", "input": "\u001b[13;2u" },
  "keys": "shift+enter"
}
```

完全关闭并重新打开 Windows Terminal,然后验证 `Shift+Enter` 在 Pi 中插入新行。

### 用 Alt+Enter 发送跟进消息

Windows Terminal 默认把 `Alt+Enter` 绑定到全屏。因此 Pi 在 Windows 和 WSL 上用 `Ctrl+Q` 发送跟进消息。

要改用 `Alt+Enter`,配置 Windows Terminal 转发该键,并在 Pi 的 `keybindings.json` 中把 `app.message.followUp` 绑定到 `alt+enter`。见[分配键绑定](keybindings.md)。

## xfce4-terminal 和 Terminator

这些终端无法可靠地区分带修饰键的 Enter 与普通 `Enter`,`Ctrl+Enter` 或 `Shift+Enter` 等自定义绑定可能不起作用。

需要这些快捷键时,使用支持现代扩展按键的终端,如 Kitty、Ghostty、WezTerm、iTerm2、Windows Terminal,或兼容的 Alacritty 构建。

<a id="intellij-idea-integrated-terminal"></a>

## IntelliJ IDEA 集成终端

IntelliJ IDEA 内置终端无法可靠区分 `Shift+Enter` 与普通 `Enter`。用 `Ctrl+J` 换行,或在支持现代扩展按键的终端中运行 Pi。

IME 候选窗口不跟随文本光标时,显示硬件光标:

```bash
export PI_HARDWARE_CURSOR=1
pi
```

<a id="override-detected-capabilities"></a>

## 覆盖检测到的终端能力

Pi 自动检测 OSC 8 超链接、内联图片协议和真彩色支持。终端代理或多路复用器可能让检测结果不准确。

| 功能 | 环境变量 | 设置 |
|---|---|---|
| 超链接 | `PI_HYPERLINKS=1\|0\|auto` | `terminal.hyperlinks: true\|false\|"auto"` |
| 内联图片 | `PI_IMAGE_PROTOCOL=kitty\|iterm2\|none\|auto` | `terminal.images: "kitty"\|"iterm2"\|false\|"auto"` |
| 真彩色 | `PI_TRUE_COLOR=1\|0\|auto` | `terminal.trueColor: true\|false\|"auto"` |

设置优先于环境变量。未设置的值或 `auto` 保留自动检测。

GNU screen 只在 `~/.screenrc` 中设置 `truecolor on`(screen 4.7 及更新版本)时转发真彩色,因此 `TERM` 以 `screen` 开头时 Pi 使用 256 色。已启用它的话,设置 `PI_TRUE_COLOR=1`。

只强制完整终端链路支持的功能。不支持的转义序列可能破坏渲染。规范的值定义见[环境变量](environment-variables.md)和[设置](settings.md)。

<a id="recover-the-terminal-after-pi-was-killed"></a>

## Pi 被杀死后恢复终端

Pi 运行时开启按键、鼠标和粘贴报告,全屏模式下还启用备用屏幕,退出时再关闭它们。Pi 被杀死(`kill -9`、任务管理器、内存耗尽)时,这些保持在开启状态,shell 会把报告打进提示符。

真正的解决办法是找到杀死 Pi 的东西并阻止它。在终端里找 `JavaScript heap out of memory`,或找出结束进程的脚本或 IDE,把发现[开成 issue](https://github.com/earendil-works/pi/issues)。

要重置终端,在受影响的面板中运行这条命令。重新启动再退出 Pi 是不够的。

bash 或 zsh:

```bash
printf '\e[<16u\e[=0;1u\e[>4;0m\e[?2004;1000;1002;1003;1004;1006l\e[?7;25h'
```

PowerShell:

```powershell
$e = [char]27; [Console]::Write("$e[<16u$e[=0;1u$e[>4;0m$e[?2004;1000;1002;1003;1004;1006l$e[?7;25h")
```

提示符仍显示 Pi 最后一屏时,再运行 `printf '\e[?1049l'` 或 `[Console]::Write("$([char]27)[?1049l")`。仅在必要时:否则会弄乱 shell 的行编辑器。

面板里无法打字时,在另一个标签启动 Pi 并对它说:"用终端配置文档里的重置序列重置我的另一个终端标签"。然后在修好的标签中按 `Ctrl+C` 清行。

## 程序状态

Pi 通过[程序状态协议(OSC 7501)](https://www.superlogical.com/rex/docs/build/program-status)报告自身状态,终端和代理仪表盘因此能显示它是在工作、等你、已完成还是失败:

| 状态 | 何时 |
|---|---|
| `working` | 代理运行或压缩进行中。消息为会话名。 |
| `blocked` | 扩展对话框或登录在等你。消息为对话框标题。 |
| `done` | 运行完成。消息为会话名。 |
| `error` | 运行以不重试的错误结束。消息为错误的第一行。 |
| `idle` | Pi 已启动,或你取消了运行。 |

报告从不包含提示词或模型输出。Pi 只在终端应答协议的支持查询后才发送它们;tmux 和 screen 不转发。设置 `PI_PROGRAM_STATUS=1` 可不询问直接发送,`PI_PROGRAM_STATUS=0` 关闭它们。

## 程序恢复

Pi 通过[程序恢复协议(OSC 7577)](https://www.superlogical.com/rex/docs/build/program-resume)告诉终端重启后如何找回会话。支持它的终端在环境中设置 `OSC7577_TOKEN`;Pi 只在它已设置时报告。

这条命令包含恢复会话所需的一切,因为终端在没有 Pi 环境的情况下运行它:会话 ID(或从会话目录之外打开的会话的文件路径)、这两个文件夹不是默认值时的 `--agent-dir` 和 `--session-dir`,以及启动 Pi 时所用的限制和资源标志(按输入原样:工具、扩展、技能、提示模板、主题、上下文文件、系统提示词、项目信任、`--models`)。例如 `pi --session <id> -t read,grep`。终端在会话的目录中运行它。其他标志被省略,因为会话保留其模型、思考等级和名称。你退出时 Pi 打印的命令相同,只是没有重复的标志。

你在启动、恢复或分叉会话时,Pi 更新这条命令;新会话有第一条消息时也会更新。新会话还没有消息时、你退出时(`Ctrl+D`、连按两次 `Ctrl+C`、`/quit`)、以及(若 Pi 带标志启动)从其他目录打开会话时——标志中的相对路径会指向别处——Pi 移除这条命令。终端关闭或重启并结束 Pi 时,Pi 保留这条命令,让终端能恢复它。

终端只在某条规则信任命令时才恢复它。带 `flags` 表的 Rex 规则对 Pi 还不工作(Node 会覆盖 Rex 用来比对的命令行),所以按你使用的每种标志组合各加一条规则,标志按输入顺序排列。在 Rex 的 `init.lua` 中:

```lua
-- One rule per command: the words after `pi`, as Pi reports them.
local function trust_pi(name, ...)
	rex.set("resume.trust.pi_" .. name, { command = { "pi", ... } })
end

local id = rex.match.uuid
trust_pi("plain", "--session", id)
trust_pi("readonly", "--session", id, "-t", "read,grep,find,ls")
trust_pi("readonly_noext", "--session", id, "-t", "read,grep,find,ls", "--no-extensions")
-- A separate profile set with PI_CODING_AGENT_DIR and PI_CODING_AGENT_SESSION_DIR: absolute paths, before --session
trust_pi("work", "--agent-dir", "/home/you/.pi/work/agent", "--session-dir", "/home/you/.pi/work/agent/sessions", "--session", id)
```

以规则未列出的标志组合启动的 Pi,恢复回来得到的是普通 shell,而不是少了标志的 Pi。

Pi 启动时从自己的环境中移除 `OSC7577_TOKEN`,因此它启动的 shell、编辑器和扩展进程无法替换其命令或注册各自的命令。终端是否以及何时恢复命令,由终端决定。