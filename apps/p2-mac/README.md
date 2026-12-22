# p2-mac(原型验证)

[English](README.en.md) | [简体中文](README.md)

p2 的原生 macOS 应用。它有两部分:

- **菜单栏项目**:找到或运行本地的 p2 服务器。
- **窗口**:在 WKWebView 里显示 p2 的 Web UI,以本地 owner 身份登录,不用粘贴 token。

它是 AppKit + WKWebView,需要 macOS 14 或更高版本,没有依赖。计划是会话产物 `pi-desktop-plan`。

## 构建和运行

```sh
cd apps/p2-mac
./scripts/build-app.sh            # build/Pi.app (debug, ad-hoc signed); CONFIG=release for an optimized build
open build/Pi.app
```

也可以用 Makefile:针对本仓库的 `apps/p2`,在前台构建并运行应用:

```sh
make run          # its own server, local only: port 8798, data in ~/.pi/p2-mac/local (FAKE=1: faux provider)
make run-radius   # its own server connected to Radius: port 8799, data in ~/.pi/p2-mac/radius (signs in on first use)
make attach       # the p2 already running on 127.0.0.1:8788 with ~/.pi/p2
```

开发构建不带 p2。首次启动时,在菜单栏项目里选一个 checkout(**Choose p2 Checkout…**)。它可以是 pi-mono 根目录或它的 `apps/p2`,依赖已安装。应用随后在那里运行 `node --import ./src/source.ts src/hosts/server.ts`。

如果该端口上已有 p2 在应答,应用就改为采用它:连接那个服务器,并在它以 dev 模式运行时能够重启它。

菜单栏项目里的 **Server** 列出这台 Mac 上运行的 p2 服务器,通过它们的回环监听器、`/health` 以及进程的 `P2_DATA_DIR` 和工作目录找到。选中一个(比如你 dev checkout 在 8788 上的)后,应用就用它:从不启动或停止那个服务器,并在它以 dev 模式运行时通过 `dev.sock` 重启它。**Run Pi from …** 切回应用自己的服务器。

### 夜间构建

`.github/workflows/p2-mac-nightly.yml` 每晚从 main 上通过 CI 的最新提交构建应用,并发布到 pkg.earendil.com:应用 `pi-mac`,频道 `nightly`。任何人都能下载,无需登录:

```
https://pkg.earendil.com/-/apps/pi-mac/nightly/download
```

打开 DMG,把 Pi 拖到 Applications。构建不需要安装任何东西:

- **内置 p2 和 Node:**`scripts/package-app.sh` 把该提交的 p2 放进 `Contents/Resources/p2`。这份副本包含根 tsconfig、p2 链接的 workspace 包(`src`、`package.json`、它们自己的 `node_modules`)、`apps/p2` 和生产用 `node_modules`,模型数据已水合。官方 Node 构建按固定哈希校验后放进 `Contents/Resources/node`。除非选了 checkout,应用就用这份副本和这个 Node 运行(`ServerConfig.bundled`)。**Use This App's Pi Instead of the Checkout** 回到它。服务器从不写进 bundle。
- **更新:**Sparkle(`Updater.swift`)每天检查频道的 appcast,在 Pi 退出时安装新构建。**Check for Updates…**立即检查。DMG 用 Sparkle 的 EdDSA 密钥签名,其公钥半边在 Info.plist 里。appcast 来自 pkg.earendil.com(它的 `src/apps.ts`)。
- **数据备份:**新构建第一次对某个数据目录启动它的 p2 之前,应用先把该目录克隆到 `<data>.backups/<上一个构建>`,因为 p2 的数据格式会不通知就变化。它保留三份(`DataBackup.swift`)。
- **签名:**有 `SIGN_IDENTITY` 时,bundle 里每个 Mach-O 文件(Node、esbuild、Sparkle 的辅助工具、应用本身)都用 hardened runtime 签名。Node 拿到 JIT entitlements(`scripts/node.entitlements`),应用拿到麦克风(`scripts/app.entitlements`)。DMG 经过公证(notarize)并 stapled。没有 `SIGN_IDENTITY` 时,构建是 ad-hoc 签名,不带 hardened runtime。
- **版本:**`CFBundleVersion` 是该提交的 UTC 分钟数(`202611180023`),Sparkle 按它排序。短版本号是它的日期(`2026.11.18`),`PiCommit` 保存 SHA。
- **冒烟测试:**`scripts/smoke-app.sh` 在空白环境里启动签名 bundle 的服务器,并等待 `/health`。

工作流的签名凭据放在 GitHub environment `p2-mac-release`。`scripts/release-secrets.sh` 来设置它们:生成 Developer ID 密钥及其 CSR,把 Apple 证书转成 .p12,用 notarytool 检查 App Store Connect API key,并在登录钥匙串里生成 Sparkle 的密钥(账户 `pi-mac`)。每一项都直接进 `gh secret set`,从不经过终端。自己运行它,不要通过 agent。

