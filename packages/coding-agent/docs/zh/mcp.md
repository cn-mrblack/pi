# MCP 服务器

Pi 通过 stdio 或 streamable HTTP 连接 [Model Context Protocol](https://modelcontextprotocol.io) 服务器,让模型可以使用它们的工具和资源。

## 快速设置

添加一个本地 stdio 服务器,检查连接,然后启动 Pi:

```bash
pi mcp add filesystem -- npx -y @modelcontextprotocol/server-filesystem .
pi mcp list
pi
```

远程服务器:

```bash
pi mcp add docs --url https://example.com/mcp --bearer-token-env-var DOCS_TOKEN
pi mcp list
```

这些命令默认添加用户级服务器。加 `--local` 或 `-l` 改写项目配置:

```bash
pi mcp add -l tools --env API_KEY='${TOOLS_KEY}' -- uvx tools-mcp
```

在交互会话中用 `/mcp` 查看连接、登录、重连、更改暴露方式,或启用和禁用服务器。在会话之外添加、移除或更改服务器后运行 `/reload`。

## 配置服务器

Pi 从 `~/.pi/agent/mcp.json` 读取用户级服务器,从 `.pi/mcp.json` 读取项目服务器。项目配置只在授予[项目信任](security.md)之后读取。同名的项目条目替换用户级条目。

没有 `command`、`url` 或 `type` 的项目条目只覆盖同名用户级服务器的 `enabled`、`exposure` 和 `toolExposure`,其余保留,包括 `env`、`headers` 和 `auth`。例如,这在一个项目中关掉一个用户级服务器:

```json
{
  "mcpServers": {
    "internal-tools": { "enabled": false }
  }
}
```

格式与其他 MCP 客户端一致:

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "."]
    },
    "docs": {
      "url": "https://example.com/mcp",
      "headers": { "Authorization": "Bearer ${DOCS_TOKEN}" },
      "description": "Search and read the product documentation"
    }
  }
}
```

在 `mcp.json` 中加入 `"$schema": "https://pi.dev/schemas/mcp.schema.json"` 以获得编辑器校验和补全。Pi 加载时保留未知字段,因此字段名拼错会静默改变行为;schema 会在编辑器中标出它。

stdio 服务器使用 `command`、`args`、`env` 和 `cwd`。相对的 `cwd` 值按会话目录解析。`command`、某个参数或 `cwd` 中开头的 `~/` 表示主目录。

HTTP 服务器使用 `url`、`headers`、`oauth`(见[用 OAuth 认证](#authenticate-with-oauth))和 `auth`(见[改用提供商 token](#send-a-provider-token-instead-of-oauth))。不支持旧的 SSE 传输。

两种服务器类型都支持:

- `timeout`:每个请求的超时秒数(默认 60)。进度通知会重置它。
- `protocol`:`"2026-07-28"` 表示只说无状态的 MCP 修订版(见[协议版本](#protocol-versions))。默认 `"auto"`。
- `enabled: false`:保留条目,但不连接它。
- `exposure` 和 `toolExposure`:控制工具如何到达模型(见[控制工具暴露](#control-tool-exposure))。
- `description`:一句话说明服务器提供什么。它让服务器列在系统提示词中(见[控制工具暴露](#control-tool-exposure)),工具搜索按它给该服务器的工具排序,codemode 的 `describeNamespace()` 返回它。没有它时,服务器连接后使用其指令的第一行。

把个人服务器和带凭据的服务器留在用户级文件中。项目文件只用于项目必需的服务器,且只在受信项目中使用。

### 配置规则

- 服务器名只能包含字母、数字、`_` 和 `-`。工具命名为 `mcp__<server>__<tool>`,其中除字母、数字和 `_` 之外的字符都替换为 `_`;名字因此冲突的同一服务器的工具都得到哈希后缀。只有 `-` 和 `_` 之差的服务器名视为同一个服务器:第二个会被拒绝,而 `mcp.json` 中的服务器覆盖已注册的。
- `type` 可选。有 `command` 表示 stdio,有 `url` 表示 streamable HTTP。给出时,`type` 必须是 `stdio`、`http` 或 `streamable-http`。
- `sse` 会被拒绝。文档给出 SSE 端点的服务器通常也提供 streamable HTTP,常在 `/mcp` 而不是 `/sse`。
- `command` 是一个可执行文件,`args` 包含它的参数。它不是 shell 命令字符串。
- `env` 和 `headers` 的值可以使用环境变量,如 `${GITHUB_TOKEN}`。它们也可以用 `!command` 运行一个命令,但命令必须构成整个值,例如 `"Authorization": "!echo Bearer $(gh auth token)"`。
- 无效的条目会被报告并跳过,不妨碍其他服务器连接。

`pi mcp add` 和 `pi mcp remove` 覆盖从 shell 出发的常见更改。它们的选项见 [MCP 命令](cli.md)。

### 查看或更改服务器

`/mcp` 列出已配置的服务器及其状态、工具数、暴露方式和配置来源。需要关注的服务器排在前面。选中一个服务器可查看它的工具和连接详情、重连、登录或登出、更改暴露方式,或启用和禁用它。

暴露方式和启用状态的变化保存到定义该服务器的文件,不替换无关内容。在受信项目中,"Enable in this project" 和 "Disable in this project" 为用户级服务器添加一个项目覆盖;之后对该服务器的更改保存到该覆盖。被禁用的服务器仍会列出。交互 TUI 之外,`/mcp` 打印服务器状态;`/mcp login <server>`、`/mcp logout <server>` 和 `/mcp reconnect <server>` 直接执行这些动作。

shell 命令无需会话即可工作:`pi mcp add`、`pi mcp remove`、`pi mcp list`、`pi mcp login` 和 `pi mcp logout`。shell 命令不加载扩展。

### 诊断连接问题

运行 `pi mcp list` 连接每个已启用的服务器,并打印它的状态、工具和错误。有条目无效或有已启用的服务器未连接时,它以状态 1 退出。`/mcp` 显示完整的连接错误,以及失败的 stdio 服务器的 stderr 尾部。

Pi 在启动后报告一次配置错误、失败的连接和需要的登录。服务器的日志通知以 `<time> [<server>] <level> <logger>: <message>` 追加到 `~/.pi/agent/mcp.log`。文件超过 5 MB 后移到 `mcp.log.1`。

会话开始时,Pi 在后台连接每个已启用的服务器。服务器连上后它的工具才出现;服务器连接时 `codemode` 工具的描述不变。第一个提示词只为带 `direct` 工具的服务器最多等待 10 秒,这些工具必须在它的请求中声明。其他服务器在需要时才等待。带 `codemode` 或 `deferred` 工具的服务器在没有注册任何工具的情况下连接时(它的首次连接,以及失败后的重连或登录),它在 `codemode` 段落中列为 connecting,脚本对它的某个工具的调用(`tools.mcp__<server>__<tool>`)会等待它,最多一分钟;`api()` 和点名该服务器的其他查找也一样。调用一个失败的服务器时,会说明原因。`tool_search` 和资源工具等待所有服务器。HTTP 网络错误和暂时状态码(408、429 和 5xx)重试两次。连接断开显示为已断开,并在下次调用时重连。服务器宣布工具列表变化时,新工具被添加,被撤走的工具变为不可达。

停止 stdio 服务器会关闭它的 stdin,发送 SIGTERM,然后向它的进程组发送 SIGKILL。这也停住通过 `npx` 或 `uvx` 等包装器启动的服务器。

<a id="protocol-versions"></a>

### 协议版本

MCP `2026-07-28` 是一个没有早期修订版 `initialize` 握手的无状态修订版。Pi 用 `initialize` 开始每个连接,像早期修订版的服务器所期待的那样,因此它们照旧工作。两种修订版都会说的服务器会应答它并使用较早的那个:较旧的服务器遇到不认识的请求就中断(mcp 1.9.4 之前的 Python 服务器不再应答),所以 pi 不去问它们是否也说 `2026-07-28`。

拒绝 `initialize` 的服务器会被用 `server/discover` 询问,并以 `2026-07-28` 与之通话。在拒绝 `initialize` 后退出,或在该进程上拒绝 `server/discover` 的 stdio 服务器,会用 `2026-07-28` 再启动一次。

对两种修订版都会说的服务器,设 `"protocol": "2026-07-28"` 使用无状态修订版。

对 `2026-07-28` 服务器,pi 应答它们对工作区根的请求,并让要求其他输入(elicitation 或 sampling)的工具调用失败,因为 pi 不支持这些。Pi 通过 `subscriptions/listen` 流跟随它们的工具列表变化,并在该流结束时重新打开它。

## 从其他客户端迁移配置

把转换后的条目移到 `mcp.json` 的 `mcpServers` 下,然后运行 `pi mcp list` 验证它。

| 客户端 | 转换方式 |
|---|---|
| Claude Desktop、Claude Code 或 Cursor | 复制已有的 `mcpServers` 条目。 |
| VS Code | 把顶层 `servers` 对象中的条目移过来,并把 `${input:...}` 提示替换为 `${NAME}` 环境变量。 |
| Codex | 把 `[mcp_servers.<name>]` 的 TOML 字段(如 `command`、`args`、`env` 和 `url`)转换为 JSON。 |
| OpenCode | 把 `"type": "local"` 转换为 stdio 条目,把它的 `command` 数组拆成 `command` 和 `args`,把 `environment` 改名为 `env`,并把 `{env:NAME}` 替换为 `${NAME}`。`"type": "remote"` 转换为 URL 条目。 |

<a id="authenticate-with-oauth"></a>

## 用 OAuth 认证

使用 OAuth 的远程服务器(如 Sentry)不需要在 `mcp.json` 中放凭据:

```json
{
  "mcpServers": {
    "sentry": { "url": "https://mcp.sentry.dev/mcp" }
  }
}
```

服务器拒绝未认证连接时,`/mcp` 显示它需要登录。选择 "Sign in",运行 `/mcp login sentry`,或运行 `pi mcp login sentry`。Pi 打开授权页并等待批准。浏览器在另一台机器上运行时(例如通过 SSH),把它重定向后的 URL 粘贴到登录界面。运行中的会话在下一轮使用新凭据。

Pi 用它的 Client ID Metadata Document 或注册一个客户端来向授权服务器表明身份,把 token 存储在 `~/.pi/agent/mcp-auth.json`,并在访问令牌过期或服务器拒绝它们时刷新。服务器之后请求额外 scope 时,Pi 再次要求登录。登出删除已存的凭据。

凭据归属于服务器名和 URL。同 URL 不同名的服务器(例如每个账户一个)分别登录;不同 `mcp.json` 文件中同名同 URL 的服务器共享一次登录。

OAuth 适用于既没有配置 `Authorization` 头也没有 `auth` 的 HTTP 服务器。对不支持动态客户端注册的服务器,配置一个已注册的客户端:

```json
{
  "mcpServers": {
    "example": {
      "url": "https://mcp.example.com/mcp",
      "oauth": { "clientId": "my-client", "clientSecret": "${EXAMPLE_SECRET}", "callbackPort": 8765 }
    }
  }
}
```

重定向 URI 必须与注册的 URI 一致。`callbackPort` 使用 `http://127.0.0.1:<port>/callback`。要用别的 URI,设置 `callbackUrl`;它必须在 `localhost`、`127.0.0.1` 或 `[::1]` 上使用 HTTP。Pi 原样发送它。`callbackUrl` 省略端口时,Pi 使用 `callbackPort` 或一个空闲端口并把它加入 URI,这是 RFC 8252 对回环重定向允许的。`clientSecret` 可选,可以使用环境变量或命令。

