# Pi Roam

[English](README.en.md) | [简体中文](README.md)

每人一个 Pi:你机器上的一个服务器、每个会话一个 worker,以及运行它的命令 `pi-roam`,构建在 Chord 和 Durable 之上,面向目标 API(`docs/target-api.md`)。这里是它的基础(服务器、会话 worker、命令、插件导入的 API)和它的内置插件(`plugins/`,见下)。更多的种类和应用也是插件。Node 26.15.1 或更新;页面需要带 Navigation API 的浏览器(Chrome 102、Safari 26.2、Firefox 147 或更新),在没有这种浏览器的机器上会如此说明。

## 命令

```text
pi-roam                 start the Pi's server in the background unless it runs; print its port (and, with a sign-in
                        plugin, an owner link)
pi-roam server          run the server in the foreground
pi-roam status          whether it runs: its port, pid, data directory, version, start time and session workers
pi-roam stop            stop it; returns once it is gone (after --wait seconds, at least 1, it kills it and the workers
                        it names)
pi-roam restart         stop, then start in the background
pi-roam apply           build the plugins changed since the start or the last apply, roll them out, and name the base
                        files changed since the start ("restart needed": `pi-roam restart` applies them)
pi-roam list            the Pis on this machine and their state (--json: as one JSON object, for the apps that read it)
pi-roam paths           where the Pi keeps its files (--json: as one JSON object)
pi-roam config [check]  its config files: each layer's sources, what they may show, problems and what each owner did
                        with each entry; check reads everything again and waits for the owners (exit 1 on a problem);
                        --json
pi-roam plugin new      make a plugin repository in a new folder (--name, --description, [--title], [--release <release>]),
                        outside every plugin root, and add it to the running Pi as a plugin source (no Pi running: made
                        here, then `pi-roam plugin install <folder>` after a start); the guide is
                        docs/writing-plugins.md
pi-roam plugin check    check a plugin's repository (the working folder by default) as Pi Roam would load it, no Pi
                        asked: one line per finding (--json: the findings), exit 1 on an error
pi-roam plugin off|on   turn plugins off or on in the running Pi (--only: the named ones alone); refused with why when
                        another plugin needs one or one needs another; a stopped Pi takes pi.json's plugins.off and
                        plugins.on
pi-roam plugin list     the running Pi's plugins: where each comes from, on or off, what locks it (--json: for programs)
pi-roam plugin install <source> [--yes]
                        install a plugin source (npm:, git:, a git URL, a folder) on the running Pi: it shows what it
                        found and asks first (--yes: doesn't)
pi-roam plugin remove|update|retry [<source>]
                        remove an added source, update one (or every source with an update), try one again
pi-roam plugin check-updates|sources [--json]
                        every plugin source with its version and state; check-updates asks their registries first
```

`--pi <name>` 指名一个 Pi;不带选项时是名为 `default`、端口 8799 的默认 Pi。Pi 把每种文件放在其系统放置它的地方(每个 Pi 工具共用的布局:[pi-env 的 docs/paths.md](../../packages/env/docs/paths.md));`pi-roam paths [--pi <name>] [--json]` 说明位置:

| 内容 | macOS | Linux |
| --- | --- | --- |
| 配置:`pi.json`、`plugins/`(你写的东西) | `~/.config/pi/server/<name>` | `$XDG_CONFIG_HOME/pi/server/<name>` |
| 数据:它的 store、登录和 socket(数据目录);`plugin-sources/` 和 `plugin-copies/`(`sources`、`copies`) | `~/Library/Application Support/Pi/pis/<name>` | `$XDG_DATA_HOME/pi/pis/<name>` |
| 状态:`logs/server.log` | `~/Library/Logs/Pi/pis/<name>` | `$XDG_STATE_HOME/pi/pis/<name>` |
| 缓存:Node 的编译缓存 | `~/Library/Caches/Pi/pis/<name>` | `$XDG_CACHE_HOME/pi/pis/<name>` |

