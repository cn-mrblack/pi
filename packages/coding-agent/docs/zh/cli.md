<a id="cli-and-modes-reference"></a>

# 命令行参考

本页记录 Pi 内置的命令行命令和选项。运行 `pi --help` 或在某个命令后加 `--help`,查看你安装版本的准确接口。顶层帮助还包含已加载扩展注册的选项。

```sh
pi [options] [--] [@files...] [messages...]
pi install <source> [options]
pi remove <source> [options]
pi uninstall <source> [options]
pi update [target] [options]
pi list
pi config [options]
pi auth login <provider> [--api-key] [--no-browser]
pi auth logout <provider>
pi auth <check|print-api-key|print-bearer-token> [options]
pi mcp <add|remove|list|login|logout> [options]
```

<a id="modes"></a>

## 调用与输出

```sh
pi
pi --print "总结这个仓库"
git diff | pi --print "审查这次改动"
pi --mode json "检查这个仓库" > events.jsonl
```

stdin 和 stdout 都是终端时,Pi 打开终端界面,除非 `--print`、`--mode json` 或 `--mode rpc` 选择了其他接口。任一流被重定向且未选择 JSON 或 RPC 模式时,Pi 使用 print 模式。交互、print、JSON、RPC 和 SDK 集成之间如何选择,见 [CLI 集成](cli-integration.md)。

| 输入 | 行为 |
|---|---|
| `message` | 提供初始提示词 |
| `@path` | 把文本文件或图片纳入首个提示词 |
| 管道送入的 stdin | 把它的内容前置到首个提示词 |
| `--` | 停止选项解析,让提示词能以 `-` 开头 |

Pi 从当前工作目录解析 `@path`。工作目录还决定项目配置、资源发现和会话分组。

`--print` 控制 Pi 是否运行一次后退出。`--mode` 选择输出接口。stdin 和 stdout 都是终端时,`--mode text` 不会强制单次执行;需要该行为用 `--print`。

| 选项 | 行为 |
|---|---|
| `-p`, `--print` | 运行给定的提示词,把最终的助手文本写入 stdout,然后退出 |
| `--mode text` | 选择文本输出;stdin 和 stdout 都是终端时仍打开终端界面 |
| `--mode json` | 运行给定的提示词,把 JSONL 事件写入 stdout,然后退出 |
| `--mode rpc` | 从 stdin 读取 JSONL 命令,并把响应和事件写入 stdout,直到关闭 |
| `--export <input> [output]` | 把会话文件导出为 HTML 并退出;省略 `output` 时自动推导目标路径 |

RPC 模式拒绝 `@file` 参数。JSON 和 RPC 模式把 stdout 留给协议记录。见 [JSON 事件流](json.md)和 [RPC 协议](rpc.md)。

<a id="model-options"></a>

## 模型

```sh
pi --model sonnet:high
```

模型选择见[选择模型](models.md),凭据见[提供商](providers.md)。

- `--provider <name>`<br>
  把 `--model` 的查找限制在一个提供商内。需要配合 `--model`。
- `--model <pattern>`<br>
  按精确 ID 或模糊的 ID/名称匹配选择。接受 `provider/id` 和可选的 `:<thinking>` 后缀。多个提供商匹配时,Pi 优先选有凭据的那个,否则要求给出 `--provider`。
- `--api-key <key>`<br>
  使用不持久化的 API key 覆盖。需要已通过 `--model` 或 `--models` 选择的模型。它不在提供同一模型的多个提供商之间做选择。
- `--thinking <level>`<br>
  设置为 `off`、`minimal`、`low`、`medium`、`high`、`xhigh` 或 `max`。覆盖 `--model` 的后缀,并被钳制到模型支持的范围内。
- `--models <patterns>`<br>
  设置启动和循环用的逗号分隔范围。接受精确 ID、模糊匹配、不区分大小写的 glob 和可选的 `:<thinking>` 后缀。由多个提供商提供的模型会为每个提供商各加一项,并给出警告。
- `--list-models [search]`<br>
  列出可用模型(可用模糊搜索过滤),然后退出。

<a id="session-options"></a>

## 会话