在本地构建一个(ad-hoc 签名,无更新器):`./scripts/package-app.sh`,它写出 `build/dist/Pi-<day>-<version>.dmg`。有 `SPARKLE_PUBLIC_KEY` 时应用获得 feed,有 `SPARKLE_KEY_FILE` 时 DMG 为它签名。脚本头部列出每个变量。

### 设置

每项设置都是一个 user default(`defaults write com.earendil.pi <key> <value>`)。测试运行时,环境变量可覆盖其中大多数:

| 默认项 | 变量 | 默认值 |
|---|---|---|
| `checkout` | `P2MAC_CHECKOUT` | 应用自己的 p2 副本(打包构建),否则无 |
| `node` | `P2MAC_NODE` | 应用自带的 Node 和它自己的 p2,否则是登录 shell PATH 上的 `node` |
| `port` | `P2MAC_PORT` | 8788 |
| `dataDir` | `P2MAC_DATA_DIR` | `~/.pi/p2` |
| `mode` | `P2MAC_MODE` | `start`(`dev`:开发模式的监督进程) |
| `fake` | `P2MAC_FAKE` | 关(`1`:faux 提供商) |
| `source`、`attachedPort`、`attachedDataDir` | `P2MAC_ATTACH`(一个端口;此时 `P2MAC_DATA_DIR` 是它的数据目录) | 应用自己的服务器 |
| `appearance` | 无 | `system`(`light`、`dark`) |

`P2MAC_DIAG_DIR` 让每次完成的页面加载把 `page-N.json`(页面看到的内容,含其主题)以及页面和窗口的快照(`page-N.png`、`window-N.png`)写进该目录。若同时有 `P2MAC_DIAG_BRIDGE=<preference>`,第一个页面会驱动 host bridge 一次(`bridge-N.json`):它读并设置该偏好,检查事件;无效值、页面内的一个 frame 和另一 origin 上的一个页面都被拒绝;在 View > Appearance 里选 System;把 p2 的主题按钮点两下再双击它;再改四次主题(p2 的按钮和 bridge,两种方式各来),每次改动后用 `screencapture` 在 0、80、160 和 300 ms 抓取窗口(`fade-N-*.png`,页面里盖一个毫秒时钟,页面的 view transition 计时在 `bridge-N.json` 里);并带着过期的已存主题重新加载,重载的记录又把它移除。抓取会把窗口提到其他应用的窗口前面,需要终端的 Screen Recording 权限。

服务器的输出写到 `~/Library/Logs/Pi/server-<port>.log`,菜单栏项目用 **Show Server Log** 打开它。

### 在运行中的 p2 旁边试跑

这次运行不碰你真实的数据和端口:

```sh
mkdir -m 700 /tmp/p2mac-data
P2MAC_CHECKOUT=~/Development/pi-mono/apps/p2 P2MAC_PORT=8798 P2MAC_DATA_DIR=/tmp/p2mac-data P2MAC_FAKE=1 \
  build/Pi.app/Contents/MacOS/Pi
```

Ctrl-C 像 Quit 命令一样退出它,Quit 也会停止它的服务器。只用来运行 p2 的 checkout 需要在根目录执行 `npm install --ignore-scripts` 和 `npm run hydrate:model-data`。

## 工作原理

- **窗口与 brain 标签页**(`PiWindowController.swift`、`BrainTabBar.swift`、`BrainDirectory.swift`):
  - 应用登录到 Radius 时,每个窗口的标题栏行都有一个原生标签栏。它显示 Radius shell 的 brain 标签页:相同的集合、顺序、标签、组织前缀、"Shared · …"和离开中的 brain 的变暗效果,样式仿照 Elanor 的标签页。
  - 标签栏属于窗口且从不重载;它下面,每个 brain 有自己的页面(`BrainPage.swift`),窗口让最近的几个保持存活。
  - 点击就地切换,⌘1–9(Window 菜单)也一样。Cmd 点击、中键或把标签拖出标签栏,会在新窗口里打开那个 brain。
  - 本机的 brain(用其数据目录里 `radius.json` 的服务器 ID 匹配)直接加载,并标一个笔记本电脑图标。其他 brain 加载 Radius 为它们准备的页面。
  - 未登录:没有标签栏;窗口在窗口按钮下方显示本机的 brain。