在 Linux(以及除 macOS 外的每个 POSIX 系统)上,一个绝对路径的 `XDG_*` 变量挪动它那一类;未设置时,默认是 `~/.config`、`~/.local/share`、`~/.local/state` 或 `~/.cache`。macOS 上不读任何变量(从 Finder 启动的应用看不到 shell 的变量,且命令和 Mac 应用必须在同一个地方找到一个 Pi)。每个 Pi 还加载 `~/.config/pi/plugins` 的插件(config 家族文件夹,每个 Pi 工具都可读);同名两个插件时,Pi 自己的那个加载,另一个在 Plugins 页上列为问题(Chord 的发现报告它丢下的每份副本)。agent 的文件(`AGENTS.md`、`mcp.json`、`skills/`、`prompts/`)在 agent 工作的每台机器的 home 里的 `~/.config/pi`,Linux 上也是(Windows 上是 `%USERPROFILE%\.config\pi`)。`--dir <path>` 把一个 Pi 的全部放在一个目录里(它的日志在 `logs/`,它的缓存在 `cache/`),它的插件只在那里的 `plugins/`。本设备上 agent 的工具被告知不要碰数据和状态目录;配置不隐藏,所以 agent 可以处理你的插件(用 `--dir` 时它在数据目录里,于是也被藏起来了)。

Pi 的每个目录(配置除外)在每次启动时被设为私有,且当它的父目录不是 owner 或 root 的、或在没有 sticky bit 的情况下每个用户都可写时被拒绝(只检查那个父目录,不查它上面的祖先:ERNDL-1059)。配置是你的:Pi Roam 读它,从不往那里写、创建或对任何东西 `chmod`(home-manager 做出的只读文件夹没问题);它创建的只有一样东西:缺失的插件根,0700,放在你可写的某个文件夹下。别人可写的配置文件夹、配置文件或插件根,或除你自己私有组以外的组,都被拒绝:那里放着服务器读取和运行的东西,所以检查里面有什么,然后对它 `chmod o-w`(或 `g-w`)。socket 路径在 macOS 上至多 103 字节,Linux 和 Android 上 108 字节;数据目录的 socket(`<data directory>/supervisor.sock`,最长的那个)更长时,Pi Roam 经一个指向数据目录的短链接 bind 并连接它们,macOS 上在用户的临时文件夹里,别处在 `$XDG_RUNTIME_DIR`(没有它时这样的数据目录被拒绝)。Pi 在 `pi.json` 指了一个 `port` 时就在它上面监听;否则默认 Pi 以外的每个 Pi 在首次启动时取一个空闲端口,保存在它的数据目录里(`port.json`)。`--port <n>` 为一次启动指定端口。
**配置文件**(`pi.json`,以及插件声明的文件:`mcp.json`、`models.json`、`keybindings.json`)从 Pi 的配置文件夹和机器的设备策略读取:Linux 上是 `/etc/pi/<file>`,然后 `/etc/pi/<stem>.d/*.json`;macOS 上是 `/Library/Application Support/Pi/…` 和管理偏好设置 `com.earendil.pi`(键 `Policy`,对应 `pi.json`);Windows 上是注册表值 `HKLM\SOFTWARE\Policies\Pi\Policy`。设备策略文件必须是 root 的(macOS 上:也可是 `admin` 组的),且其他谁都不可写,途经的每个链接和文件夹都算在内。读不出或校验不过的设备策略 `pi.json` 拒绝启动,并给出文件、其中的位置和原因。它的 `plugins` 段说明哪些插件加载(`ownFolder`、`sources`、`allowSources`、`required`、`deny`;target §28):它在每次启动时读取,所以一次编辑在下次重启时生效(Plugins 页说明会改什么)。admin 的文件夹来源在其整个路径上都必须只是 root 的。设备策略的 npm 和 git 来源在启动时安装,在任何东西加载之前:带一个新来源的首次启动需要网络,没有网络(且没有更早的副本)时失败,并说明是哪一个。NixOS 用 `environment.etc."pi/pi.json".text = builtins.toJSON { … };` 写这个文件。admin 原子地替换文件(改名、换链接,像 NixOS 和 home-manager 那样):看到写到一半的编辑就等半秒,绝不超过。`pi.json`、`keybindings.json` 和 `models.json` 接受 `//` 注释和尾随逗号。

