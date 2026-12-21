# 在 Android 上用 Termux 运行 Pi

Pi 通过 [Termux](https://termux.dev/)(终端模拟器和 Linux 环境)在 Android 上运行。支持文本输入、文件工具和 shell 命令。借助 Termux:API,Pi 可以通过 Android 剪贴板复制和粘贴文本。不支持粘贴剪贴板图片。

## 开始之前

从 [GitHub 或 F-Droid](https://github.com/termux/termux-app#installation)安装 Termux。不要用已弃用的 Google Play 版本。

[Termux:API](https://github.com/termux/termux-api#installation)是可选的。只有想让 Pi 复制或粘贴 Android 剪贴板文本,或 shell 命令需要 Android 设备 API 时才安装它。

## 安装 Pi

1. 更新 Termux 软件包:

   ```bash
   pkg update && pkg upgrade
   ```

2. 安装 Node.js 和 Git:

   ```bash
   pkg install nodejs git
   ```

3. 安装 Pi:

   ```bash
   npm install -g --ignore-scripts @earendil-works/pi-coding-agent
   ```

4. 验证安装:

   ```bash
   pi --version
   ```

5. 打开要工作的文件夹并启动 Pi:

   ```bash
   cd /path/to/working-folder
   pi
   ```

接着按主[快速上手](quickstart.md)连接模型并运行你的第一个任务。

## 访问 Android 共享存储

授予权限之前,Termux 无法访问 Android 共享存储。运行一次:

```bash
termux-setup-storage
```

批准后,Android 共享存储在 `/storage/emulated/0` 下可用,也可通过 Termux 在 `~/storage/` 下创建的链接访问。

只有在 Pi 应该能访问这些文件时才授予此权限。Termux 中运行的命令和工具使用与 Termux 进程相同的存储权限。

## 使用剪贴板命令

Pi 用 `termux-clipboard-set` 复制文本,用 `termux-clipboard-get` 支持剪贴板粘贴快捷键。shell 命令可以直接使用这两个命令。安装 Termux:API 应用及其命令行包:

```bash
pkg install termux-api
```

验证集成:

```bash
printf 'Pi clipboard test' | termux-clipboard-set
termux-clipboard-get
```

第二条命令应打印 `Pi clipboard test`。

Termux 剪贴板 API 只支持文本。Pi 的剪贴板粘贴快捷键把该文本插入编辑器,但无法附加剪贴板图片。

## 添加 Termux 专属指令

Pi 能检测到自己运行在 Termux 中,但无法推断你希望它如何与 Android 交互。只把与你的工作相关的环境细节加入 `~/.pi/agent/AGENTS.md`:

````markdown
# Termux environment

- Pi runs in Termux on Android.
- Shared Android storage is under `/storage/emulated/0`.
- Open URLs with `termux-open-url "https://example.com"`.
- Open files with `termux-open <path>`.
- Do not access shared storage unless the task requires it.
````

会话中更改该文件后运行 `/reload`。

## 排查问题

### 剪贴板集成失败

确认两个组件都已安装:

1. 与 Termux 同来源安装的 Termux:API Android 应用
2. `termux-api` 命令行包

然后在 Pi 外运行上面的剪贴板验证命令。在那里也失败时,先修好 Termux:API 的安装,再重试 Pi 的复制命令。

### 共享存储报告权限被拒

运行 `termux-setup-storage`,批准 Android 权限请求,再重试 `~/storage/` 或 `/storage/emulated/0` 下的路径。

### 安装后找不到 Pi

打开一个新的 Termux shell 并运行:

```bash
npm prefix -g
command -v pi
```

确认全局 npm 二进制目录在 `PATH` 上;包缺失时重新安装 Pi。