- **Radius**(`RadiusAccount.swift`、`OAuthLoopback.swift`):Radius 提供 Pi 列表和打开远程 Pi 的授权(grant);应用不加载 Radius 的页面。
  - **一份凭据,与本机 Pi 按 1:1 共享:**磁盘上的 `<P2_DATA_DIR>/radius.json`,不用 Keychain。Pi 用它连接 Radius;应用用它列出标签页。
  - 菜单栏项目里的 **Sign In to Radius…** 像 Pi 自己的 `radius:login` 一样登录(client `pi-gateway`,scope `gateway offline_access`),但走系统浏览器(PKCE S256,回环重定向到一个空闲端口;绝不在 webview 里)。凭据写进 radius.json,为同一个 gateway 保留 Pi 的服务器 ID,Pi 在 30 秒内连上。
  - **刷新:**Radius 不轮换 refresh token,所以应用和 Pi 各自独立刷新。应用每次调用前读文件,并把刷新后的 token 写回。
  - **标签页:**应用每 5 秒轮询 `GET /v1/pi/servers`(任何 gateway bearer;只属于该 token 的组织)。`404 pi_shell_not_enabled` 表示没有标签栏。云端 Pi 还没有标签页。
  - **其他 Pi**以各自转发的 origin(`https://<label>.rdtun.com`)加载标签页的页面。来自 `POST /v1/pi/servers/{org}/{server}/open?path=` 的一分钟授权(从 Radius 请求,那里还没做好)变成一个 view cookie,有效期 12 小时。页面打开期间,应用每 6 小时用新授权续一次(失败后 5 分钟重试),授权交换时不带路径(origin 此时回 204 并带上 cookie,而不是重定向到页面),再把新 cookie 放进页面的 store(`ViewCookie.swift`)。没有这个,开得久的页面虽然保住活动连接,但每张图片、每个文件和产物都会拿到 origin 的 401 页面。cookie 过期后的导航会去 Radius 的 `/pi/forward`,应用改为拿一份新授权,而不是加载那个页面。
  - **Sign Out of Radius**删除 radius.json,这也会断开本机 Pi 的连接。
  - gateway 用凭据里的那个(新登录:`PI_RADIUS_GATEWAY`,默认 `https://radius.pi.dev`)。`/v1/pi/servers` 是 Radius 的新东西,还没部署。
- **没有 Radius 的开发:**
  - `P2MAC_BRAINS=<file>` 指定一个形如 `/v1/pi/servers` 的 JSON 文件(`{ "servers": [...] }`),并算作已登录。
  - `P2MAC_SIGN_IN=headless` 用于假 gateway,启动时登录而不打开浏览器。

- **登录**(`LocalSignIn.swift`):应用读取 `<data>/owner-key`,应答 p2 的本地 owner 质询(`/owner/local/challenge`,然后 `/owner/local/claim`),和 TUI 一样。它把 `p2_owner_<port>` cookie 放进该 brain 自己的 `WKWebsiteDataStore(forIdentifier:)`,然后加载 `http://127.0.0.1:<port>`。结果是一个完整的本地 owner,什么都不用粘贴。
- **服务器**(`ServerController.swift`):
  - 每 1.5 秒探测一次 `/health`。
  - 它把服务器作为子进程运行,带登录 shell 的环境(`LoginEnvironment.swift`),Homebrew 和 nvm 的工具都在 PATH 上。
  - 用 SIGTERM 停服务器,15 秒后再 SIGKILL。
  - 它直接重启自己的服务器;在别处运行的服务器,当它以 dev 模式运行时,通过 `<data>/dev.sock`(`DevControl.swift`)重启。
  - 退出应用会停止它自己的服务器,别处运行的服务器保持运行。
- **窗体装饰(Chrome)**(`WindowChrome.swift`):webview 在透明标题栏下铺满窗口,所以 p2 自己的横条就是标题栏,其背景一直延伸到顶边。
  - 一个空的统一工具栏让窗口获得系统的工具栏窗口按钮,距顶部居中 26 点:即 p2 52 像素横条的中间。构建脚本把真实 SDK 记进二进制(`vtool`)。SwiftPM 记录的是部署目标,AppKit 于是画出更旧、更小的窗口按钮。
  - 页面拿到 `data-shell="macos"` 和 `--shell-inset-start`(窗口按钮的宽度)。脚本把窗口左上角的横条标记为 `data-shell-corner`,按几何位置找到,因为布局决定那里有哪些横条:侧栏头部、顶栏、全窗口查看器、视图面板。p2 的 CSS 让被标记横条的内容从按钮之后开始(`apps/p2/src/web/style.css` 末尾;main 上)。全屏时什么都不标记。
  - 标记在动画帧回调里设置,所以横条在被绘制前就已完成缩进。WebKit 在隐藏窗口里暂停这些回调,那里改由定时器做标记。拖动区域覆盖 p2 的横条高度(52 点),而不是更高的整个标题栏。
  - WebKit 没有 `app-region`,所以一个在它自己 content world 里的脚本采样标题栏区域中的交互元素并报告它们的矩形。区域内其他位置的鼠标按下会拖动窗口,双击则做标题栏双击的事。
  - 原生 macOS 窗口标签页关闭:由 brain 标签页取代。