不指文件夹的会话在 This device 的 home 文件夹里工作:服务器用户的 home(POSIX 系统上是 `os.homedir()`,即 `$HOME`;Windows 上是 `%USERPROFILE%`)。文件夹保持其机器的拼写(`/home/anna`、`C:\Users\anna`)。

旧布局(`~/.pi/p4/<name>`)的 Pi 不会替你搬:停掉它,然后把 `pi.json` 和 `plugins/` 移到它的配置目录,`logs/` 移到它的状态目录,vault 的密钥文件夹(`~/.pi/p4/.<name>.secrets-key-*`)放在它数据目录的旁边,其余移到它的数据目录本身,位置如 `pi-roam paths --pi <name>` 所列;它的缓存可以不要。Mac 应用随后再登录一次(它按数据目录保存网站数据)。`~/.pi/p4` 里 agent 的文件(`AGENTS.md`、`mcp.json`、`skills/`、`prompts/`)也要手动搬,搬到 agent 工作的每台机器上的 `~/.config/pi`。

命令经数据目录里的一个 socket(`server.sock`;该目录是私有的)和它 Pi 的服务器说话,不走 HTTP,也不发 token:信任边界是操作系统用户。owner 用户的每个进程都可以 stop 或 apply(owner 的程序、插件、agent 的工具);其他用户不能。在 Windows 上 socket 是命名管道,它的名字任何本地用户都能占:那里服务器在命令询问之前用数据目录里的一把密钥证明自己,所以别的用户可以挡住一个 Pi 启动,但绝不能冒充它应答。Pi Roam 能在 Windows 上运行,且每个命令先说 "Pi Roam on Windows is in progress (ERNDL-1059)":必须杀的 stop 一次结束每个进程(那里没有进程组,也没有优雅的信号),SSH 主机用同样的话拒绝。内置密钥库在那里能用,它的密钥不加密、放在数据目录旁边,只受配置文件的访问列表保护,命令也会这么说。

必须杀掉一个停不下来的服务器时,stop 会杀掉它 status 列出的会话 worker。完全不应答的服务器什么都不列:它的 worker 在它消失后随之结束,除非它们也卡住了。

后台服务器在一个监督进程(supervisor)下运行,崩溃后它再启动(存储失败的服务器为此带着错误退出),服务器请求重启时它也立即重启(owner 在 Plugins 页上的 Restart);它打印的内容在状态目录的 `logs/server.log`(`pi-roam paths` 给出名字;用 `--dir` 时是 `<dir>/logs/server.log`)。

## 会话 worker

会话的 worker 在有人持有它上面的对象且路由放行时启动:服务器自己的代码总是放行,其他人只在会话的 agent thing 放他们进来时(`SessionAccess`,由基础声明、sessions 插件服务;`docs/sessions.md`)。一个 worker 从不触及另一个会话的 worker。runner 插件为每个会话 fork 一个进程,空闲时间后停掉它,并让 worker 崩溃(或丢了链接)的会话失败,直到一次 retry 或 apply;停住的会话保持停住,直到一次 retry,apply 也算。

## 插件

