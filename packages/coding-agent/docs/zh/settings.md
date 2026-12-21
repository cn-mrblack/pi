# 设置参考

本参考列出可配置的用户设置及其类型、默认值和用途。项目设置覆盖 agent 目录的设置。资源列表会合并。文件位置和信任行为见[配置](configuration.md)。

在 `settings.json` 中加入 `"$schema": "https://pi.dev/schemas/settings.schema.json"`,获得编辑器的校验和补全。

## 模型与思考

<a id="model-cycling"></a>

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `defaultProvider` | string | 自动 | 启动时的 AI 提供商。 |
| `defaultModel` | string | 自动 | 启动时的模型 ID。 |
| `defaultThinkingLevel` | `"off" \| "minimal" \| "low" \| "medium" \| "high" \| "xhigh" \| "max"` | `"medium"` | 启动时的思考等级。 |
| `modelThinkingLevels` | object | 无 | 以精确的 `provider/modelId` 为键的每模型启动思考等级。 |
| `thinkingBudgets` | object | 内置预算 | `minimal`、`low`、`medium` 和 `high` 思考等级的 token 预算。 |
| `enabledModels` | `string[]` | 所有可用模型 | 用于启动选择和模型循环的模型模式。格式与 `--models` 相同。 |
| `hideThinkingBlock` | boolean | `false` | 在对话记录中隐藏思考块。 |
| `notices.cacheMisses` | boolean | `false` | 当一次回复重新计费了相当一部分提示词缓存时显示通知,例如切换模型或空闲一段时间后。 |
| `notices.cacheWarming` | boolean | `false` | 显示缓存预热请求的成本。 |
| `notices.compactionCosts` | boolean | `false` | 显示压缩和分支总结的成本。 |
| `notices.reasoningDrops` | boolean | `false` | 当提供商丢弃请求中的推理项时显示通知,例如前缀不匹配后 OpenAI 的推理项,或恢复期间 Anthropic 的思考块。 |
| `cacheWarming` | `"off" \| "streaming" \| "idle"` | `"idle"` | 在运行期间保持符合条件的提供商提示词缓存的热度;`"idle"` 时还在两次运行之间最多保温 30 分钟。`"streaming"` 只在运行期间预热。仅全局设置。 |

只有当模型声明了缓存生命周期,且 Pi 估计避免的缓存未命中成本至少为 $0.05 时,缓存预热才会运行。刷新用量计入会话总量,但不进入模型上下文。`/session` 显示下一次决定;扩展可以用 `cache_warming_decision` 覆盖它。见[提示词缓存生命周期](models.md)。

模型选择和思考控制见[选择模型](models.md)。

## 交互

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `steeringMode` | `"all" \| "one-at-a-time"` | `"one-at-a-time"` | 排队的引导消息如何发送。 |
| `followUpMode` | `"all" \| "one-at-a-time"` | `"one-at-a-time"` | 排队的跟进消息如何发送。 |
| `externalEditor` | string | `$VISUAL`、`$EDITOR`,然后是平台默认值 | 外部编辑器键绑定打开的命令。 |
| `doubleEscapeAction` | `"tree" \| "fork" \| "none"` | `"tree"` | 编辑器为空时连按两次 Escape 的动作。 |
| `treeFilterMode` | `"default" \| "no-tools" \| "user-only" \| "labeled-only" \| "all"` | `"default"` | `/tree` 使用的初始过滤器。 |
| `defaultProjectTrust` | `"ask" \| "always" \| "never"` | `"ask"` | 项目信任的兜底行为。**只能在 agent 目录设置中设置。** |

## 工具

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `defaultTools` | `string[]` | `read`, `bash`, `edit`, `write` | 启动时启用的工具。不带符号的名称替换默认值;`+name` 添加工具,`-name` 移除一个。空数组禁用所有内置工具,但不影响扩展或 SDK 工具。 |
| `codemode.mode` | `"on"` \| `"only"` | `"on"` | `codemode` 工具激活期间如何呈现工具。`on`:已声明的工具获得一段说明(如何从脚本调用它们)并附在其描述后,`codemode` 提示词段落只列出未声明的工具。`only`:该段落还会列出激活的内置和扩展工具及其声明,并把它们对模型隐藏,模型只能通过 `codemode` 使用它们。 |
| `codemode.inlineBudget` | number | `0` | `codemode` 提示词段落可用于工具声明的估计 token 数(字符数 / 4)。放不下的工具只列出名称或所在命名空间,脚本用 `api()` 查找它们的 API。 |

可用的内置工具是 `read`、`bash`、`powershell`、`edit`、`write`、`grep`、`find` 和 `ls`。`defaultTools` 还可以指定 `codemode` 和 `tool_search`(由内置扩展以停用状态注册),以及其他以停用状态注册的扩展工具。

只含 `+name` 和 `-name` 条目的列表修改继承的选择,而不是替换它。例如,这在默认工具之外启用 `codemode`:

```json
{
  "defaultTools": ["+codemode"]
}
```