- **页面**(`BrainPage.swift`):
  - **链接:**brain 自身 origin 上的 Cmd 点击、中键点击和 `target=_blank` 打开新窗口。其他每个 origin 都在默认浏览器里打开。
  - **原生处理:**下载进 ~/Downloads;`<input type=file>` 得到文件面板;`alert`、`confirm` 和 `prompt` 是 sheet;麦克风只允许给 brain 的 origin;web 进程崩溃时页面重载。
  - **占位视图:**还没有页面时,一个原生视图显示服务器状态,带 Start Pi 或 Try Again。
- **外观**(`Appearance.swift`、`HostBridge.swift`):应用为每个 brain 页面掌管明暗偏好,就像 Radius shell 对它框住的页面那样。
  - 该偏好(System、Light、Dark)是 user default `appearance`。应用在第一个窗口之前据此设置 `NSApp.appearance`,所以 "system" 模式下标签栏、占位视图和每个页面都跟随且无闪烁:WKWebView 的 `prefers-color-scheme` 跟随应用的外观。
  - **View > Appearance** 改变它,当前项上有对勾。
  - **淡入淡出:**应用发起的改动(菜单、bridge)在约 250 ms 内交叉淡化。每个文档和应用只淡化自己的像素:页面在配色方案变化时运行 view transition,应用只给自己绘制的视图加 Core Animation 淡化(标签栏、占位视图),绝不加到内容视图或 webview 的图层上,那会在页面的淡化和之上再叠一层。启动时、Reduce Motion 打开时、以及系统自己切换时不淡化(macOS 会淡化屏幕)。
  - **页面 bridge:**每个 brain 页面,无论直接还是远程,都在自己的 world 里有 `window.webkit.messageHandlers.piHost`,所以 p2(`apps/p2/src/web/theme.ts`)在启动时就知道偏好由应用掌管,忽略存在它自己 origin 里的那个。`postMessage({ type: "theme" })` 解析为 `{ preference }`;`postMessage({ type: "set-theme", preference })` 存储并应用它,解析为 `{ preference }`。任何一侧的每次改动之后,所有窗口的所有页面都收到事件 `pi-host-theme`,带 `detail: { preference }`。解析后的配色方案从不发送:页面从 `matchMedia` 读取它。
  - WebKit 把这个 handler 暴露给页面的每个 frame,不只是主 frame。只有 brain 自身 origin 上的页面的主 frame 会得到应答;页面内的 frame、其他 origin 和无效值得到错误。一个页面最坏也只是改变应用的外观。
- **菜单**(`MainMenu.swift`):Edit(没有它,复制粘贴不起作用)、Reload、缩放、Appearance、全屏、窗口。
- **图标**(`PiGlyph.swift`、`scripts/make-icon.swift`):Pi logo 的形状作为菜单栏里的模板图像,以及白底黑色形状作为应用图标。

## 原型验证证明了什么

这些由脚本化的运行检查过:

- 注入到 webview store 的 HttpOnly cookie 让本地 owner 获准进入。p2 的 Host、Origin 和 Fetch Metadata 检查接受 WKWebView 的请求。Web UI 启动,它的 WebSocket 连上:会话列表和一个新的 "Ask Pi" 会话加载出来。
- 用登录 shell 环境启动的子服务器能起来。退出应用会停止它。
- 在别处运行的 dev 模式服务器被采用。通过 `dev.sock` 的重启约 0.7 秒返回,退出应用后那个服务器保持运行。
- 应用里的 WebKit 暴露 `Notification`(权限 `default`)、service worker、`navigator.clipboard` 和 `getUserMedia`。通知权限请求能否在应用的 WKWebView 里成功仍未定(M3),bridge 是兜底方案。

- 标题栏区域里的点击能到达 webview,且只有窗口按钮在它上面(三个点的命中测试)。页面在那里报告它的控件,p2 的侧栏头部从窗口按钮之后开始(85 px)。
- 服务器列表找到 8788 上活着的 p2 及其数据目录和 checkout,以及一个带着临时目录的试跑服务器。

- Radius 对着假 gateway(登录、刷新、轮询):请求带有预期的 client、scope 和 PKCE;应用写了 radius.json(0600),Pi 用同一份凭据连上并刷新;标签页与 shell 的顺序一致。

这些仍需要在键盘前的人:拖动横条移动窗口、Cmd 点击窗口、往输入框拖文件、文件选择器、下载、麦克风,以及 p2 终端里的键盘处理。

## 不在原型验证范围内

- LaunchAgent(`SMAppService`)。
- Radius brains。
- 经 bridge 的通知。
- `pi://` 深度链接。
- 本地登录里的服务器证明。
- Intel Mac:夜间构建只支持 Apple Silicon。