对不宣布所需 scope 的服务器,把 `scope` 设为空格分隔的列表。否则 Pi 请求它宣布的 scope。之后的 scope 请求会加到配置的值上。

Pi 注册为 `pi`。某些服务器只接受来自已知客户端的注册。设置 `clientName` 发送别的名字:

```json
{
  "mcpServers": {
    "figma": { "url": "https://mcp.figma.com/mcp", "oauth": { "clientName": "Claude Code" } }
  }
}
```

只有 Pi 注册客户端时才发送这个名字。要用新名字重新注册,先登出。

没有 `clientId` 时,若授权服务器宣布支持文档和公共客户端,Pi 在 pi.dev 上用它的 Client ID Metadata Document 表明身份;否则它动态注册一个客户端。之前注册的客户端在其重定向 URI 匹配期间继续使用,直到你登出。用该文档时,客户端 ID 是 `https://pi.dev/oauth/client.json`,重定向 URI 是 `http://127.0.0.1:<port>/callback`。授权服务器在授权响应中不发送 `iss` 参数(RFC 9207)时,Pi 改用针对该 MCP 服务器的文档和重定向路径:`https://pi.dev/oauth/<id>/client.json` 与 `http://127.0.0.1:<port>/callback/<id>`。

设置了 `clientName`,或 `callbackUrl` 不是 `localhost`/`127.0.0.1` 上的 `/callback` 时,Pi 改为注册而不使用文档。设置 `clientRegistration` 选择方式:`auto`(默认)如上所述,`dcr` 总是注册,`cimd` 总是使用文档。用 `cimd` 时,授权服务器不支持公共客户端的文档就会登录失败。授权页报告无效客户端时用 `dcr`:

