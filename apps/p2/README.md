# p2

[English](README.en.md) | [简体中文](README.md)

> [!WARNING]
> # 实验性
> **p2 是一个原型,很快就会被移除。**它不受支持,数据格式和 API 不经通知就会变化,并且会被替换。不要在它上面构建东西,也不要把它用在你有所依赖的任何事情上。

一个自托管的 Pi Durable UI,由相互独立的 [Chord](../../packages/chord) 插件构成。所有者对那台服务器及其 worker 拥有完整的 agent 和 shell 控制权;这不是服务器端的文件系统隔离。下载的 TUI facet 在访客机器上一个锁死的 worker 里运行。

## 运行

需要 Node 22.19+ 以及 monorepo 已安装的依赖和模型数据。从仓库根目录:

```sh
npm install --ignore-scripts
npm run hydrate:model-data
npm --prefix packages/env run build:daemon
cd apps/p2
npm start
```

pi-env daemon(Rust,需要 Cargo)为本地会话做 `@` 文件补全,并运行远程会话。发行版把它装在 `packages/env/bin/`;源码检出没有它,用 `packages/env/daemon/target` 里最新的构建(`build:daemon` 产出的 `debug`,或 `release`)。没有它时,本地会话的 `@` 补全不出任何东西。拉取 daemon 改动后重新构建;正在运行的会话在服务器重启前一直用它启动时的 daemon。

打开 http://127.0.0.1:8788,粘贴服务器启动时打印的登录 token(`p2: sign-in token (…): <token>`)。`PORT` 改端口;`P2_DATA_DIR` 改默认数据目录 `~/.pi/p2`。`P2_FAKE=1 npm start` 用假 provider 做演示,但工具仍然作用于真实文件。dev 模式、架构和测试见[开发笔记](docs/p2-notes.md)。code mode 脚本可以编排一次性 agent(`tools.agent`);[docs/workflows.md](docs/workflows.md) 有工作流模式和示例脚本(带对抗性验证的扇出、草稿加评审、修到检查通过为止、搜到没有新东西为止)。

## 在本机登录

仅有回环地址证明不了什么:在一台有多个用户的机器上,任何一个用户都够得着 `127.0.0.1:8788`。所有者就是能读服务器私有数据目录的那个人(0700;它的 `owner-key` 是 0600):

- **浏览器:**每个浏览器 profile 登录一次:把服务器启动时打印的一次性 token(十分钟内有效)粘贴进登录页,或者用 `npm run owner-link -- http://127.0.0.1:$PORT` 打开一个新链接。在回环上兑换后,token 给出一个本地所有者会话(`access: "local"`):它可以铸造所有者链接、使用回环上的 provider 登录。会话 cookie 持续 30 天,每次加载应用都会续期,所以在用的浏览器保持登录状态。没有它的浏览器拿到的是登录页(`/health` 保持开放)。
- **TUI、`npm run owner-link`、`scripts/verify-sessions.ts`:**它们自己用数据目录的 owner key(`P2_DATA_DIR`,默认 `~/.pi/p2`)登录,该目录必须是正在运行的服务器的那个:以服务器的用户、带着它的 `P2_DATA_DIR` 运行它们。否则它们会说出哪个目录没对上(TUI 接着要一个所有者链接)。key 从不离开客户端:服务器发一次性的 challenge,客户端用对它和服务器端口的 HMAC 应答,所以监听那个端口的任何东西(p2 停着时另一个用户的进程)都无法重放这个应答。
- **Radius** 自己认证它中继的请求,不需要这些。

**剩余风险:**浏览器 cookie 不按端口隔离,所以持有会话 cookie 的浏览器会把它发给它打开的任何 `127.0.0.1:<port>` 页面,包括另一个本地用户的服务器。那个 cookie 是一个会话,不是 key:**Sign out all devices** 结束它(以及其他所有会话)。不受信任的本地服务器用单独的浏览器 profile。

## 从其他设备使用所有者界面

服务器只在回环上监听。用保留公共 Host 头的 HTTPS 隧道或反向代理,并把它的主机名列进 `P2_ALLOWED_HOSTS`(多个主机用逗号分隔)。

