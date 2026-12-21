# 快速上手

Pi 在你的终端里运行,处理你机器上的文件。要使用它,你需要通过受支持的提供商访问一个模型:可以是订阅、API key 或本地模型。

原生 Windows 安装见 [Windows 安装](windows.md),Android 见 [Termux 安装](termux.md)。

## 1. 安装 Pi

在 macOS、Linux 或 Windows 上用安装脚本安装 Pi:

```bash tab="macOS / Linux"
curl -fsSL https://pi.dev/install.sh | sh
```

```powershell tab="Windows"
powershell -c "irm https://pi.dev/install.ps1 | iex"
```

两个安装脚本都会固定所有依赖,并可用 `pi update` 更新 Pi。也可以从 npm 安装 Pi,它不会固定传递依赖。这需要 Node.js 22.19 或更新版本:

```bash
npm install -g --ignore-scripts @earendil-works/pi-coding-agent
```

普通的 npm 安装不需要依赖的生命周期脚本。

在 macOS 或 Linux 上用 Nix 时,从 Pi 的 flake 安装最新版本。Nix 会从源码构建 Pi:

```bash
nix profile add github:earendil-works/pi/stable
```

较旧的 Nix 版本改用 `nix profile install`。用 `nix profile upgrade pi` 更新;`pi update` 无法更新 Nix 安装。要固定某个版本,使用类似 `github:earendil-works/pi/v1.0.0` 的标签。

验证安装:

```bash
pi --version
```

## 2. 启动 Pi

切换到想让 Pi 工作的文件夹,然后启动:

```bash
cd /path/to/folder
pi
```

工作文件夹帮助 Pi 发现相关文件、指令和配置。Pi 也用它给保存的会话分组。

<p align="center"><img src="../images/interactive-mode.png" alt="在终端中运行的 Pi:对话、输入编辑器和状态底栏" width="750"></p>

界面显示你的对话、用于提示词和命令的编辑器,以及带当前文件夹、模型和会话状态的底栏。见[在终端中使用 Pi](usage.md),了解如何添加文件、运行命令、指导正在进行的工作和管理结果。

## 3. 选择模型

**模型**生成 Pi 的回复;**提供商**是 Pi 用来访问该模型的服务或账户。

在 Pi 中运行:

```text
/login
```

选择一个提供商,然后按提示使用订阅或存储 API key。之后如果想换一个可用模型,运行 `/model`。

支持的提供商、环境变量认证、本地模型和自定义端点见[选择模型和提供商](models.md)。

## 4. 给 Pi 一个任务

Pi 会显示它执行的每次文件读取、搜索、命令和编辑,但不会在每次工具调用前都询问你。

输入一个贴合你工作的任务,例如:

```text
总结 @meeting-notes.md,把行动项保存到 action-items.md。
```

```text
解释这个仓库的结构,以及如何运行它的检查。
```

```text
对比 @previous.csv 和 @current.csv,总结重要的变化。
```

在编辑器中输入 `@` 可以搜索文件,不必输入完整路径。Pi 完成后,查看它的回复和被改动的文件。重要的工作请用版本控制或备份做好保障。不受信任或无人值守的工作,用容器或其他沙箱。见[安全](security.md)。

## 稍后继续

Pi 会自动保存会话。退出 Pi 后,为同一工作目录恢复最近的会话:

```bash
pi --continue
```

用 `/resume` 选择其他已保存的会话。会话命名、分叉、压缩、导出和分享见[继续或分叉会话](sessions.md)。

## 后续步骤

- [交互式使用 Pi](usage.md):了解输入、命令、快捷键和排队消息。
- [添加指令](configuration.md):Pi 在某个文件夹工作时始终遵循的指令。
- [选择模型和提供商](models.md)。

### 选择如何定制 Pi

从满足需要的最小机制开始:

| 需要 | 从哪入手 |
|---|---|
| 给某个文件夹的 Pi 持久指令 | [`AGENTS.md`](configuration.md) |
| 复用 `/` 菜单里的提示词 | [提示模板](prompt-templates.md) |
| 添加任务专属指令和配套文件 | [技能](skills.md) |
| 添加可执行工具、命令或事件处理器 | [扩展](extensions.md) |
| 构建自定义终端组件 | [终端 UI](tui.md) |
| 连接不受支持的模型服务 | [自定义提供商](custom-provider.md) |
| 安装或分发多个资源 | [Pi 包](packages.md) |

## 卸载 Pi

用 npm 安装的 Pi,运行:

```bash
npm uninstall -g @earendil-works/pi-coding-agent
```

用安装脚本安装的,再运行一次并选择 **Uninstall Pi**:

```bash
curl -fsSL https://pi.dev/install.sh | sh
```

用 Nix 安装的,运行:

```bash
nix profile remove pi
```

以上方式都不会删除 `~/.pi/agent/` 中的配置、凭据、会话或已安装的 Pi 包。