```json
{
  "mcpServers": {
    "example": { "url": "https://mcp.example.com/mcp", "oauth": { "clientRegistration": "dcr" } }
  }
}
```

`pi mcp add --oauth-client-registration <mode>` 在添加服务器时设置它。`cimd` 不能与 `clientId` 或 `clientName` 合用,且 `callbackUrl` 必须在 `localhost` 或 `127.0.0.1` 上使用 `/callback` 路径。

Pi 通过服务器的受保护资源元数据(RFC 9728)找到授权服务器,并检查授权服务器的元数据是否指名期望的签发方(RFC 8414)。某些服务器宣布错误的授权服务器或什么都不宣布,于是登录打开一个不存在的页面。把 `authServerMetadataUrl` 设为正确授权服务器的元数据文档:

```json
{
  "mcpServers": {
    "example": {
      "url": "https://mcp.example.com/mcp",
      "oauth": { "authServerMetadataUrl": "https://example.okta.com/.well-known/openid-configuration" }
    }
  }
}
```

Pi 用该文档代替发现过程,并按配置信任它,因此只指向你信任的文档。该 URL 必须使用 HTTPS,`localhost`、`127.0.0.1` 或 `[::1]` 除外。

<a id="send-a-provider-token-instead-of-oauth"></a>

### 改用提供商 token 而不是 OAuth