1. 在主机上,`PORT` 与正在运行的服务器一致:

   ```sh
   npm run owner-link -- https://your-domain
   ```

   base 默认取 `P2_PUBLIC_URL`,或 `http://127.0.0.1:$PORT`(未设置时为 8788)。该命令用数据目录的 `owner-key` 以本地所有者身份登录(见上),所以只有服务器的用户能运行它。
2. 在你的另一台设备上打开打印出的 `https://your-domain/owner#<token>` 链接。页面移除 fragment,在同源上 POST 它的 token,然后重定向到 `/`。fragment 从不进入 HTTP/代理日志。

链接只能用一次,十分钟后过期。把它们的输出当作私有凭据:不要公开它,也不要把 token 放进 query/path。你也可以在本地所有者的界面里用 **Devices → Copy token**,或者用私有的 `<P2_DATA_DIR>/owner-token.txt` 启动 token,粘贴到 `/owner`。

所有者拿到各自不同的、签过名的 HttpOnly、SameSite=Lax cookie,在远程 HTTPS 源上带 Secure。cookie 持续 30 天(服务端也有过期),按端口隔离,并通过私有的 `owner-key` 挺过重启。在远程源上登录的设备是远程所有者(`access: "device"`),所以 provider 登录和 SSH key 上传可用,铸造 owner token 不行;只有本地所有者能铸造邀请。访客分享是独立的、受会话限制。Radius 仍是单独的、经过认证的所有者传输通道;代理标记永远不是认证。

**Devices → Sign out on this device** 撤销这个 cookie,连同它的活动连接(本地会话的链接保留:本地会话共享一个 principal);其他设备保持登录。**Sign out all devices** 轮换签名 key,结束每一个所有者会话——远程和本地——连同它们的活连接和未兑现的链接;本地客户端用新 key 重新登录。单个撤销持久保存在私有的 `owner-revoked.json` 里。已准入的 agent 工作继续。

签名 cookie 的首次部署会轮换从前的 raw-key cookie secret 一次(`owner-cookie-version`):旧的 raw-key cookie 有意失效。部署后生成新的所有者链接。未兑现的邀请挺不过服务器重启;一个新的无头 token 取代 `owner-token.txt`。兼容的插件重载会保留它们。

## 提供商与 SSH 密钥

**Providers** 对每个所有者可用(本地、关联设备或 Radius),访客永远不行。provider 自有的 pi-ai 流程支持 API key 和 OAuth;凭据留在服务器私有的 `auth.json` 里。远程连接在有 device-code 方式时优先用它们。对浏览器回调流程,在 provider 标签页里完成登录,把它的 code 或最终重定向 URL 粘贴进 Providers。如果 OpenAI ChatGPT 落在一个访问不到的 localhost 页面上,从地址栏复制它的完整地址粘贴过来;页面不需要加载成功。Anthropic 显示一个待粘贴的 code。provider 登记的回调 URL 不变。

**Envs → Upload private key** 同样对每个所有者可用,本地或远程,访客永远不行。key 必须无口令且至多 16 KiB;它们私密地存放在 `<data>/ssh/keys/` 下,从不返回给浏览器。生成 key 和获取已有公钥对每个所有者也可用,访客不行。见[远程环境](docs/remote-envs.md)。

**Discord**(侧边栏 → More)用来设置 bot;会话的 sheet → Discord 把它链接到一个频道:那里的人通过提到这个 bot 唤醒沙箱化、锁定的会话,它的回答以回复的形式回来。见 [Pi on Discord](docs/discord.md)。

API key、粘贴的登录 code 和上传的 SSH key 会经过你的隧道或中继。用可信的传输通道。数据目录、owner-key/token/撤销记录、provider 凭据和 SSH key 都要保密;永远不要提交它们。

## 部署在代理后面(不用 HTTP basic auth)

让 p2 只留在回环上。保留公共 Host 头并转发 WebSocket 升级。配置 `P2_ALLOWED_HOSTS=your-domain` 和 `P2_PUBLIC_URL=https://your-domain`。在**每一个**请求上用固定标记覆写 `X-P2-Proxy-Secret`,例如 `1`。这个历史遗留的 header 名字还在,但它的值没有权威,`P2_PROXY_SECRET` 也不再使用。任何被标记/转发的 localhost 请求会被拒绝而不是拿到设备权限,哪怕 Unix socket 桥把它的网络对端变成 `127.0.0.1`。允许的公共主机不论标记如何都算远程;没有 owner/guest cookie 的访客只拿到一个最小登录页,没有应用资源、会话、WebSocket 或文件/上传访问。分享链接在没有所有者登录的情况下仍然可用。