这把 `bash` 替换为 `powershell` 并启用 `grep`:`["-bash", "+powershell", "+grep"]`。项目设置在用户设置之上生效:只含 `+name`/`-name` 条目的项目列表修改用户的选择,含普通名称的项目列表则替换它。同一个列表中,普通名称先构成选择,随后按顺序应用 `+name` 和 `-name`。

`/reload` 启用新加入 `defaultTools` 的工具。它不禁用从中移除的工具,也不会重新启用你关掉的未变动工具。普通名称的 `--tools`、`--no-tools` 和 `--no-builtin-tools` 覆盖 `defaultTools`,重载后同样如此。

CLI 工具选项对单次调用覆盖此设置。只含 `+name`/`-name` 条目的 `--tools` 则修改解析后的 `defaultTools` 选择,例如 `pi --tools +codemode`。在 `/reload` 时,这些条目也作用于重载后的设置,所以用 `-name` 移除的工具保持移除。见[命令行参考](cli.md)。

## 会话与上下文

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `sessionDir` | string | agent 会话目录 | 会话存储目录。相对路径从工作目录解析。`PI_CODING_AGENT_SESSION_DIR` 和 `--session-dir` 覆盖此设置。 |
| `sessionShareDestination` | `"auto" \| "gist" \| "radius"` | `"auto"` | `/share` 使用的去向。`auto` 在已认证时用 Radius,否则创建 GitHub gist。`gist` 始终使用 gist。`radius` 需要 Radius 认证,绝不回退到 gist。 |

### 压缩

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `compaction.enabled` | boolean | `true` | 启用自动压缩。 |
| `compaction.reserveTokens` | number | `16384` | 空闲上下文 token 低于此值时,自动压缩开始。 |
| `compaction.keepRecentTokens` | number | `20000` | 保留而不做总结的最近 token 数。 |
| `compaction.modelOverrides` | object | 无 | 以精确的 `provider/modelId` 为键的每模型 token 设置。 |

<a id="per-model-compaction-overrides"></a>

压缩的 token 值必须是非负安全整数。每个值独立解析:先查匹配的模型覆盖,再查普通的压缩设置,最后是内置默认值。项目和用户对象在按模型查找之前合并。

触发、总结和校验行为见[压缩参考](compaction.md)。

### 分支总结

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `branchSummary.reserveTokens` | number | `16384` | 总结分支历史时预留的 token 数。 |
| `branchSummary.skipPrompt` | boolean | `false` | 跳过分支总结的提示,默认不生成总结。 |

## 终端与显示

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `theme` | string | `"system"` | 内置或自定义主题名。`system` 从终端主题派生颜色。 |
| `quietStartup` | boolean \| `"header"` | `false` | `true` 隐藏启动头和已加载资源列表。`"header"` 保留启动头(版本和按键提示),但隐藏模型范围行和已加载资源列表。 |
| `tuiMode` | `"regular" \| "fullscreen"` | `"fullscreen"` | 交互终端界面模式。 |
| `fullscreenExitOutput` | `"transcript" \| "resume-hint"` | `"transcript"` | 退出全屏模式时打印的输出。 |
| `fullscreenScrollbar` | `"auto" \| "always" \| "hidden"` | `"auto"` | 全屏对话记录滚动条行为。 |
| `fullscreenCopyOnSelect` | boolean | `true` | 全屏模式下自动复制选中的文本。 |
| `fullscreenWheelScrollLines` | `"auto"` \| number | `"auto"` | 全屏模式下每个鼠标滚轮事件移动的行数,1 到 100。`"auto"` 在本地 macOS 终端(已对滚轮和触控板输入加速)中每个事件移动一行;在其他环境和 SSH 下,它把快速滚动加速为每事件最多 6 行。Alt+滚轮移动五倍距离。 |
| `editorPaddingX` | number | `0` | 编辑器的水平内边距,0 到 3 个字符格。 |
| `outputPad` | `0 \| 1` | `1` | 消息、工具输出、`!` 命令输出和总结块的对话记录水平内边距。 |
| `autocompleteMaxVisible` | number | `5` | 可见的补全条目数,3 到 20。 |
| `showHardwareCursor` | boolean | `false` | 使用终端光标而非 Pi 绘制的光标。Pi 仍会为输入法定位它。 |
| `terminal.showImages` | boolean | `true` | 终端支持时显示内联图片。 |
| `terminal.imageWidthCells` | number | `60` | 首选的内联图片宽度(终端格数)。 |
| `terminal.clearOnShrink` | boolean | `false` | 渲染内容缩小时清掉空行。未设置时,`PI_CLEAR_ON_SHRINK=1` 可启用它。 |
| `terminal.showTerminalProgress` | boolean | `false` | 在终端标签中显示 OSC 9;4 进度。 |
| `terminal.hyperlinks` | `boolean \| "auto"` | `"auto"` | 覆盖 OSC 8 超链接检测。 |
| `terminal.images` | `"kitty" \| "iterm2" \| "auto" \| false` | `"auto"` | 覆盖内联图片协议检测。 |
| `terminal.trueColor` | `boolean \| "auto"` | `"auto"` | 覆盖真彩色检测。 |
| `images.autoResize` | boolean | `true` | 把图片缩放到最多 2000×2000 像素再发给模型。 |
| `images.blockImages` | boolean | `false` | 阻止图片被发送给模型。 |
| `markdown.codeBlockIndent` | string | `"  "` | 渲染代码块缩进使用的前缀。 |
| `markdown.mermaid` | `"off" \| "final" \| "streaming"` | `"streaming"` | Mermaid 渲染模式。 |
| `markdown.showLinkUrls` | boolean | `false` | 在链接文本后打印链接目标,即使终端让链接可点击时也如此。 |