对接受某个 Pi [提供商](providers.md) 凭据的服务器——你用 `/login` 登录过或为它配置过 key 的——改为设置 `auth`,而不是配置 OAuth:

```json
{
  "mcpServers": {
    "internal": { "url": "https://mcp.example.com/mcp", "auth": { "provider": "mycompany" } }
  }
}
```

Pi 把该提供商当前的凭据作为 bearer `Authorization` 头发送,并为每次 MCP 调用重新查找它,因此刷新后的凭据无需重连即生效。服务器回答 401 时,Pi 报告它需要 `/login <provider>`。凭据会发给 `url`:因此 `auth` 只允许出现在用户级 `mcp.json` 中,项目配置不能把已存的凭据指向它自选的 URL;并且 `url` 必须使用 HTTPS,`localhost`、`127.0.0.1` 或 `[::1]` 除外。

<a id="control-tool-exposure"></a>

## 控制工具暴露

每个服务器工具都注册为 `mcp__<server>__<tool>`。服务器的 `exposure` 决定模型如何到达它:

| 暴露方式 | 行为 | 典型用途 |
|---|---|---|
| `codemode`(默认) | 可从 [`codemode`](cli.md) 脚本调用,但不向模型声明。脚本用 `api()` 查找工具。 | 一般的 MCP 服务器,尤其是希望脚本组合或过滤调用时。 |
| `deferred` | 在 [`tool_search`](cli.md) 为下一次模型调用加载到匹配项之前不声明。 | 工具应在被发现后直接调用的大型服务器。 |
| `direct` | 像内置工具一样向模型声明,也可从 codemode 调用。 | 小的、常用的工具集。 |
| `hidden` | 已注册但不可达。 | 应保持不可用的服务器或工具。 |