插件只经 Pi Roam 的 API 导入它:基础的入口点 `@earendil-works/pi-roam/v1`(每种主机)、`/v1/server`、`/v1/worker`、`/v1/web`(旁边是 `/v1/web/kit`,供基础的组件实现),以及内置插件的契约 `@earendil-works/pi-roam/v1/<plugin>` 和 `/v1/<facet>/<plugin>`(`package.json` 的 `exports` 模式对应到 `plugins/<plugin>/contract*.ts`),各自作为一份副本打包进它的导入者,所以改一个就是一次重载;web facet 还有页面的宿主包,用 Pi Roam 的版本(`docs/plugins.md`);它自己的测试还有 `/v1/testing`(`testPlugin`:一个 facet 按生产构建的方式构建,在自己的主机上;`testServer`:带内置插件和被测插件的真服务器,worker 作为进程,客户端以测试指名的任何 principal 登录;`workerScripts`:一个根的 worker 脚本按 Pi 构建它们的方式,供 runner 或 wrap 的测试;`openPage`:页面测试的服务器和无头浏览器,以一个人登录)。本包随带 API 的类型和源码,以及宿主包的类型,所以这个仓库之外的插件对着已安装的 Pi Roam 做类型检查,并运行它的测试。`pi-roam apply` 加载改过的插件。对基础的编辑(`src/`,含 API 的模块)从不在线加载:apply 把它的文件列为需要重启(checkout 的基础在首次 apply 时记录;发布不记录,它的代码随升级变化)。

## 在仓库里