```sh
pi --continue
```

恢复、分叉、命名和存储会话见[会话与上下文](sessions.md)。

- `-c`, `--continue`<br>
  继续当前目录最近的会话。
- `-r`, `--resume`<br>
  打开会话选择器,并在其工作目录中恢复选中的会话。按 Tab 可包含其他目录的会话。
- `--session <path|id>`<br>
  按文件路径或完整/部分 ID 打开会话,并在其工作目录中恢复。ID 只匹配其他目录存储的会话时,Pi 提议把它分叉到当前目录。
- `--session-id <id>`<br>
  打开当前目录下该 ID 的已有会话,没有则创建。ID 接受字母、数字、`.`、`_` 和 `-`。
- `--fork <path|id>`<br>
  把按文件路径或完整/部分 ID 选中的会话分叉为当前目录中的新会话。
- `--session-dir <dir>`<br>
  覆盖存储和查找位置。优先于 `PI_CODING_AGENT_SESSION_DIR` 和 `sessionDir` 设置。
- `--agent-dir <dir>`<br>
  用 `<dir>` 作为配置目录(设置、认证、模型、资源和默认会话存储),替代 `~/.pi/agent`。优先于 `PI_CODING_AGENT_DIR`,并传给 Pi 启动的进程。子命令同样可用,例如 `pi --agent-dir <dir> install <source>`。
- `--no-session`<br>
  使用不持久化的内存会话(临时会话)。
- `-n`, `--name <name>`<br>
  设置会话显示名。

约束:

- 会话 ID 必须以字母或数字开头和结尾。
- `--fork` 不能与 `--session`、`--continue`、`--resume` 或 `--no-session` 组合。
- `--session-id` 不能与 `--session`、`--continue` 或 `--resume` 组合。要指定新 ID,与 `--fork` 搭配使用。

<a id="tool-options"></a>

## 工具

```sh
pi --tools read,grep,find,ls --print "审查这个项目"
```

默认工具选择的配置见[设置](settings.md)。

