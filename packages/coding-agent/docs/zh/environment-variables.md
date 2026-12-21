# 环境变量

Pi 在三个方面使用环境变量:

- `PI_OFFLINE` 等变量用于配置 Pi 进程。
- Pi 设置进程标记,让子进程能识别出启动它的是 Pi 代理。
- LLM 可调用的 shell 工具运行的命令会收到描述当前会话的 `PI_*` 变量。

提供商 API key 变量在[提供商](providers.md)中单独说明。

## 进程标记

CLI 和 RPC 入口设置两个进程标记:

- `AI_AGENT=pi` 是通用标记,让工具链能识别出启动进程的代理是 Pi。
- `PI_CODING_AGENT=true` 是 Pi 专属标记,让子进程检测到自己在 Pi 内运行。

子进程继承这两个标记。它们不区分会话;通过 SDK 嵌入 Pi 时也不会自动设置。

## Shell 工具的会话环境

`bash` 和 `powershell` 工具运行的命令会收到当前 Pi 会话的状态:

| 变量 | 说明 |
|----------|-------------|
| `PI_SESSION_ID` | 当前会话 ID |
| `PI_SESSION_FILE` | 当前会话 JSONL 文件的绝对路径;临时会话未设置 |
| `PI_PROVIDER` | 当前选中的模型提供商 |
|`PI_MODEL` | 当前选中的模型 ID |
| `PI_REASONING_LEVEL` | 当前生效的思考等级:`off`、`minimal`、`low`、`medium`、`high`、`xhigh` 或 `max` |

这些值在每条命令启动时解析。因此切换模型或更改思考等级会影响下一条 shell 命令,无需重启 Pi。`PI_PROVIDER` 和 `PI_MODEL` 标识选中的 Pi 模型,而不是路由器内部可能选择的其它上游模型。

被问到正在运行哪个模型或提供商时,检查这些变量,不要从系统提示词推断:

```bash
printf '%s/%s\n' "$PI_PROVIDER" "$PI_MODEL"
printf 'reasoning=%s session=%s\n' "$PI_REASONING_LEVEL" "$PI_SESSION_ID"
```

会话是持久化的时候,可以直接查看会话文件:

```bash
if [ -n "$PI_SESSION_FILE" ]; then
  tail -n 1 "$PI_SESSION_FILE"
fi
```

这些变量注入 LLM 可调用的 `bash` 和 `powershell` 工具,不会注入用户输入的 `!` 或 `!!` 命令。

### 自定义 shell 工具

用 `createBashTool()` 或 `createPowerShellTool()` 创建的工具注册到 Pi 时,默认暴露会话环境。注入发生在 `spawnHook` 之前,所以钩子在 `ctx.env` 里就能收到这些变量:

```typescript
const bashTool = createBashTool(cwd, {
  spawnHook: (ctx) => ({
    ...ctx,
    env: { ...ctx.env, CI: "1" },
  }),
});
```

独立于 spawn 钩子关闭会话元数据:

```typescript
const powershellTool = createPowerShellTool(cwd, {
  exposeSessionEnvironment: false,
  spawnHook: (ctx) => ctx,
});
```

关闭后,Pi 会移除这些变量的继承值,避免嵌套的 Pi 进程暴露过期的父会话元数据。

## Pi 进程配置

这些变量由 Pi 自身读取:

| 变量 | 说明 |
|----------|-------------|
| `PI_CODING_AGENT_DIR` | 覆盖配置目录;默认 `~/.pi/agent`;会被 `--agent-dir` 覆盖 |
| `PI_CODING_AGENT_SESSION_DIR` | 覆盖会话存储目录;会被 `--session-dir` 覆盖 |
| `PI_PACKAGE_DIR` | 覆盖包目录,适用于 Nix/Guix store 路径 |
| `PI_OFFLINE` | 禁用启动时对 `pi.dev` 的自动网络请求,包括最新版本检查和模型目录刷新 |
| `PI_SKIP_VERSION_CHECK` | 禁用交互启动时的 `pi.dev` 最新版本检查(不停止模型目录刷新) |
| `PI_SELF_UPDATE_COMMAND` | `pi update` 用来更新 Pi 自身的命令:按空白拆分,支持 `{packageName}`、`{version}`、`{installSpec}` 占位符。优先于 `selfUpdateCommand` 设置。见[自定义更新命令](cli.md) |
| `PI_CODEMODE_MAX_WORKERS` | 进程内所有会话同时存活的 codemode worker 上限;默认 `2`。每个 worker 的脚本最多用 256 MB。一个进程运行多个会话(如进程内子代理)时可调高。超出的脚本等待空闲 worker。见 [Codemode](codemode.md) |
| `PI_CACHE_RETENTION` | 设为 `long` 时在支持的提供商上延长提示词缓存 |
| `PI_SHARE_VIEWER_URL` | 覆盖 `/share` 使用的基础 URL |
| `PI_RADIUS_GATEWAY` | 覆盖 `/bug` 上传使用的 Radius 网关源站 |
| `PI_CLEAR_ON_SHRINK` | 设为 `1` 时在渲染内容变短后清除空行;`terminal.clearOnShrink` 设置优先。见[设置](settings.md) |
| `PI_HARDWARE_CURSOR` | 设为 `1` 显示硬件光标;见[终端配置](terminal-setup.md) |
| `PI_CLIPBOARD_OSC52` | 设为 `1` 时在写入本地剪贴板之后,还用 OSC 52 把复制的文本发给终端(Pi 在 SSH 下的做法)。远程客户端不带 SSH 变量连到 Pi 时使用,比如从其它机器 attach 的复用器或远程 IDE 守护进程 |
| `PI_HYPERLINKS` | 用 `1`、`0` 或 `auto` 覆盖 OSC 8 超链接检测 |
| `PI_PROGRAM_STATUS` | 覆盖 OSC 7501 程序状态检测:`1` 总是上报,`0` 从不上报;其它情况 Pi 只在终端确认支持后上报。见[终端配置](terminal-setup.md) |
| `OSC7577_TOKEN` | 由支持 OSC 7577 程序恢复的终端设置,不是你设置的。Pi 用它报告如何恢复会话,并从它启动的每个进程的环境中移除该变量。见[终端配置](terminal-setup.md) |
| `PI_IMAGE_PROTOCOL` | 用 `kitty`、`iterm2`、`none` 或 `auto` 覆盖内联图片检测 |
| `PI_TRUE_COLOR` | 用 `1`、`0` 或 `auto` 覆盖真彩检测 |
| `PI_TUI_ESC_TIMEOUT` | 单独的 ESC 之后等待多久再当作 Escape,单位毫秒;SSH 下默认 `100`,其它情况 `10`。Alt 键输入被误读为 Escape 时调大 |
| `VISUAL`、`EDITOR` | 未设置 `externalEditor` 时的外部编辑器回退 |
| `HTTP_PROXY`、`HTTPS_PROXY` | 代理对外的 HTTP 请求 |

提供商凭据(如 `ANTHROPIC_API_KEY`、`OPENAI_API_KEY`)和提供商专属配置列在[提供商](providers.md)中。