- `docs/`:从 `docs/README.md` 开始;我们的工作方式,`docs/process.md`;从一个运行在你 checkout 里并改动它的 Pi 开发 Pi Roam,`docs/developing.md`。
- `src/`:基础代码(重启会变),只有插件加载前必须存在的东西:进程入口(`bin.ts`、`server.ts`、`worker.ts`、`supervisor.ts`)、Pi 和它们的数据目录(`files.ts`)、充当锁和命令通道的 socket(`local-socket.ts`)、Pi Roam 是什么(`app.ts`:它的 API、种类和 principal)、API(`src/api/v1/`),以及 things 层(`src/things/`:种类、workspace、人和组、tick、World、列表,以及页面的注册表、视图宿主和视图顺序,由核心 facet `pi.things` 服务;`docs/things.md`)。
- `plugins/`:其余的一切,每个插件一个目录:`runner`(每会话一个进程);`control`(命令的 `apply` 和 owner 的 `ControlPlugins`);`things`(things 层的页面和组件:Settings、Share、添加、邀请、管理和移动对话框,人和组的页面);`sign-in`(经 token 的登录,从不用 cookie,owner 链接和邀请页);`auth`(外部登录流程、尝试及其表单,在 Pi 自己的回调上截住的浏览器返回);`harness`(会话 worker 上 agent 的运行时:Durable 加各种类的部分和工具、`thingHarness` 和 `thingTools`,以及 agent 的 things 工具;agent 工具接口,一个地方的 Settings 在该标题下归组给 agent 工具的每个种类,还有 code mode 的种类);`context`(上下文工具:agent 对自己会话更早消息的搜索和读取,以及交接);`sessions`(会话 workspace 种类和它的 agent thing);`transcript`(一次对话,以及页面上的转录本和输入框,含它的部件:按钮、补全和文件如何附着;对话的文件拖放区);`mentions`(提及类型:输入框里的 `@`,存进输入并在发送时为 agent 展开的提及,人和 agent 是第一种);
  `markdown-documents`(agent 和人同时在线写和编辑的 Markdown 文档,以及一个人对某文档的评论被送到会话的 agent);`canvas`(人和 agent 一起勾画的共享画板:带框、旋转和样式的条目,谁通过 Chord 的 presence 开着哪个画板,光标和正在画的东西作为事件,它的管理者保留的快照,一个人的选择被送到会话的 agent);`tools`(编码工具:read、write、edit、bash,它们的输出上限,以及文件工具的卡片);`model-tools`(agent 的 `classify` 和 `generate_images`,跑在它们的模型提供商提供的图像和分类器模型上,`models` 列出它们,由两个开关控制;Pi 不附带任何模型);`files`(从会话访问一台机器的文件:服务器上的 `Files`、下载、页面和上传路由、Files 面板和 File 面板、任何插件添加的查看器 `FileViewers`;输入框的附件,上传到会话的 uploads 文件夹;在新建会话页面上留到首次发送,然后上传进它创建的会话);`html-widgets`(agent 写的 HTML widget,每个版本都保留,各自经 widget 路由显示在自己 origin 的沙箱框里,HTML 本身只归 agent;agent 的 `frames`(谁开着哪个 widget)和 `run`(在开着的框里跑代码);widget 的 `pi.send` 到会话的 agent,画在转录本里;开着的 widget 遇到的错误到达 agent 的下一次请求,并带上报告者);`terminals`(会话的终端,由机器的 pi-env daemon 保住,使程序比页面、apply 和重启活得久:服务器上的 `Terminals` 和 attach socket、agent 的 `terminal__*` 工具、聊天下方的 Terminals 面板、一台机器 Settings 里运行中的终端);
  `vcs`(作为评审的版本控制:会话的仓库栈,从其基础分支到工作副本,一个范围的文件和 diff 在 Changes 面板里,用页面的 Shiki 着色,词级改动被标记,统一或分栏显示;会话的评审评论,一个人的草稿作为一条消息送给 agent,agent 的 `review__*` 工具;后端的注册表 `VcsBackends`);`git`(git 后端:加固过的 `git` 在会话的机器上运行);`prompt`(指令:人写的一段话到达 agent 的提示词;AGENTS.md 文件:服务器和会话机器上的 `AGENTS.md` 文件进入 agent 的提示词,由三个开关控制,一个在 Pi 里预置;技能:会话机器上的技能列进 agent 的提示词并由 `@` 提供,由两个开关控制,一个在 Pi 里预置;提示模板:人在会话机器上挑的模板,由两个开关控制,一个在 Pi 里预置;Settings 在该处列出这些文件、技能和模板);`docs`(agent 的 `identity` 段,Pi 和 Pi Roam 是什么,以及它们的 `pi__docs__tools__list` 和 `pi__docs__tools__read` 工具,覆盖 Pi Roam 随包发布的文档(`pi:<topic>`)和每个插件的 README 与 `docs/`);`environments`(机器接口、This device、机器规则、机器连接的保管者、从一台机器发出的 HTTP 请求);`ssh`(SSH 主机种类:它的连接、密钥、owner 的 ssh 别名);
  `mcp`(MCP 服务器种类:Pi 的服务器经 HTTP 或作为 This device 上的一个程序连去的 Model Context Protocol 服务器,它的状态和工具、给它命名工具的别名、HTTP 服务器的 OAuth 登录保存在 Secrets、它的工具进 agent 的 code mode;MCP 文件种类(Settings 里的 "mcp.json"):`mcp.json` 文件里的服务器、会话机器的 `~/.config/pi/mcp.json` 和项目的 `.pi/mcp.json`,在 agent 工作处运行(在那里启动的程序,或从那里可达的地址,它的登录是 MCP 文件那套东西的,由会话的 Settings 做出,Settings 里为同一服务器添加的 MCP 服务器被改用),由两个开关控制,一个在 Pi 里预置;会话的 Settings 列出它们和它们的状态,以及未加载的条目和原因;两者都是:工具还在来的服务器列为 connecting,脚本对它的调用会等它);`radius`(Pi 经浏览器或设备码对 Radius 的唯一登录、Global → Radius 连接、`RadiusAccess`;Radius 的模型有单独的开关,该插件自己的一个模型提供商种类列出 gateway 为组织提供的模型(每四小时和按 Refresh 刷新),以及它的 MCP 服务器,两者都用那个登录;有自己的登录的 Radius 模型提供商各自独立登录;Radius 机器,从 owner 在 Radius 的机器同步而来;远程访问,owner 经 Radius 打开这个 Pi,开关打开后生效;This device 的转发载体,它的转发保存在插件的 store 里并经那条链接携带,以及 Radius 机器的转发载体);
  `ports`(端口转发:一台机器某端口上的程序经一个它自己的地址到达,对 owner 私有或公开;按机器种类的载体注册表,它不懂中继);`public-address`(Pi 除 localhost 外应答的主机名,一个在 Pi 里预置的 Public 地址,由 HTTP 准入跟随);`providers`(模型提供商接口和它的种类);`shell-env`(服务器机器上登录 shell 的环境,随其启动文件变化而跟随,供 owner 的 `$NAME` 键和头值用);`secrets`(加密和封存的值、默认的文件密钥库,以及迁移到 macOS Keychain 或插件密钥库);`backup`(备份目标、上传、恢复,以及一次恢复在恢复后的 Pi 之上带过来什么);`search`(数据目录下 `server/search.sqlite` 里的派生转录索引,只在服务器启动时创建或替换,不进 Radius 备份;人的会话搜索和 worker 的历史搜索都在它之上);`layout`(面板网格);`preferences`(带版本的个人值、它们的控件,以及插件加到个人设置里的段落);`chrome`(页面的外框、标题栏和应用磁贴、个人的设置、个人外观和语言);`home`(home 应用:新 Pi 的家、Pi Roam 简介、应用磁贴和首次启动卡片);`host-bridge`(通往桌面应用和 Radius shell 的通道的页面一侧、没有登录的页面用来告知其宿主的脚本 `signed-out.ts`,以及每个宿主测试加载的 fixture `spec/fixture/`);`coding`(编码应用和它的 workspace 种类);`debug`(Session Info,默认关:会话的一个面板,带它 worker 的概览、它运行的追踪、生效中的提示词和上下文、它的活动任务,以及它存的每个文档和条目);`translations`(内置插件的其他语言的目录,每种语言一个文件夹)。