`codemode-deferred` 被接受为 `codemode` 的别名。

带 `codemode` 或 `deferred` 工具的服务器列在系统提示词的 `mcp_servers` 段落中,附带它们的工具如何到达,以及配置的 `description` 的一行(连接后来自服务器指令)。Pi 在提示词开始时、等待完带 `direct` 工具的服务器之后更新该段落。有变化时(例如某服务器连上、其摘要变得可用),Pi 把新段落追加到对话中,而不改工具声明,因此更早的消息仍留在缓存里。`codemode` 活动期间,正在连接或已连接的服务器改为列在 `codemode` 段落中,作为带同样摘要的命名空间(见[查找工具](codemode.md));`mcp_servers` 段落保留失败或需要登录的服务器。`api()`、`describeNamespace()`,以及 `searchTools()` 的 `namespace` 选项接受 `mcp__dev-radius`、`mcp__dev_radius`、`dev-radius` 或 `dev_radius`。

带 `codemode` 暴露的服务器连接时,Pi 激活 `codemode`;带 `deferred` 暴露的服务器则激活 `tool_search`。要让模型无需搜索就看到某个工具,用 `toolExposure` 给它 `direct` 暴露。参数名被某些提供商拒绝的 `direct` 工具(字母、数字、`_`、`.` 和 `-` 之外的字符,如 `$vectorSearch`)改为从 codemode 到达,因为声明它会让每个请求都失败;Pi 会在其他需要关注的问题旁说明这一点。

`toolExposure` 为单个工具覆盖服务器的暴露方式。key 是精确的服务器工具名,或 `*` 匹配任意字符的模式。精确名字优先于模式;模式中第一个匹配胜出。`hidden` 暴露的服务器也可以只暴露选定的工具:

```json
{
  "mcpServers": {
    "github": {
      "url": "https://api.githubcopilot.com/mcp/",
      "exposure": "deferred",
      "toolExposure": {
        "search_code": "direct",
        "get_*": "codemode",
        "delete_*": "hidden"
      }
    }
  }
}
```

`pi mcp list` 标出暴露方式与其服务器不同的工具。`/mcp` 的工具视图也显示生效的暴露方式。

带 `codemode` 或 `deferred` 暴露的工具可以通过两种间接机制到达:codemode 脚本可以调用它们,`tool_search` 可以加载它们。codemode 调用不依赖活动工具集,因此在 `/tree`、恢复和分叉之后仍可用。`tool_search` 加载的工具记录在对话记录中,并在该分支上保持声明。

除非 `--tools` 的某一项以 `mcp__` 开头,它不会移除 MCP 工具;`pi --tools read,codemode,'mcp__radius__*'` 只保留 `radius` 的工具。`--exclude-tools` 接受相同的模式,`--no-mcp` 为一次运行禁用 MCP(见[工具](cli.md))。

没有 MCP 服务器也要保持 `codemode` 活动时,在[设置](settings.md)中加入 `"defaultTools": ["+codemode"]`。要阻止自动激活 codemode,在 `mcpServers` 旁设置 `"autoEnableCodemode": false`。项目值覆盖用户级值。`codemode` 和 `tool_search` 都不活动、非 direct 工具无法被调用时,Pi 警告一次。

超过 20 KB 的文本结果围绕一个 `…N chars truncated…` 标记去掉中段后到达模型。完整文本保存到临时文件,其名字在结果中给出。codemode 脚本收到完整结果,可以在把输出返回给模型之前先缩减它。