现有 HTTPS 前端后面的 Caddyfile 示例(Unix 到回环的桥不变):

```caddyfile
:80 {
    reverse_proxy unix//p2/p2.sock {
        header_up X-P2-Proxy-Secret 1
        flush_interval -1
    }
}
```

移除 `basic_auth` 和旧的 secret 注入。不要把公共 Host 改写为 localhost。确保公共前端真的用 HTTPS;p2 把允许的公共主机当作 HTTPS 源。重启 p2 以应用 runtime/auth 改动,然后重载代理并铸造一个新的所有者链接。不要让多个服务器对着同一个数据目录跑。

## TUI 登录

TUI 启动器要求 **Node >=26.5.1**;服务器仍支持 Node 22.19+。在 slayer 上用 Node 26.11.1:`PATH="$HOME/node-v26.11.1-linux-x64/bin:$PATH" LD_LIBRARY_PATH="$HOME/node26-lib" npm run tui`(或调用 `~/.local/bin/node26 --import ./src/source.ts src/hosts/tui.ts`)。

```sh
npm run tui                          # local owner on http://127.0.0.1:$PORT (8788 when unset)
npm run tui -- https://your-domain    # prompts for an owner link if no valid cookie is saved
npm run tui -- https://your-domain --owner-link 'https://your-domain/owner#<token>'
npm run tui -- --radius               # through Radius: your only online server, or --radius <server-id>
```