- `-t`, `--tools <list>`<br>
  用逗号分隔的内置、扩展或自定义工具允许清单替换默认选择。条目是工具名或模式,其中 `*` 匹配任意字符。除非有条目以 `mcp__` 开头,否则保留 MCP 工具(见 [MCP 工具](#mcp-tools))。只含 `+name`/`-name` 条目的列表不是允许清单,它改为修改默认选择。
- `-xt`, `--exclude-tools <list>`<br>
  在所有其他选择选项之后,禁用逗号分隔的工具名或模式,MCP 工具也包括在内。
- `-nbt`, `--no-builtin-tools`<br>
  禁用默认内置工具,保留扩展和自定义工具。
- `-nt`, `--no-tools`<br>
  启动时禁用所有内置、扩展、自定义和 MCP 工具。

除非 `defaultTools` 改了它们,默认启用的工具是 `read`、`bash`、`edit` 和 `write`。普通名称的 `--tools` 替换整个选择,所以要写出想要的每个工具。和 `defaultTools` 一样,它也接受只含 `+name`/`-name` 条目的列表,向默认选择添加工具或从中移除:`pi --tools +codemode,-write` 保留其他默认工具、启用 `codemode` 并禁用 `write`。这些条目取精确的工具名,不是 `*` 模式;按模式禁用工具用 `--exclude-tools`。普通名称和 `+name`/`-name` 条目不能混用。`/reload` 启用新加入 `defaultTools` 的工具,但用 `-name` 移除的工具保持移除。

<a id="mcp-tools"></a>

`--tools` 选择向模型声明的工具。它不移除 MCP 工具——MCP 工具的可达范围由其[暴露](mcp.md)决定:`pi --tools read,codemode` 保留每个可从 codemode 脚本调用的 MCP 工具。没有任何条目点名或匹配的 MCP 工具永远不会被直接声明,无论其暴露如何;只有列出的 `tool_search` 能加载它。一旦有条目以 `mcp__` 开头,`--tools` 也会过滤 MCP 工具,因此下面这条只保留 `radius` 服务器的工具:

```sh
pi --tools read,bash,codemode,'mcp__radius__*'
```

MCP 资源工具(`list_mcp_resources`、`list_mcp_resource_templates`、`read_mcp_resource`)算作 MCP 工具。要移除 MCP 工具,用 `--exclude-tools 'mcp__*'` 或 [`--no-mcp`](#resource-options)。

| 内置工具 | 用途 |
|---|---|
| `read` | 读取文本文件和支持的图片 |
| `bash` | 运行 shell 命令 |
| `powershell` | 在 Windows 上运行 PowerShell 命令 |
| `edit` | 对已有文件做精确文本替换 |
| `write` | 创建或覆盖文件 |
| `grep` | 搜索文件内容 |
| `find` | 用 glob 模式查找路径 |
| `ls` | 列出目录内容 |

内置扩展还添加两个工具。它们默认关闭;当某个 MCP 服务器需要时,MCP 扩展会打开它们(见 [MCP](mcp.md))。要自己启用,在 `--tools` 或 `defaultTools` 中点名它们。

| 内置扩展 | 用途 |
|---|---|
| `codemode` | 运行调用其他工具的 JavaScript,例如用 `Promise.allSettled` 并行调用;只有脚本的输出到达模型 |
| `tool_search` | 搜索未向模型声明的工具(`codemode` 和 `deferred` 暴露,如 MCP 工具),并为下一次调用声明匹配到的工具 |

### 启用 codemode

要为每个会话打开 `codemode`,把它加入 `~/.pi/agent/settings.json` 或项目 `.pi/settings.json` 的默认工具:

```json
{
  "defaultTools": ["+codemode"]
}
```

这保留 `read`、`bash`、`edit` 和 `write`,并添加 `codemode`。单次调用用 `--tools` 添加:

```sh
pi --tools +codemode
```

没有 MCP 时 codemode 也有用:脚本可以并行运行多个工具调用、在大输出到达模型前过滤它、通过 `models.classify()` 调用决策模型(如 TypeSafe 的 Jev,见[使用决策模型](models.md)),以及通过 `models.generateImages()` 生成图片(见[使用图像模型](models.md))。

### codemode 的工作方式

脚本在 QuickJS 沙箱中运行,通过 `tools.<name>(args)` 使用其他工具。[Codemode](codemode.md)描述脚本 API、工具的列出和查找方式、`store()` 和 `models` 全局对象,以及各项限制。

### 工具搜索

`tool_search` 默认关闭;用 `"defaultTools": ["+tool_search"]` 或 `--tools` 启用。它对尚未声明的工具使用与 `searchTools()` 相同的排序,并为下一次模型调用声明匹配到的工具。加载的工具和其他工具变更一样记录在会话中,因此在该分支上保持已声明。

<a id="resource-options"></a>

## 资源

```sh
pi --extension ./review.ts
```

惯例目录和项目信任见[配置](configuration.md),配置的路径见[设置](settings.md),包来源见 [Pi 包](packages.md)。

- `-e`, `--extension <path>`<br>
  加载扩展文件或目录,或 `builtin:mcp` 这样的内置扩展;可重复使用。
- `-ne`, `--no-extensions`<br>
  禁用发现到的、配置的以及内置的扩展。显式的 `-e` 路径仍会加载,因此 `pi -ne -e builtin:mcp` 只保留内置 MCP 支持。
- `--no-mcp`<br>
  为本次运行禁用内置 MCP 支持:不连接服务器,也没有 MCP 工具和 `/mcp`。不影响替换了内置 MCP 支持的扩展。
- `--skill <path>`<br>
  加载技能文件或目录;可重复使用。
- `-ns`, `--no-skills`<br>
  禁用发现到的和配置的技能。显式的 `--skill` 路径仍会加载。
- `--prompt-template <path>`<br>
  加载提示模板文件或目录;可重复使用。
- `-np`, `--no-prompt-templates`<br>
  禁用发现到的和配置的模板。显式的 `--prompt-template` 路径仍会加载。
- `--theme <path>`<br>
  加载主题文件或目录;可重复使用。
- `--use-theme <name[/name]>`<br>
  为本次运行选择初始交互主题。
- `--no-themes`<br>
  禁用发现到的和配置的主题。显式的 `--theme` 路径仍会加载。
- `-nc`, `--no-context-files`<br>
  禁用 `AGENTS.md` 和 `CLAUDE.md` 的发现。

资源路径只作用于当前进程。相对路径从当前工作目录解析。

<a id="prompt-and-display-options"></a>

## 提示词与进程

```sh
pi --append-system-prompt ./instructions.md
```

保存的配置见[配置](configuration.md),项目信任见[安全](security.md),进程控制见[环境变量](environment-variables.md)。

- `--system-prompt <text|path>`<br>
  用文本或已有文件的内容替换默认系统提示词。
- `--append-system-prompt <text|path>`<br>
  把文本或已有文件追加到系统提示词;可重复使用。
- `--tui-mode <mode>`<br>
  使用 `fullscreen`(默认)或 `regular` 终端模式。
- `--verbose`<br>
  显示详细的交互启动信息,覆盖 `quietStartup`。
- `-a`, `--approve`<br>
  为本进程信任项目本地配置和资源。
- `-na`, `--no-approve`<br>
  为本进程忽略受项目信任限制的项目本地配置和资源。
- `--offline`<br>
  禁用自动网络活动,包括模型目录刷新。等价于 `PI_OFFLINE=1`。
- `-h`, `--help`<br>
  显示帮助(含已加载扩展注册的标志),然后退出。
- `-v`, `--version`<br>
  显示 Pi 版本,然后退出。

扩展可以注册额外的长格式选项。未知的短选项会被拒绝。

## 包命令

```sh
pi install npm:@scope/package
```

来源格式、过滤、安装和项目范围见 [Pi 包](packages.md)。

### 常见任务

| 任务 | 命令 |
|---|---|
| 安装包 | `pi install <source>` |
| 列出已配置的包 | `pi list` |
| 移除包及其设置条目 | `pi remove <source>` |
| 配置加载哪些包资源 | `pi config` |

给 `install`、`remove`、`uninstall` 或 `config` 加 `--local` 或 `-l`,使用项目设置而非全局设置。

### 更新 Pi 或包

不带目标运行 `pi update` 更新 Pi 自身。

| 任务 | 命令 |
|---|---|
| 更新 Pi | `pi update` |
| 更新所有已安装的包 | `pi update --extensions` |
| 更新一个已安装的包 | `pi update <source>` |
| 刷新模型目录 | `pi update --models` |
| 更新 Pi 和所有已安装的包 | `pi update --all` |

所选更新包含 Pi 时,加 `--force` 重装 Pi。

当 Pi 由其他包管理器提供时(如 Nix),`pi update` 无法更新 Pi。用那个包管理器更新 Pi,例如 `nix profile upgrade pi`。包和模型目录的更新仍然可用。

#### 自定义更新命令

当 Pi 由包装器或其他包管理器提供时,设置 `PI_SELF_UPDATE_COMMAND`,让 `pi update` 运行其更新命令:

```sh
export PI_SELF_UPDATE_COMMAND="mise use -g npm:{packageName}@{version}"
```

`pi update` 只在 pi.dev 有更新的版本时运行它,并把 `{packageName}`、`{version}` 和 `{installSpec}`(`{packageName}@{version}`)替换为该版本的值。这个值按空格拆分。参数本身含空格时,改用 `~/.pi/agent/settings.json` 中的 `selfUpdateCommand` 设置——一个 argv 数组,如 `["nix", "profile", "upgrade", "pi"]`。

### 别名与命令选项

- `pi uninstall <source>` 是 `pi remove <source>` 的别名。
- `pi update --self`、`pi update self` 和 `pi update pi` 都是 `pi update` 的别名。
- `pi update --extension <source>` 是 `pi update <source>` 的别名。
- `-a`、`--approve` 为单个命令信任项目本地文件。`-na`、`--no-approve` 忽略受项目信任限制的项目本地文件。
- 在命令后加 `-h` 或 `--help`,查看其准确用法和选项约束。

## 凭据命令

`pi auth login <provider>` 在终端中登录某个提供商后退出,不启动会话。它像 `/login <provider>` 一样用账号登录并打开浏览器。没有账号登录的提供商会要求输入 API key。登录 Radius 时,如果还没有全局服务器使用该登录,还会把 Radius MCP 服务器加入 `~/.pi/agent/mcp.json`。需要交互式终端。

| 选项 | 说明 |
|---|---|
| `--api-key` | 保存 API key 而不是用账号登录;读取时不回显 key |
| `--no-browser` | 不打开浏览器;使用提供商的其他登录方式(如设备码),例如在 SSH 下。有多种方式时会询问。不能与 `--api-key` 同用 |

`pi auth logout <provider>` 移除 `pi auth login` 或 `/login` 存储的凭据,和 `/logout` 一样。环境变量和 `models.json` 配置不变。没有可移除的凭据时以状态 `0` 退出,因此重复运行是安全的。

```sh
pi auth login radius
pi auth logout radius
pi auth check --provider openai --json
```

其他认证命令需要 `--provider <provider>` 或 `--model <model>`。支持的方式见[提供商](providers.md)。

| 命令 | 说明 |
|---|---|
| `pi auth check` | 打印 `ready`、`not_ready` 或 `invalid`;分别以状态 `0`、`1`、`2` 退出 |
| `pi auth print-api-key` | 打印解析出的 API key |
| `pi auth print-bearer-token` | 打印解析出的 OAuth bearer token |

| 选项 | 适用于 | 说明 |
|---|---|---|
| `--provider <provider>` | 全部 | 解析某个提供商的凭据 |
| `--model <model>` | 全部 | 从模型解析凭据;可与 `--provider` 组合 |
| `--json` | `auth check` | 把结构化结果写为 JSON |
| `--credentials` | `auth check` | 就绪时输出解析出的凭据 |
| `--no-refresh` | `auth check` | 不刷新已过期的 OAuth 凭据;默认会刷新 |
| `--min-expiry <duration>` | `print-bearer-token` | 要求剩余 token 有效期,单位 `ms`、`s`、`m` 或 `h`,如 `30m` |

打印凭据的命令把密钥写入 stdout。

## MCP 命令

这些命令在会话外也能工作,因此代理可以通过 `bash` 运行它们。见 [MCP 服务器](mcp.md)。

| 命令 | 说明 |
|---|---|
| `pi mcp add <server> [options] -- <command> [args...]` | 在 `mcp.json` 中添加或替换 stdio 服务器;`--env KEY=VALUE`(可重复)和 `--cwd <dir>` 设置其环境和工作目录。命令后面的参数传给它 |
| `pi mcp add <server> [options] --url <url>` | 添加或替换 streamable HTTP 服务器;`--header KEY=VALUE`(可重复)、`--bearer-token-env-var <NAME>`(发送 `Authorization: Bearer ${NAME}`)、`--oauth-client-id`、`--oauth-client-secret`、`--oauth-callback-port`、`--oauth-client-name` 和 `--oauth-client-registration`(`auto`、`cimd` 或 `dcr`)配置认证 |
| `pi mcp remove <server>` | 从 `mcp.json` 移除服务器;已存的 OAuth 凭据保留 |
| `pi mcp list [--json]` | 连接每个启用的服务器并打印其状态、工具和错误;某个配置条目无效或某个启用的服务器未连接时以 `1` 退出 |
| `pi mcp login <server> [-l] [--timeout <seconds>]` | 登录 OAuth 服务器:打开授权页并等待浏览器;终端也接受粘贴的跳转 URL。`--timeout` 限制整个登录过程,包括向授权服务器的请求(默认 300 秒)。`-l` 要求服务器定义在项目的 `.pi/mcp.json` 中 |
| `pi mcp logout <server> [-l]` | 删除服务器已存的 OAuth 凭据 |

`add` 和 `remove` 修改 `~/.pi/agent/mcp.json`,或在当前目录用 `--local`(`-l`)修改 `.pi/mcp.json`。`add` 还接受 `--exposure <mode>`(见[暴露](mcp.md))和 `--description <text>`,并且不会连接;运行 `pi mcp list` 检查服务器。

项目的 `.pi/mcp.json` 只为已信任的项目读取。