codemode 脚本收到完整的 MCP `CallToolResult`,包括 `content`、`structuredContent` 和 `isError`。带 `isError` 的结果在脚本内正常解析,但对直接调用报告为错误。`image(result.content[0])` 转发一个图像块。服务器指令不属于任何工具描述;`api("<server>")` 在指令较短时连同该服务器的工具一起显示它们,`describeNamespace("mcp__<server>")` 完整返回它们并附上服务器的工具名。

## 使用资源

已连接的服务器提供[资源](https://modelcontextprotocol.io/specification/2025-11-25/server/resources)时,Pi 添加 Codex 和 OpenCode 使用的资源工具:

- `list_mcp_resources` 以 JSON 列出资源:`{ server?, resources: [{ server, uri, name, ... }], nextCursor? }`。带 `server` 时列出一页;`cursor` 继续下一页。不带 `server` 时列出每个服务器的所有资源。
- `list_mcp_resource_templates` 列出服务器没有直接列出的资源的 URI 模板。
- `read_mcp_resource` 按 `server` 和 `uri` 读取一个资源。文本以文本到达模型,图像以图像到达。其他二进制资源保存到临时文件,模型收到路径。脚本收到 `{ server, uri, contents }`。

这些工具到达每个已启用、非 hidden 且有资源的服务器。它们的暴露方式是这些服务器中最宽的那个:`direct`,然后 `codemode` 或 `deferred`。工具结果中的资源链接标识 `read_mcp_resource` 和服务器。

MCP Apps 的资源(以 `ui://` URI 或 `text/html;profile=mcp-app` 标识)被省略,因为 Pi 不渲染它们。资源图标也被省略。

读取和列出资源在暂时的 HTTP 错误(408、429 或 5xx)后重试一次。工具调用不重试,因为服务器可能已经执行了它们。

## 权限

每次 MCP 调用都经过 Pi 的工具管道。因此扩展的 `tool_call` 和 `tool_result` 处理器(包括权限门控)适用于 MCP 工具。codemode 脚本发起的调用把 codemode 调用 ID 作为 `parentToolCallId` 携带。

`pi.getAllTools()` 报告每个服务器声明的注解:`readOnlyHint`、`destructiveHint`、`idempotentHint` 和 `openWorldHint`。权限扩展可以用这些提示决定哪些调用需要确认(见[工具暴露](extensions.md))。资源工具标记为只读。

## 扩展与 SDK

### 从扩展添加服务器

扩展可以用 `pi.registerMcpServer(name, config)` 为当前会话添加服务器,形状与 `mcpServers` 条目相同(见[扩展中的 MCP 服务器](extensions.md))。注册的服务器像配置的服务器一样连接,并在 `/mcp` 中以该扩展为来源出现。

启用状态或暴露方式的变化只作用于当前会话。同名的文件配置服务器优先,`/mcp` 会列出被覆盖的注册。`pi mcp` shell 命令不加载扩展,只能看到文件配置的服务器。

### 替换内置 MCP 支持

注册了 `/mcp` 的已安装扩展(如 `pi-mcp-adapter`)为会话替换内置的 MCP 支持。此时 Pi 不在会话中读取 `mcp.json`,也不连接它的服务器,`/mcp` 属于该扩展。移除该扩展即恢复内置行为。要在没有替代品的情况下禁用内置 MCP 支持,在 `pi config` 的 Built-in 下禁用 `mcp`,或在[设置](settings.md)中设 `"extensions": ["-builtin:mcp"]`。`--no-mcp` 为一次运行禁用它。

注册 `codemode` 或 `tool_search` 的扩展类似地替换同名的内置工具。Pi 为 MCP 服务器激活替代品,并在它声明 [`reachesTools`](extensions.md) 时等待其调用需要的服务器。shell 层的 `pi mcp` 命令始终使用内置实现。

### 在 SDK 中使用 MCP

SDK 会话不加载内置扩展。把 MCP 扩展、面向 `codemode` 服务器的 codemode 扩展,以及面向 `deferred` 服务器的 tool-search 扩展加入资源加载器。见 [Codemode 与 MCP](sdk.md)。