用 `--radius` 时,TUI 经由一个用 `npm run radius:login` 登录过的服务器接入,从任何地方、不需要隧道或所有者链接。首次运行用 device code 把 TUI 签入 Radius(存在 `~/.pi/p2-tui/radius.json`);Radius 只准入该服务器的所有者。目前每个请求是各自独立的 Radius 连接,所以新的 server bundle 会在 10 秒内出现,而不是一个(见 [p2 notes](docs/p2-notes.md#tui-through-radius))。

在回环上,TUI 用数据目录的 owner key 以本地所有者身份登录(见[在本机登录](#在本机登录)),不需要链接提示,也不保存任何东西。没有可读的 key,或对着一个用别的数据目录的服务器时,它会说明原因并要一个所有者链接;代理标记不能用本地登录。对远程 URL(要求 HTTPS),在主机上取一个所有者链接,然后传 `--owner-link` 或在提示处粘贴它。TUI 只按源把它的 cookie 存在 `~/.pi/p2-tui/config.json`(0600,目录 0700;`P2_TUI_CONFIG_DIR` 覆盖它)。它从不存已消费的邀请。`P2_TUI_OWNER_LINK` 是传参的可选替代。链接必须与选中的源匹配,且 token 只放在 fragment 里。过期/被撤销的凭据在下次启动时重新提示。basic-auth 的参数、环境变量和保存的密码不再使用。如果一个活跃的远程 TUI 被撤销,重启它并用新链接登录。

### TUI isolation

服务器用 esbuild 打出一个自包含的 ESM,包含 pi-tui、Chord client、runtime 和它选中的 `plugins/*/tui.ts` facet,且只在它们的 TUI 依赖已被选中时(它们从不扩展后端选择)。启动器取回经过认证的 `/__p2_tui` manifest 和按哈希寻址的 bundle;它从不从访客的检出里发现或导入 TUI facet。成功的插件重载会重建 bundle。哈希变化就启动一个新 worker;只有就绪之后启动器才切换、恢复 UI 状态并终止旧 worker。`/reload` 也会要一个新 worker。网络掉线后重连到同一台服务器。

不受限的启动器独自拥有终端输入/缩放、WebSocket、登录和本地 cookie 存储。一个普通 Worker 以 `execArgv: ["--permission"]`、`env: {}` 和 V8 资源限制运行。它可信的 bootstrap 在从内存 data URL 导入 bundle **之前**就丢掉 `fs.read`、`fs.write`、`worker`、`net`、`child`、`addon`、`wasi` 和 `inspector`。Worker 的 stdout/stderr 被捕获并丢弃。堆快照/对象查询、worker environment-data/BroadcastChannel 访问、parentPort 暴露和进程信号/report 控制也被禁用。整个 worker fs/fs-promises 函数 facade 被关闭:继承来的数字描述符不得读 stdin,也不得绕过 stdout/stderr 捕获。权限剥离仍然保护 JSON/require/file 模块加载。按键绑定、主题和显示设置是访客自己的:启动器读 pi 的 `~/.pi/agent/keybindings.json`、`settings.json` 和 `themes/*.json`,加上 `~/.pi/p2-tui/prefs.json`,校验一个白名单子集,并把它作为数据发给 worker(不含路径、env 或命令);服务器的 `TuiPreferences`(`<P2_DATA_DIR>/tui.json`)只在它们之下提供默认值,从不提供特权绑定。worker 从不读文件。剪贴板写入、打开 URL、下载、外部编辑器和 Ctrl+Z 是启动器在授权下的动作(访客自己的按键,或在启动器绘制的屏幕里显示确切数据的确认);服务器代码不能自己挑访客的路径、读剪贴板或开浏览器。

所有 worker 输出经过一个严格的 64 KiB/帧终端过滤器:可打印文本、CR/LF/tab、SGR、光标/擦除、光标可见性、同步输出、bracketed paste、pi-tui 的替代屏幕和滚动区域。OSC(含剪贴板/标题/超链接)、DCS、APC/PM/SOS、kitty graphics、C1 控制符、未知模式和未完成的转义都被剥掉。Chord 帧原样经启动器的固定源连接中继。

**已接受的风险:拒绝服务。**恶意的服务器代码可能压垮或耗尽它的 TUI 进程。V8 的限制管住堆,不是每一种 native/ArrayBuffer 分配;启动器的 watchdog 每 100 ms 采样进程 RSS 和 ArrayBuffer,超过 512 MiB RSS 或 128 MiB 主线程 ArrayBuffer 就终止 worker。RSS 覆盖所有线程;ArrayBuffer 计数是线程局部的。采样不是硬性 OS 配额:快速分配/native 工作可能跑在它前面,内存耗尽可能影响宿主机。Node/runtime 漏洞仍不在范围内;保持 Node 打过补丁。没有 OS 沙箱。预期的权限边界拒绝机器读写、网络、子进程、继承的环境和终端转义;一台已连接的服务器对自己的 worker 保留完整权限。

### 在 slayer 上的所有者测试

从 `/home/badlogic/pi/apps/p2`(不需要重启服务器):

```sh
~/.local/bin/node26 --import ./src/source.ts src/hosts/tui.ts
# Loopback http://127.0.0.1:8788: local owner by the data directory's owner key, no prompt.

npm run owner-link -- https://p2.mariozechner.at
~/.local/bin/node26 --import ./src/source.ts src/hosts/tui.ts https://p2.mariozechner.at
# Paste the private printed link at the prompt. Ctrl+D exits.
```

不要公开所有者链接,也不要把它粘进日志。有效的已保存远程 cookie 在之后的启动中跳过提示。

## 配置

把 `<P2_DATA_DIR>/settings.json` 当文件编辑,或在 Settings 窗口里改(侧边栏主题开关旁的齿轮,仅所有者),它每次改动都立即存进文件。该窗口还有 Providers、MCP servers、Environments、Ports、Devices、Discord、Voice 和 Logs。有效的改动不用重启就热加载,进行中的请求保留它们的配置。在模型选择器里用 **Make default for new sessions** 设默认模型和思考级别。`ownerName`(1 到 40 个字符,无控制字符、`<` 或 `>`;默认 "Owner")是你的消息此后携带的名字;已写好的消息保持它们的名字。`detail`(1 到 4,默认 2)是 web 聊天展示一个回合的多少内容:1 只有回答,思考、agent 的文本和它的工具调用收在每回合一轮里;2 还有文本,思考和调用收在它们之间的轮里;3 还有思考(收起),只有工具调用的运行收成轮;4 思考全展开、每个工具调用各占一行,没有轮。`telemetry`(布尔,默认 `false`)记录 trace 和指标:服务器自己的、每个会话 worker 的和所有者页面的,存进 `<P2_DATA_DIR>/telemetry.sqlite`(7 天),在 Traces 面板读取(Settings,或命令 "Show traces"),也由 agent 的 `telemetry__*` code-mode 工具读取。它在每个请求上都耗 CPU 和存储,所以除非设为 `true` 否则关闭;关闭时,Traces 面板和这些工具说 "telemetry is off (settings.json telemetry)"。与其他键不同,它只在服务器启动时读一次:改动需要重启服务器。

**服务器名称。**服务器用设备的名字( macOS 上是电脑名,否则是主机名),每次启动重新读取。Settings、General 里的 **Server name** 给它一个自己的名字(一行,至多 63 个字符),存在 `<P2_DATA_DIR>/identity.json`(`{ "name": "Studio" }`);清空该字段就删掉这个文件,重新用设备的名字。Radius 在这个名字下显示服务器:服务器在每次连接时发一份,改名时立刻发一份。Radius 从不改它。

### 位置

一个会话在一个位置上工作:一台机器(本设备、一个 SSH 环境或一个沙箱)和它上面的一个文件夹。在 web UI 里由一个选择器选它:新会话屏幕的文件夹、会话顶栏里的位置(它会移动会话)和一个项目的文件夹:最上面是机器,选中机器的最近用过的五个文件夹(各会话的文件夹,含已归档的;点一个就用它,点它的箭头浏览它),然后是文件夹浏览器(点路径里的上级往上走,点铅笔输入路径),底部是 **Use**。后退在各文件夹之间退回。把会话移出沙箱会先询问。

### 项目

项目是你定义的一组会话,带一个默认位置(一台机器和一个文件夹),它们的新会话从那里开始。项目仅所有者可见、住在服务器上(在它的 store 里;较早的 `<P2_DATA_DIR>/projects.json` 被导入一次,之后不再读取)。web 侧边栏管理它们:

- **新建项目:**Projects 标题上的 **+**(或其 **⋯** 里的 **New project…**):选一个文件夹(在本设备或某个环境上),给它命名。
- **项目的命令:**它那一行的 **⋯**(悬停时显示),或触屏上不移动地长按:**Rename project…**、**Change default location…**、**Move project up/down**、**Archive project**(项目和它的会话进入 Archive;那里的 **Restore project** 把两者找回)、**Delete project…**(它的会话留下,不属于任何项目)。
- **顺序:**把一个项目的行拖到另一行的上方或下方(或用 Move project up/down)。触屏上长按拿起一行,然后移动它;不移动的长按打开它的命令。
- **归属:**一个会话属于你把它放进去的项目,从不按它的文件夹。新会话屏幕在位置上方显示项目:普通的新会话是 **No project**,它那一组的 **+** 是对应的项目;点它可以换选另一个(它的默认位置成为该会话的)。之后,用会话命令菜单里的 **Move to project…**,或把它的行拖到一个项目的组上(或拖到没有项目的会话上)。副本(`/clone`、`/fork`)保留它们来源的项目;`/cd` 和 `/move` 也保留。

项目为每台机器保留一个位置供 `/move`(下面)使用:它的默认位置是第一个;在某台机器上改它就替换那台机器的位置。TUI 的会话选择器按项目分组会话:

- 搜索为空时会话选择器是分组的:每个项目一行,它的会话在其下(最新的在前,子代理会话嵌在 threaded sort 里),然后是 **Other**,带 **+ New session** 和不属于任何项目的会话。已归档项目的会话显示在 Other 下、变暗,括号里带项目名;项目恢复后它重新归组。分组的列表总是显示每个会话(在那里 Tab 没有作用)。搜索是平的:在分组列表里输入即搜索所有会话,Tab 把它收窄到当前文件夹;已归档的会话和无项目的列表仍是平的,Tab 的范围(当前文件夹或全部)照旧。
- 项目行在选择器打开时在后台检查每个位置(`pi   mac ✓   david-pi …`;本设备显示为服务器的主机名):`…` 在检查,`✓` 可达,`?` 机器应答了但没有这样的文件夹,`✗` 机器不可达或没有配置这样一个环境。选中项目下方有一行说明每个不可用位置的原因(`mac: no folder ~/projects/x · gpu: no such environment`)。Enter 在第一个可达的位置上于该项目里开一个会话;左右键先选另一个位置。
- `/move <env>` 把正在看的会话移到它的项目在另一个环境上的位置(本设备是 `local` 或主机名),确认与 `/cd` 相同。单独的 `/move` 打开一个选择器,列出项目的所有位置,会话自己的那个标 `•` 为当前,其余在选择器打开时检查过(标记和原因与项目行相同);光标停在第一个其他可达的位置上。Enter 移到一个 `✓` 的位置(其他的不能选;当前那个只是关闭选择器),Escape 取消。当会话在它当前机器上位于它项目位置的下方时,如果目标有对应子文件夹就保留它(`.../pi/apps/p2` 到 `.../pi/apps/p2`),否则连同提示移到目标位置本身;这是只从路径读出来的,所以会话的机器不可达时 `/move` 也能工作。

**Web 侧边栏**(所有者)由 rollup 构成:把会话收进一个分区各一条的规则。最前面是没有标题的、不属于任何项目的会话;然后是 **Projects**,每个项目一组(它的文件夹图标,沙箱带锁),按你的顺序;再是 **Archive**,它的名字和数量(已归档的项目在它列表里排前)。一个会话出现在每一个收着它的 rollup 和组里,并在你打开它的那个位置被选中。侧边栏显示当下要紧的会话:置顶的、开着的、正在工作的、有未读回答或失败的,以及在该 rollup 窗口内活跃的(一个标题的 **⋯**:**Show sessions active within** 24 小时、默认 3 天、1 周或 Forever;同一个菜单把 rollup 上移或下移;无项目的会话保持 3 天并留在最前)。它没放进第一分区的会话排在最后一行 **N older** 后面,点开是它们的列表。一个项目的组总是显示,所以新项目的 **+** 总在;没有任何会话的 rollup 显示 **No activity**。

每个会话和子代理都是同一种条目:状态、名字、细节。状态是运行中 pi 的工作圆点(终端的 loader,放慢了),未读回答是蓝点(它的名字也加粗),失败是红点(它的 worker、一个操作,或它主对话的最后一次运行;点的 tooltip 说明什么失败了),空闲时什么都没有。会话的状态是它主对话的,需要你处理的东西排在前面:你还没读回答的会话即使子代理在干活也显示蓝点;它们的工作显示为 pi 的圆点,排在其年龄之前(多个同时运行时带计数)。名字在细节之前用 "…" 截断,细节是它的最后一条消息是多久以前的。有鼠标时,悬停条目(或用键盘聚焦它)把它的唯一动作放在年龄上方:运行中是 **Cancel**(圆圈里的叉),停掉它的运行(会话的 Cancel 也停它的子代理,不停 code mode 的一次性 agent,那些由它们的脚本拥有;排在被停止的运行后面的输入以草稿形式回到它们作者的输入框),空闲时是 **Archive**。触屏上长按条目打开它的命令菜单,里面有 **Stop run** 和 **Archive subagent**(会话的 **Archive session** 本来就有)。读写访客可以取消运行和归档子代理。点击一个会话打开它的主对话;它的子代理和一次性 agent 在下面,由名字后面的箭头显示或隐藏(打开一个子代理会把它们显示出来),已归档的子代理在它们自己的 **N archived** 行后面。它的 `/tree` 分支在树面板里,不在侧边栏。点击一组的行显示或隐藏它的会话;收起的组或 rollup 把它藏起来的正在工作、失败和未读的会话计数。顶栏的菜单按钮数出其他有失败或未读回答的会话。一个 rollup 的名字在主区域打开它的列表(`/list/<key>`),它后面的箭头显示或隐藏它的会话;在 rollup 的列表里,一个组的名字打开那个组自己的列表。一个列表容纳每个会话,窗口之外的排在其后、用次要颜色但仍可打开;组的 rollup(每个项目,有没有会话都算)按组分格,并可在该列表的会话内搜索;Archive 的列表搜索归档并在你打开时恢复一个会话。一个组的 **+**(在侧边栏行或列表上)在它里面开一个会话,用项目的默认位置,创建后加入该项目。命令菜单里的 **Open folder…** 列出会话工作的文件夹。会话行是链接,所以 Cmd/Ctrl 点击和中键在另一个标签页打开会话。rollup 的顺序、窗口和收起的 rollup 与组存在服务器上,每台设备相同。

**用代码造的 rollup。**向 Familiar 要一个分区("一个收着我还没读回答的会话的分区","把我的会话按包分组"):它写一个遍历每个会话的短脚本,预览它的返回,并用它的 `sidebar_rollups` 工具保存。脚本能看到每个会话的标题、文件夹、时间、状态、项目和未读回答,还能问搜索索引哪些会话的消息提到过某样东西("最近一天里 P2 被提到的会话")。该分区显示在 Archive 之前,窗口、置顶会话、列表页和搜索与内置 rollup 相同。当它的脚本读到的东西变化时 rollup 自动刷新(按文件夹分组的 rollup 不会因会话改名而重跑),或者每若干分钟一次,或只在手动时;它的 **⋯** 说明是哪种、上次检查是什么时候、上次运行为什么失败,不自动刷新的有 **Refresh now**。

`cacheWarming`(默认 `"idle"`,或 `"streaming"`、`"off"`)像 pi 那样让提示缓存保温:在一个对话最后一次请求的缓存条目过期之前(Anthropic 和 Radius 上的 Claude 是 5 分钟),p2 用一个 token 的回答再发一次该请求,只要这比重写缓存便宜。`"streaming"` 在运行流式输出时保温(最多一小时,例如长的工具调用期间);`"idle"` 还在主对话的运行回答后最多保温 30 分钟。这些刷新计入对话的成本。`stream.cacheRetention: "long"` 改写 1 小时的缓存条目(按两倍输入价格)。

### 语音模式

语音模式让你不动手和 agent 说话:输入框里的麦克风按钮(仅所有者)把你的语音流给一个语音服务,每句说完的话变成一条消息,agent 的回答逐句读出来。在回答上说话会打断它;"stop" 也会停掉 agent。开启时,对话的提示词要求简短的口头回答。只有 `<P2_DATA_DIR>/voice.json` 点名了一个语音服务时按钮才出现:

```json
{ "url": "https://voice.mariozechner.at", "token": "<the service's VOICE_TOKEN>" }
```

p2 盯着这个文件:写入、替换或删除它会在打开的页面里立刻显示或隐藏按钮,服务的引擎和声音在每次变化时重新获取(token 留在服务器上)。

语音服务是 `voice-server/`(Python,仅 CPU)。语音转文字:Silero VAD 和 Parakeet TDT 0.6B v3,保留检测到的语音开始前 750 ms 的音频(`VOICE_VAD_PREROLL_MS`),让轻的第一句活下来。语音:可选引擎,由 `GET /voices` 连同它们的声音列出:Supertonic 3(默认;声音 F1-F5、M1-M5)、Kokoro 和 Kyutai Pocket TTS。Voice id 是 `<engine>-<voice>`,例如 `supertonic-F1` 或 `pocket-alba`。`/speak/stream` WebSocket 把 16-bit PCM 块随生成随发送:Pocket TTS 流式约 80 ms 的块(slayer 上首段音频在约 50-80 ms 后),Supertonic 和 Kokoro 每句发一块(约 0.2 s)。`POST /speak` 返回 WAV。`server.py` 的 docstring 规定了协议。在 slayer 上服务从 `~/voice.mariozechner.at` 运行(`docker compose up -d`,token 在 `.env`);用 `docker build -t p2-voice apps/p2/voice-server` 重建。浏览器从不直接到达它:p2 为已登录的所有者代理 `/voice/listen`(WebSocket)和 `/voice/speak`。

## 测试

```sh
npm run check
npm test
```

文件补全测试需要构建好 daemon(`npm --prefix ../../packages/env run build:daemon`)。测试用假 provider、临时数据/工作区和端口 0。浏览器测试用 `CHROMIUM_BIN`;daemon/SSH 测试在前提不可用时跳过。在 Android(Termux)上,除非 `P2_BROWSER_TESTS=1`,浏览器测试被跳过:Chromium 的进程加上一个测试的 p2 服务器和 worker 超过 Android 32 个子进程的限制,它的 phantom process killer 随后会杀进程,包括正在跑的 p2。`P2_BROWSER_TESTS=0` 在别处也跳过它们。不需要真实 provider 登录或付费请求。
