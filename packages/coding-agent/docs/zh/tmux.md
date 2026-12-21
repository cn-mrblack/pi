# 在 tmux 中运行 Pi

Pi 可以在 tmux 中工作,但 tmux 可能把 `Shift+Enter`、`Ctrl+Enter` 和普通 `Enter` 报告为同一个键。启用扩展按键,让 Pi 能区分它们。

## 检查 tmux 版本

```bash
tmux -V
```

tmux 3.5 及更新版本使用下面推荐的 CSI-u 配置。tmux 3.2 到 3.4 使用旧版本的配置。

## 在 tmux 3.5 及更新版本中启用扩展按键

把这几行加入 `~/.tmux.conf`:

```tmux
set -g extended-keys on
set -g extended-keys-format csi-u
```

终端不直接提供 Kitty 键盘协议时,Pi 会请求扩展按键报告。CSI-u 是通过 tmux 转发带修饰键的按键最可靠的格式。

## 重启 tmux

配置作用于 tmux 服务器。要保证它生效,关闭你的 tmux 会话并启动新服务器。

选择从命令行停止服务器时,先保存工作。这条命令会终止该服务器管理的每个会话:

```bash
tmux kill-server
tmux
```

## 验证带修饰键的按键

在新的 tmux 会话中启动 Pi,检查:

1. `Shift+Enter` 在编辑器中插入新行。
2. `Enter` 提交提示词。
3. macOS 和 Linux 上 `Alt+Enter` 排队跟进消息。Windows 和 WSL 默认用 `Ctrl+Q`。

这些键仍表现为普通 `Enter` 时,确认 tmux 之外的终端能报告带修饰键的按键。见[终端配置](terminal-setup.md)。

## 使用 tmux 3.2 到 3.4

这些版本支持扩展按键,但不支持 `extended-keys-format csi-u`。只加:

```tmux
set -g extended-keys on
```

Pi 支持这些版本使用的 xterm `modifyOtherKeys` 格式。重启 tmux 并重复验证步骤。

更旧的版本,升级 tmux,或在 tmux 外使用 Pi,不要依赖带修饰键的 Enter 快捷键。

## 已知问题

| 问题 | 影响 | 解决办法 |
|---|---|---|
| 启动时编辑器中出现 `c0c/0c0c/0c0c` 之类的文本([tmux#4749](https://github.com/tmux/tmux/issues/4749)) | tmux 3.6 | 升级 tmux。更改 Pi 主题无效。 |