格式和平台细节见[主题](themes.md)和[终端配置](terminal-setup.md)。

## 网络与重试

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `transport` | `"auto" \| "sse" \| "websocket" \| "websocket-cached"` | `"auto"` | 支持多种传输的 AI 提供商的首选传输方式。 |
| `httpProxy` | string | 无 | 作为 `HTTP_PROXY` 和 `HTTPS_PROXY` 应用于 Pi 管理的 HTTP 客户端的代理 URL。**只能在 agent 目录设置中设置。** |
| `httpIdleTimeoutMs` | number \| `"disabled"` | `300000` | HTTP 头和 body 的空闲超时(毫秒)。设为 `0` 或 `"disabled"` 禁用。 |
| `websocketConnectTimeoutMs` | number \| `"disabled"` | `15000` | WebSocket 连接超时(毫秒)。设为 `0` 或 `"disabled"` 禁用。 |
| `retry.enabled` | boolean | `true` | 对瞬时故障启用 agent 级自动重试。 |
| `retry.maxRetries` | number | `3` | 最大 agent 级重试次数。 |
| `retry.baseDelayMs` | number | `2000` | 指数退避的初始延迟(毫秒)。 |
| `retry.maxAgentDelayMs` | number | `60000` | agent 级重试的最大延迟(毫秒)。 |
| `retry.provider.timeoutMs` | number | `httpIdleTimeoutMs` | 提供商请求超时(毫秒)。 |
| `retry.provider.maxRetries` | number | `0` | 提供商级重试次数。 |
| `retry.provider.maxRetryDelayMs` | number | `60000` | 服务器要求延迟的上限(毫秒)。设为 `0` 取消限制。 |

除非确实需要提供商级重试,否则保持 `retry.provider.maxRetries` 为 `0`。提供商重试会推迟 Pi 自行处理配额和用量限制错误。

## Shell

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `shellPath` | string | 平台默认值 | 自定义 shell 可执行文件路径。支持开头的 `~`。 |
| `shellCommandPrefix` | string | 无 | 加在每条 shell 命令前的前缀。 |
| `npmCommand` | `string[]` | `npm` | 用于 npm 包查找和安装的命令及参数。 |
| `selfUpdateCommand` | `string[]` | 无 | `pi update` 用于更新 Pi 自身的命令及参数,支持 `{packageName}`、`{version}` 和 `{installSpec}` 占位符。`PI_SELF_UPDATE_COMMAND` 优先。**只能在 agent 目录设置中设置。**见[自定义更新命令](cli.md)。 |

shell 配置见 [Shell 别名](shell-aliases.md),包管理器行为见 [Pi 包](packages.md)。

## 资源

用户设置中的资源路径从 agent 目录解析。项目设置中的路径从项目的 `.pi` 目录解析。支持绝对路径和 `~`。

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `packages` | array | `[]` | npm、git 或本地 Pi 包来源。见 [Pi 包](packages.md)。 |
| `extensions` | `string[]` | `[]` | 扩展文件或目录。 |
| `skills` | `string[]` | `[]` | 技能文件或目录。 |
| `prompts` | `string[]` | `[]` | 提示模板文件或目录。 |
| `themes` | `string[]` | `[]` | 主题文件或目录。 |
| `enableSkillCommands` | boolean | `true` | 把技能注册为 `/skill:name` 命令。 |

资源数组支持用 `!pattern` 做 glob 排除、用 `+path` 精确包含、用 `-path` 精确排除。用户级和项目设置中都列出的资源,Pi 都会加载。

内置扩展在 `extensions` 中名为 `builtin:mcp`、`builtin:llama.cpp`、`builtin:codemode` 和 `builtin:tool-search`。它们默认加载;`-builtin:mcp` 禁用其中一个。项目设置中的 `+builtin:<name>` 或 `-builtin:<name>` 条目覆盖用户设置。`pi config` 在 Built-in 下列出它们。`--no-extensions` 也会禁用它们,`-e builtin:<name>` 则显式加载一个。

## 更新与警告

| 设置 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `collapseChangelog` | boolean | `false` | 更新后显示精简的更新日志。也把扩展包的更新日志压缩为每包一行。 |
| `enableAnalytics` | boolean | `false` | 选择加入分析数据共享。目前仅供实验性的首次启动设置使用。 |
| `warnings.anthropicExtraUsage` | boolean | `true` | Anthropic 订阅认证可能用到付费的额外用量时发出警告。 |