- `test/`:基础和整体的测试(一个进程里的主机拓扑、对真进程的端到端、命令、发布、一份副本基础被编辑后的 apply)、它们的支撑(`topology.ts`、`support.ts`、`until.ts`、`copied.ts`、`mutate.ts`:变更检查的运行器)和测试的插件(`test/plugins/`);一个插件自己的测试在它的 `test/` 文件夹里。
- `bench/`:基准(`skeleton.ts`、`runner.ts`、`route.ts`、`apply.ts`、`things.ts`、`lists.ts`、`archive.ts`、`environments.ts`、`providers.ts`、`harness.ts`、`codemode.ts`、`sessions.ts`、`session-lists.ts`、`transcript.ts`、`backup.ts`)、它们的结果格式和读数(`bench/support/`)、它们的插件(`bench/plugins/`),以及 `npm run bench:compare`,一个基础 ref 对本 checkout 的 A/B(`bench/compare/`);它们的测试在 `bench/test/`(`npm run test:bench`)。

英语以外的语言由内置的 `translations` 插件在语言偏好里自动提供。它的 web facet 为其他插件向 `Translations` 贡献目录,不动它们的英文目录。`npm run check:translations` 列出内置目录里每种语言未翻译的键;`npm run translations:english` 打印英文文本(`-- --missing <locale>`:只列一种语言缺的那些)。

从本目录出发,Node 26.15.1 或更新:`npm run check`、`npm test`、`npm run bench:compare`(`docs/testing.md`);`node --conditions=source --disable-warning=ExperimentalWarning src/bin.ts start --pi <name>` 在其监督进程下从源码运行一个 Pi(前台的 `server`),即 `docs/developing.md` 的循环。本地发布(Pi Roam 在仓库外按将发布的样子的构建、打包和安装,然后测试):从仓库根目录,`npm run release:roam:local -- --out /tmp/pi-roam-release --force [--bench]`;命令随后是 `/tmp/pi-roam-release/pi-roam`。
