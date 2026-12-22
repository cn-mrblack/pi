# Windows 版 Pi Roam

[English](README.en.md) | [简体中文](README.md)

Pi Roam 的 Windows 应用,名为 Pi Roam(它窗口的标题、它包的显示名;程序仍是 `Pi.exe`):一个原生窗口,显示某个 Pi 的页面,系统的 caption 按钮浮在页面上方,页面知道它们在哪里(它的安全区)。计划与决定在 ERNDL-1085("Windows app: skeleton")里;它与 macOS 应用(`apps/roam-mac`,ERNDL-1084)平行。C# 加 WinUI 3(Windows App SDK 2.7)和 WebView2,免打包、自包含,Windows 11 x64 与 ARM64,Release 构建带 Native AOT。面向人的构建从已发布的应用打成 MSIX(下面,"包";ERNDL-1387),并经 Windows 自我更新(下面,"更新";ERNDL-1388)。

**Pi 是这台 PC 上的默认 Pi,否则是一个替身。**Pi Roam 建好默认 Pi 的数据目录(`%LOCALAPPDATA%\Pi\pis\default`:`pi-roam` 启动过一次)之后,应用就显示那个 Pi:它经 Pi Roam 在 Windows 上的命令通道——服务器的命名管道——问 Pi 的服务器要它的源和所有者链接,并且只有当管道的持有者证明它握着服务器写进其数据目录的那把 key 时才相信应答(`Pi.Core/LocalPiChannel.cs`;Pi Roam 的 `apps/roam/src/local-pipe.ts`,ERNDL-1059);应用从不启动或停止那个 Pi(`pi-roam start` 来做)。这台 PC 上的另一个 Pi 在命令行上选,像 `pi-roam` 选它一样:`Pi.exe --pi dev` 显示 `pi-roam --pi dev` 的 Pi,`Pi.exe --dir <path>` 是 `pi-roam --dir <path>` 的(对一条 `pi-roam` 拒绝的命令行,窗口在对话框里说明原因并关闭;`Pi.Core/PiChoice.cs`),从不是替身:窗口等一个没在运行的。打包后的应用从"开始"拿不到命令行;它的应用执行别名给它一条:`pi-app --pi dev`。Restart to Update 用同一个 Pi 启动新版本。没有默认 Pi 时,应用显示 host bridge 共享的替身页面(`stand-in.html` 和 `stand-in.js`,以及无登录的页面 `stand-in-signed-out.html` 和 `stand-in-signed-out.js`,来自 `apps/roam/plugins/host-bridge/spec/fixture/`,ERNDL-1474 第 8 节,由构建复制进应用的 `StandIn` 文件夹),由 `Pi/StandInChannel.cs` 应答。页面是 Pi Roam 真实的页面桥接放进一个小页面里(无登录的页面:Pi Roam 的登出脚本):一条标记为可拖动的顶栏、里面一个控件,以及它应用的值。远程 Pi 排在前面(owner, 2026-12-01):到远程 Pi 的通道与窗口的通道并排出现(ERNDL-1088,它的 Windows 部分是 ERNDL-1227;`IPiChannel`:页面模型不认识别的)。

**登录**是 Pi Roam 自己的(`Pi.Core/PageSignIn.cs`;窗口的状态在 `Pi.Core/WindowState.cs`,与 macOS 应用在 ERNDL-1474 上共享):web view 像浏览器一样,按源为每个 Pi 保留一份登录。窗口在遮罩下打开 Pi 的 `/_pi-roam/signed-in`,检查那里保留的登录,只在没有保留或 Pi 拒绝过时才从通道兑换一个所有者链接,然后加载页面最后已知的路由(先是 Pi 的根)。无登录的页面会说出来(host bridge 的 `signedOut`,capability `signIn`,ERNDL-1474 第 6 节),按它应答的应用 `hello` 编号,并像 `ready` 一样按编号告知(应答一个更旧 `hello` 的是更早文档的):Pi Roam 的 base 在每个头部读不到登录的页面里运行桥接的登出脚本,并把服务器拒绝其登录的页面重载成这样的文档;窗口把它遮住、标为登出,给出 Sign in,按上面的方式登录。只要它给出的登录没有一个还开着,替身就用无登录提供它的页面:一次登出(Pi Roam 的 `POST /_pi-roam/sign-out`,结束它以 `Bearer` 点名的那份登录)结束了上一份之后即是如此。窗口在 Pi Roam 的前缀下询问(`/_pi-roam/signed-in`);Pi Roam 也在旧前缀 `/_p4/` 下提供它的路由(`apps/roam/docs/install.md`, "Open"),所以窗口在任一个前缀下都接受所有者链接,把它的 token 发到该链接自己的地址,并且不在任一个前缀下保留路由(`PageSignIn.OwnPrefixes`)。替身只在 `/_pi-roam/` 下提供它的路由。

**恢复**是 ERNDL-1185 的,与 macOS 应用的在同一张状态表里:页面或 Pi 失败时应用从不结束。页面进程 ended 就地重载页面(从不是登录);WebView2 的浏览器进程在窗口还能恢复一个进行中的页面或登录时 ended,就立刻新建一个 web view,它从窗口的状态表停下的地方继续(`WindowStart`):加载页面最后的路由,或重新登录;别处(后备界面、第二次 ended、登出、测量中)则把 web view 记为没了,下一次需要时才建新的:人的 Reload 或 Sign in,负载只测过一次;Pi 丢了(一次够不到它的加载、一个被切断的文档)等一秒,用保留的登录签入,然后加载那条路由。两次显示页面之间只恢复一次:第二次失败、登录被拒两次,或被遮住的页面在脚本失败后的新 `hello` 也失败了,就显示后备界面,它说明发生了什么("The page stopped working."、"Pi isn't reachable."、"Couldn't sign in."、"The page isn't responding."),带 Reload(用保留的登录签入,然后是那条路由),并在有 Pi 文档的地方给 Show anyway。窗口开始加载后 8 秒还没说 `ready` 的页面(或新 web view 在其中启动后 8 秒,除非它本来就慢)在遮罩上给出 Reload,并在有 Pi 文档的地方给 Show anyway。Show anyway 按原样显示页面,桥接安静到页面的下一个 `hello` 或新文档为止(ERNDL-1474 第 5 节)。应用只有一个窗口,所以没有别的窗口共享它的登录(macOS 应用的窗口轮流兑换一个链接)。遮罩下的页面在屏幕阅读器的触及范围之外:应用在被遮住时把文档设为 `inert`,每个新文档也如此开始(`PageInert.cs`);遮罩升起时有焦点的元素在页面显示后拿回焦点,web view 只有在页面不再 inert 后才拿回键盘(并重新进入 tab 顺序),所以页面在窗口的 `focus` 时取焦点(Pi Roam 的主区域)也行;在这之间少数几次调用里对页面的一次点击会在窗口把它放回 tab 顺序之前把焦点给 web view。

## 从 Mac 构建、运行和测试

WinUI 3 只能在 Windows 上构建,所以你在 Mac 上编辑,应用在同一台 Mac 上的 Windows 11 虚拟机(QEMU 或 Parallels)里经 SSH 构建和运行(每种 VM 必须提供什么:`tools/vm` 的头部)。Windows 必须已登录:应用跑在它的桌面上。

```sh
tools/vm setup             # once per VM: SSH, .NET 10 and the helpers in C:\Tools (--native-aot: and MSVC)
tools/vm dev               # copy the sources into the VM, build (Debug), start the app on Windows' desktop
tools/vm test              # Pi.Core's unit tests
tools/vm format            # dotnet format in the VM, the C# files it changed copied back (--check: only report)
tools/vm ui-test           # the UI tests (they take the VM's screen)
tools/vm publish           # Release with Native AOT (needs the MSVC Build Tools: tools/vm setup --native-aot)
tools/vm measure win-arm64 # publish, size; time to shown and settled memory, stand-in's page and a blank one
tools/vm package           # publish x64 and ARM64, a test-signed bundle of both, installed (identity features)
tools/vm package-test      # package, then the package's tests (they install and remove it)
tools/vm update-test       # N-1 and N packages with a feed on localhost, then the update tests (they install N-1)
tools/vm shot              # the VM's screen
tools/vm eval 'innerWidth' # JavaScript in the page, over WebView2's DevTools
tools/vm page-shot         # the page's pixels, over WebView2's DevTools
tools/vm input hittest 400,24 70,24   # by hand: what Windows answers there (caption, client, minimize, ...)
```

`tools/vm sync` 还把项目要的夹具文件(替身、`conformance.json`)复制到 `C:\dev\roam\plugins\host-bridge\spec\fixture`,像在仓库里一样放在应用的文件夹旁边。不带参数的 `tools/vm` 列出所有东西;它用正在运行的那个 VM(两个都在运行时由 `PI_WIN_TARGET=qemu` 或 `parallels` 决定)。SSH 命令在 Windows 的服务会话里运行,那里窗口不可见,所以应用和 UI 测试经一次性的计划任务(`C:\Tools\desktop-run.ps1`)在已登录用户的会话里启动。页面的 DevTools 由 WebView2 自己的环境变量打开(`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`,`tools/vm run` 设置),从不由应用打开,并经 SSH 隧道到达;VM 里任何进程都够得着那个端口,配替身时无害,但窗口显示真实 Pi 后,它就得到所有者的页面、以及 web view 为 Pi 保留的登录(跨运行持续)(ERNDL-1227)。在 QEMU 下 WebView2 用 CPU 渲染,所以数字需要 Parallels(带它的 GPU)或一台 PC;不过闪烁测试在没有 GPU(QEMU)时抓得更多,那里窗口的头几帧来得晚。

在 Windows PC 上,从该文件夹做同样的事:`dotnet build Pi\Pi.csproj -r win-x64 -p:Platform=x64`、`dotnet test Pi.Core.Tests`,以及用 `PI_APP` 点名构建出的 `Pi.exe` 后,在桌面上 `dotnet test Pi.UITests --filter TestCategory!=Package`(包的测试会安装和卸载包:`tools/vm package-test`;`tools/vm` 传 `-p:Platform` 只为把 VM 的构建分开);Native AOT 构建用 `dotnet publish Pi\Pi.csproj -c Release -r win-x64 -p:Platform=x64`(带 MSVC Build Tools)。`Pi.Core` 没有 Windows 依赖,所以它的测试用任何 .NET 10 SDK 都应能跑(`dotnet test Pi.Core.Tests`);到目前为止只有 Windows 跑过它们:构建所依的这几台 Mac 没有 .NET SDK。`global.json` 让每条命令都用 .NET 10(已安装的最新 10.0 feature band):GitHub 的 Windows 镜像也带 .NET 11,否则 `dotnet` 会选它。

**格式化:**`dotnet format`(.NET SDK 的一部分,没有别的工具)按 `.editorconfig` 格式化 C#:三列宽的 tab、LF 行尾、每行至多 120 列,与仓库的 Biome 配置一致;它还应用代码风格和警告级别的 analyzer 修复。提交 C# 改动前运行 `tools/vm format`(在 Windows PC 上:`dotnet format Pi.slnx`)。它在 VM 里格式化并把改过的文件复制回来,除了它启动之后在这里被编辑过的那个,它会点名。`tools/vm format --check` 在它会有所改变时以 2 退出,analyzer 警告也算。dotnet format 既不折行长行也不折注释:手工在 120 列处折行(没有一个 C# 文件有更长的行;页面、脚本和项目文件还有一些)。根目录的 `npm run check` 不覆盖 C#。

## 测试

测试怎么写(owner, 2026-11-27 和 2026-11-28;macOS 应用遵循同样的规则):

- 一个行为在能展示它的最低层测:页面一侧在 Pi Roam 的浏览器测试里,应用的逻辑在 `Pi.Core.Tests` 里不用屏幕测,其余在 UI 测试里。
- 没有测试专用模式:测试只用人或平台本来就有的东西(WebView2 自己的环境变量、Windows 设置,用完放回去)。
- 测试经页面的 DevTools(由 WebView2 自己的变量打开,从不由应用)读页面显示的内容,经 UI Automation 读窗口、它的遮罩和它的按钮;输入是真实的(`SendInput`),窗口在哪里可拖来自 Windows 自己的命中测试(`WM_NCHITTEST`)。
- 替身 Pi 从外面扮演一个 Pi:它应答通道并提供 host bridge 共享的替身页面(`Pi/StandInChannel.cs`)。到远程 Pi 的通道取代它的位置(ERNDL-1088、ERNDL-1227)。
- 闪烁测试从窗口出现的那一刻起每 25 到 40 ms 从屏幕读它,亮色和暗色都测;它在 QEMU 下比有 GPU 时抓得更多。
- 数字只在有 GPU 时作数:Parallels 或一台 PC。
- 每条规则都做变异检查:把它撤销,必须有测试失败(`apps/roam/docs/testing.md`,规则 9)。自迁移评审第 7 轮以来每条新增或改动的规则都手工做过;对两台状态机的系统性一轮还开着(ERNDL-1085)。

- **`Pi.Core.Tests`**(MSTest):host bridge 共享的一致性用例(`ConformanceTests.cs`:每条页面消息都按 `conformance.json` 的期望读取,任何宿主和两个应用的每条轨迹都跑过页面模型、它的状态机以及桥接的数字和脚本)、安全区及其 JSON、host bridge 的消息和脚本以及一条消息取自哪个源、它对 web view 的调用(`WebViewBridgeTests.cs`:脚本按顺序、一个失败不挡住它之后的东西、指针的最新值、那些数字)、命令行选中的 Pi(`PiChoice`)、Pi 的源、页面听说到的指针和窗口可拖的地方、窗口的 caption 以及一次缩放重新作出什么、页面何时显示(遮罩:对最新 `hello` 的一个 `ready`)、一个链接去哪里(只有人会打开另一个应用)、带恢复行的窗口状态表(`WindowStateTests.cs`,每一行都如共享轨迹所记)、崩溃日志的那一行、登录的脚本以及 DevTools 怎么运行它们(`PageSignIn.cs`、`PageScript.cs`),以及用 web view 的事件按其顺序驱动的页面模型(登录:它的通道、保留的登录被检查并复用、没有保留或被拒时兑换一个所有者链接、那里 Pi 文档里页面的 `signedOut`、按编号告知;页面的消息、一次被替换导航留下的文档、丢掉的 Pi 并被等一次、失败的脚本(一个新的 `hello`,从不是登录;只有自最新 `hello` 以来发出的脚本才算,且只有那个 `hello` 被送达才结束它的重试)、一次被拒的加载当作丢掉的 Pi、页面进程 ended(就地重载,登录文档还在时加载那条路由)、浏览器在失败之前或之后没了(状态表交给下一个 web view,或 web view 记为没了直到下一次需要)、每次恢复在页面显示前只一次、跨 web view、然后是后备界面;8 秒和 Show anyway、桥接安静))。模型的后续工作在测试自己的线程上跑(`TestThread.cs`),它的等待(1 s、5 s、8 s)在测试的时钟上(`TestClock.cs`),从不用 sleep 干等。
- **`Pi.UITests`**(MSTest,带 FlaUI 和 Windows 的命中测试,跑在 `PI_APP` 点名的应用上):
  - 页面加载并显示应用量出的值;它的顶栏避开 caption 按钮;
  - Windows 只在指针停在页面拖拽区域内的某个像素上、且页面已答复它可拖时回答 caption;在页面的控件上回答 client,bar 上及其下方的别处也是;最小化、最大化(Snap Layouts)和关闭落在 caption 按钮上;遮罩升起时,caption 覆盖整个 titlebar 区域;对控件的一次点击到达页面,空白 bar 上的一次拖动移动窗口,从控件发起的不移;
  - 这些值和 caption 跟随一次缩放(也包括只缩高度)、最大化、最小化和全屏(F11,页面有焦点时也算),以及更大的文本大小(此时页面的 CSS 像素不再是 DIP);这些变化都不是一个 `hello`;
  - 页面里的 frame 拿不到应用的任何消息,它发布的东西什么都不改;
  - 重载的文档保持被遮住,直到它对它自己的 `hello` 说了 ready(它的应答被扣住、经 DevTools 给出,连同更前的编号和 0);在页面自己的一条路由上重载会在那里再次显示页面(替身对任何路径都提供它的页面,像 Pi 一样);被遮住的页面拿不到键,显示后拿回键盘;启动时显示的页面只有在它不再 inert 之后才听说它窗口的 `focus`(`FocusTests.cs`);窗口和它的遮罩跟随页面的外观;页面进程 ended 后窗口就地按它的路由重载页面(不登录,它的数字继续);WebView2 的浏览器进程 ended 后新 web view 加载那条路由(不登录);一个在显示前进程又 ended 的页面是后备界面("The page stopped working.",无 Show anyway),它的 Reload 签入并加载那条路由;一个不说 ready 的页面在 8 秒后给出 Show anyway,它显示页面、桥接安静到页面的下一个 `hello`;
  - 一次启动兑换一个所有者链接并保留登录;从根后退到登录前的文档被取消;Pi 拒绝的一次登录在人的下次登录时被忘掉,兑换一个新的;无登录的页面(替身的)在渲染之前和它的 `ready` 之后都被遮住、标为退出 Pi 的登录,给出 Sign in,它重新登录并再次显示页面;
  - 每个 Pi 有自己的 WebView2 profile:127.0.0.1 上两个端口的两个替身 Pi 两个方向都拿不到对方的 cookie,之后的运行里 key 又能找到它的 cookie;key 是数据目录真实路径的大写(一个 junction、另一种大小写、后来才建的目录、拼写 taken 的 `..`);应用打开替身的 profile(在测试自己的 user data 文件夹里);
  - 页面加载时亮色和暗色都没有别的颜色闪:窗口从它上屏的那一刻起,点都从屏幕读。每次启动有自己的 WebView2 user data 文件夹,之后删掉。测试为它们的运行改 Windows 设置(亮或暗、动画效果、文本大小)并放回去,失败时也如此;在 `tools/vm` 超时被杀的运行会把它们留在改动后的样子。
- **包**(`PackageTests.cs`,类别 Package,`tools/vm package-test` 跑在 `PI_BUNDLE` 点名的 bundle 上,用 feed `PI_FEED` 打包,未设置时不用 feed(`package-test --no-feed`);其他命令把它们排除在外):bundle 装着 x64 和 ARM64 并安装这台 PC 的,给有桌面会话 limited token 的人,名为 "Pi Roam"、出自 Earendil Inc(签名者的 CN,App Installer 显示它;manifest 的 publisher 名,开始菜单和设置显示它:一种拼写);包带着它频道的 `Pi.appinstaller`,点名 feed 和这个 bundle 本身,无 feed 打包时两个架构的包都不带它(变异检查:一个把模板放进无 feed 包的 `pack.ps1` 会让它失败);在一台从没跑过 Pi Roam 的 PC 上从它的 AUMID 启动,它显示自己的页面、把数据写到 `%LocalAppData%\Earendil.PiDev`,包的 `LocalCache` 里什么都没有(变异检查:`packagedClassicApp` 让它失败);经它的别名 `pi-app` 带着点名一个没有 Pi 在跑的目录的 `--dir` 启动,它等那个 Pi 而不是显示替身的页面。测试只碰这个 bundle family(它的名字和签名者:发布签名的 `Earendil.PiDev` 保留)的包,移除之前安装的,结束时移除 bundle 的。人的数据文件夹在数据测试运行期间等着,位于 `%LocalAppData%\Earendil.PiDev.package-test`;中途被杀的运行把它留在那里,下一次运行把它放回去;在它位置发现的文件夹保留为 `Earendil.PiDev.package-test-<time>`(在测试输出里点名),从不删除。
- **更新**(`UpdateTests.cs`,类别 Update,`tools/vm update-test` 跑在 `PI_UPDATE` 点名的包上,为 VM 的架构做成、feed 是 `https://localhost:8765/Pi.appinstaller`;`FeedServer.cs` 经 HTTPS 提供服务,用 VM 信任的证书,ranges 按 dl.earendil.com 应答它们的方式,并计数它发过的东西),在一台 Pi 没有数据的 PC 上(数据文件夹挪开放回):N-1,按人安装它的方式安装并从它的 AUMID 启动,找到 N 并下载它,3 MB 以下(N 唯一改动的文件是 `Pi.exe`),下载保持打开期间它的页面显示着、应答着;Restart to Update,用真实输入点击,结束于 N,由 Windows 以 `--updated` 启动,它的数据保留(`crash.log` 的一行、它 WebView2 profile 里的一个文件);失败的 Restart to Update(feed 没了)说出来,并让 N-1 继续运行、再次给出 Restart to Update;退出并在包的进程都不再运行后启动结束于 N,退出后立刻的一次启动通常跑 N-1,它再次给出 Restart to Update;没有网络、一个 404 和一个别的签名者的 bundle 都留下 N-1,独自且没有 Restart to Update;移除包保留数据。变异检查:没有延迟注册(没有 Restart to Update)、没有 `RegisterApplicationRestart`(应用不再被启动)、不检查 bundle 的身份(另一个签名者的 bundle 被 staged);按文本比较版本的会弄挂 `Pi.Core.Tests`。端到端没抓到:更新 staged 之后忘了最后一次检查(全新安装没有可忘的;单元测试有它)。
- **手工,在验收时,**带着 GPU:悬停时的 Snap Layouts;F11 进出;亮色和暗色,caption 字形也算;加载时无闪无跳;100%、150% 和 200% 缩放及在屏幕间移动;应用运行时改文本大小;复制粘贴、F5、Release 构建里的 DevTools(F12);PC 上的 x64。
- **页面的那一边**的桥接是 Pi Roam 自己的,在共享替身里,由 UI 测试演练;Pi Roam 的测试(`apps/roam/plugins/host-bridge/test/`)覆盖它。
- **没测的:**哪些失败的加载意味着 Pi 没了(`PageHost.Unreachable`,经 WebView2 自己的错误状态,Pi.Core 说不出名字):替身从不 unreachable。真实通道随 ERNDL-1088 来。

## 包

面向人的构建是 MSIX(ERNDL-1219、ERNDL-1387):每个架构一个包,从它的 `dotnet publish` 文件夹打成,装在一个 `.msixbundle` 里,人无需管理员权限即可安装,App Installer 把它显示为 Earendil Inc 的 "Pi Roam"(manifest 的 `DisplayName` 和签名者的 CN;开始菜单和设置按 manifest 的 `PublisherDisplayName` 称呼发布者,拼写与 CN 相同;它的身份 `Earendil.PiDev` 保留,所以已安装的包就地更新,只有它在开始菜单和设置里的名字变)。开发构建保持免打包,用同一个数据文件夹。

- `Package/AppxManifest.xml`:manifest。名字 `Earendil.PiDev`;`uap10:RuntimeBehavior="win32App"` 带 `mediumIL` 和 `runFullTrust`,所以应用对 AppData 和 HKCU 的写入是真实的,它的数据在 `%LocalAppData%\Earendil.PiDev` 而不是包的私有文件夹(卸载会删掉);没有 `uap17:UpdateWhileInUse`(Windows 会忽略 Restart to Update 需要的强制关闭);应用执行别名 `pi-app.exe`,所以打包后的应用可以带命令行启动(`--pi`、`--dir`;不是 `pi.exe`,编码代理的命令)。`pack.ps1` 设置 Publisher、Version 和架构。
- `Package/pack.ps1`:每个 publish 文件夹(它的架构从 `Pi.exe` 读出),文件夹去掉它的 `.pdb` 文件、manifest、logo 和一个把 logo 与 `Pi.pri` 一起索引的 `resources.pri`,放在 `Pi.pri` 的位置(只有 logo 的 `resources.pri` 放在 `Pi.pri` 旁边会让应用启动时崩溃:WinUI 那时只读那一个);然后 `makeappx pack` 和 `makeappx bundle`。不签名:它按原样打包这些文件夹(每个 `Pi.exe` 之前已签),只在之后签 bundle(量过:里面的包不需要自己的签名)。它在任何工作之前拒绝不是 UTC 分钟的值,清空它的输出文件夹或失败(上一次运行留下的文件绝不再次被打包),只在 bundle 做好后把频道的文件写在 bundle 旁边,并不把它写出的东西里模板的注释留下。
- `Package/sign.ps1`:用 signtool 给文件签名,由 Microsoft 的服务打时间戳(`http://timestamp.acs.microsoft.com`,它也接受测试证书的签名):每个 `Pi.exe` 在打包前,然后 bundle(ERNDL-1327)。用户存储里的证书(`-Thumbprint`:测试证书)或经 Azure Artifact Signing 的 Earendil Inc. 证书(`-Metadata`、`-Dlib`:signtool 的插件,来自 NuGet `Microsoft.ArtifactSigning.Client`,跑在 .NET 10 上;CI 的发布 job,下面"CI")。
- `Package/code.ps1`:publish 文件夹或包里除 `Pi.exe` 外的每个程序(PE 文件,`pe.ps1`)都是 Microsoft 的、有效签名且带时间戳(Windows App SDK 的和 WebView2 的:Microsoft Corporation 和 Microsoft Windows),所以 Earendil Inc. 只签它自己的 `Pi.exe`,没有未签名的东西发布;新依赖的程序在看过之前会让它失败。
- `Package/verify.ps1`:CI 在安装或发布前检查的签名 bundle 和它的频道文件:bundle 的签名(signtool 的默认策略,带时间戳、发布者的)、它的身份恰好是 x64 和 ARM64、每个包的身份、`Pi.exe`(它的架构、它的签名)和 `code.ps1`、没有 `.pdb`、合并后的 `resources.pri`、每个包根部的频道文件本身;频道文件如应用和 dl 读它的那样;每包至多 30 MB(ERNDL-1219 的目标),bundle 100 MB(dl 的上传上限)。
- `Package/contents.ps1`:CI 的内容报告,每个包的每个文件连同它的大小、SHA-256,程序的签名者;与更早的报告对比时的 diff(增加、移除、改动的文件,签名的变化,大小)。
- 频道的 App Installer 文件(模板 `Package/Pi.appinstaller`):给出频道的地址(`-FeedUri`,文件发布在哪;`-BundleUri`,这个 bundle 在哪),`pack.ps1` 把它写在 bundle 旁边,点名这个 bundle,好在它之后发布(dl.earendil.com,ERNDL-1608),并把同一个文件放在每个包的根部,应用在那里读它频道的 feed 地址(ERNDL-1388):同一个包名服务 nightly 和 stable,所以频道随构建而来。没有它们时包不点名 feed、从不更新(一个开发包)。里面没有更新设置:应用驱动它的更新。
- `Package/sdk.ps1`:makeappx、makepri 和 signtool 来自 `Pi.csproj` 锁定的 `Microsoft.Windows.SDK.BuildTools` 包,在 Pi 上次 restore 放它的位置找到(`project.assets.json`),所以每台机器用同样的工具打包,不管装没装 Windows SDK;工具的输出,含 stderr,在失败时显示。
- `Package/logos.sh` 从 macOS 应用的 logo 做出 `Package/Assets`:每个 logo 在 scale 100、200 和 400,应用列表的在每个目标大小,带框、不带框和浅色不带框,按 Microsoft 的应用图标指南要求(没有不带框的,任务栏会把图标放在强调色的框上)。
- 版本是 `YYYY.MMDD.HHMM.0`,提交的 UTC 分钟,各部分写成数字(2027 年 1 月 8 日 09:05 是 `2027.108.905.0`)。CI 从 GitHub 对提交的记录取它(`ci/version.sh`);`tools/vm package` 取 HEAD 提交的分钟,或应用的文件与 HEAD 不同则取现在。
- `tools/vm package` 用 VM 的测试证书签名(`CN=Earendil Inc, O=Earendil Inc (test signing), C=US`,CI 一次性证书的 subject 也是它),首次运行时做成、只被那台 VM 信任(Trusted People)。它的 CN 是真的那个(发布的 subject 是 `CN=Earendil Inc, O=Earendil Inc, L=Wilmington, S=Delaware, C=US`),因为 App Installer 按签名者的 CN 称呼发布者;它的 O 让它的包与真的保持不同身份。另一个 subject 的测试证书(`tools/vm` 的,在它的 subject 改变之前做成)在下一次 `package`、`package-test` 或 `update-test` 时退役:先为每个用户移除它的包,然后移除证书。
- 大小(ARM64 VM,2026-12-11,签过名的 `Pi.exe`):ARM64 27.4 MB,x64 27.6 MB,两者 bundle 55.0 MB。

## 更新

打包的构建经 Windows 自我更新(ERNDL-1219、ERNDL-1388):它读它频道的 feed,让 Windows 在后台下载改动的块,并在人退出或点击 **Restart to Update** 时安装。开发构建(免打包)和不用 feed 做的包从不更新。

- **Feed** 是包根部 `Pi.appinstaller` 里的地址(`AppInstaller/@Uri`;每个频道的构建带着它自己的)。应用自己在该地址读这个文件,30 秒内(`Pi.Core/UpdateFeed.cs`,当作不受信任的输入:UTF-8、无 DTD、至多 64 KB、App Installer 的 schema、它的 `MainBundle` 是这个包的 `Name` 和 `Publisher`、它自己的 `Uri` 是频道的、每个地址都是 HTTPS、它的版本按四个数字更新、一个 `MainBundle`、没有别的):Windows 的 `CheckUpdateAvailabilityAsync` 只回答从 `.appinstaller` 安装的包,而人安装的是 bundle。
- **Bundle 自己的身份**(`Pi.Core/BundleManifest.cs`;owner, 2026-12-07):下载之前,应用用三到四个字节范围读 bundle 的 `AppxMetadata/AppxBundleManifest.xml`(文件的最后 64 KB、它们没装下时的中央目录、manifest 的条目),只下载在 feed 的版本上点名这个包的 `Name` 和 `Publisher` 的 bundle:Windows 安装交给它的任何受信任 bundle,另一个签名者的会作为 Pi 旁边的第二个应用(量过)。没抓到:一个主机对应用的 ranges 答以一个 bundle、对 Windows 的下载答以另一个;以及检查之后被改的 feed,App Installer 在 Restart to Update 时重新读它(Windows 那时仍要求 bundle 匹配那个 feed 的 `MainBundle`:量过,0x8008020C)。应用向主机报出自己的名字(`User-Agent: Pi/<version>`)。
- **何时**(`Pi.Core/UpdateState.cs`):启动时上次检查已有 4 小时或更久,之后每 4 小时,一次一件工作(检查或下载期间要的 Restart to Update 等它结束)。上次检查的时间是数据文件夹里的 `last-update-check`,一次没有东西可下载的检查结束时保留;有更新 staged 时没有检查,所以每次启动都立刻检查。
- **下载:**带 `DeferRegistrationWhenPackagesAreInUse` 的 `PackageManager.AddPackageByUriAsync(bundle)`:Windows 取改动的 64 KB 块、检查签名并 stage 包,在包的进程都不再运行的下次启动时注册它(应用的 WebView2 进程带着它的身份,在它之后 0.2 到 0.3 秒结束,量过;那之前的一次启动又跑旧版本,它立刻检查并再次给出 Restart to Update)。
- **Restart to Update**,更新 staged 时位于 caption 按钮左边的一个按钮(`PiWindow` 的 `UpdateBar`;它的宽度是页面被告知的尾部 caption 按钮宽度的一部分,所以页面和被遮住的 caption 都避开它):`RegisterApplicationRestart("--updated")`,带上点名的所显示的 Pi(`--pi` 或 `--dir`),然后 `AddPackageByAppInstallerFileAsync(feed, ForceTargetAppShutdown)`:Windows 结束应用、注册新版本并以 `--updated` 启动它(量过:VM 里约 10 秒;参考文档的 60 秒最短运行时间不适用于更新)。App Installer 从它自己的 `Uri` 重新读 feed,所以文件必须在那里被提供。
- **失败**保留正在运行的版本,下次检查再试;失败的 Restart to Update 让 Restart to Update 继续给出。失败的 Restart to Update 在对话框里说明;失败的检查或下载不在窗口里显示(Settings 会,ERNDL-1233)。
- 参考(learn.microsoft.com):`PackageManager.AddPackageByUriAsync(Uri, AddPackageOptions)`、`AddPackageOptions.DeferRegistrationWhenPackagesAreInUse`、`PackageManager.AddPackageByAppInstallerFileAsync`、`AddPackageByAppInstallerOptions`、`RegisterApplicationRestart`、`GetCurrentPackageFullName`。

## CI

四个 workflow(ERNDL-1710),每个 job 在一个新的 runner 上,像 macOS 应用的:

- `.github/workflows/pi-roam-windows-ci.yml` 检查它这次运行自己的提交,不用任何 key、环境或 secret:发布脚本 lint 和测试(`ci/test.sh`)、`Pi.Core.Tests` 和 `dotnet format --verify-no-changes`、构建、bundle 用运行里做的测试 subject 的一次性证书签名并验证。它什么都不发布(owner, 2026-12-11:测试签名的包对 Windows 是另一个应用,它从不更新到真的那个);它的频道是 `https://feed.invalid/pi-windows-dev/unsigned/`,永远解析不了。Pull request 运行它(发布步骤的彩排);到 main 的 push 暂停,直到头几次运行可靠,所以现在 main 上的一次 dispatch 让它的提交可签。
- `.github/workflows/pi-roam-windows-build.yml` 是两者都在提交的 SHA 上调用的构建(`workflow_call`):win-x64 和 win-arm64 在 `windows-2025` 上用 Native AOT publish(ARM64 交叉编译),两个文件夹按发布的样子、带着它们的调试符号(`.pdb`),打成一个 zip(`ci/publish-zip.ps1`)。没有 key。
- `.github/workflows/pi-roam-windows-verify.yml` 是两者都在签名 bundle 上调用的检查:`verify.ps1`、内容报告和它对最新签名 nightly(x64 上)的 diff,以及 `windows-2025`(x64)和 `windows-11-arm`(ARM64)上的包测试,除了断言无管理员权限安装的那个(GitHub 的 runner 以管理员运行,UAC 关)。测试签名 bundle 的证书先在其 runner 上被信任。
- `.github/workflows/pi-roam-windows-release.yml` 只在 main 上签名并发布(nightly 计划暂时暂停,或一次 dispatch):`pick`、构建、bundle 经环境 `pi-windows-release` 里的 Artifact Signing 以 Earendil Inc. 签名(`ci/sign-pack.ps1`:每个 `Pi.exe`、`pack.ps1`、bundle)、验证,并从 `pi-windows-nightly-publish` 发布到 `https://dl.earendil.com/pi-windows-dev/nightly/`(`ci/channel.sh`、`ci/publish.sh`)。签名和发布运行 workflow 修订版的脚本,并且只在提交的 `Package`、`ci` 和 `global.json` 是那个修订版的时候签它。它用账号 `earendilcodesigning` 里 Earendil Inc. 的证书 profile `earendil-public`(PublicTrust,ERNDL-1353)签,按该 profile 的 subject `CN=Earendil Inc, O=Earendil Inc, L=Wilmington, S=Delaware, C=US`:workflow 的常量,`ci/release-setup.sh azure` 和 `status` 拿它们与 Azure 的比对。

**调试符号**(owner, 2026-12-21)从不进应用,但每个签名构建的都保留:测试者的崩溃 dump 只有配上那个确切的构建的 `.pdb` 文件才成为完整堆栈,而 Native AOT 构建无法逐字节重做。发布的 job `symbols` 取构建 zip 里 `win-arm64/` 和 `win-x64/` 下的每个 `.pdb`,放进运行的 artifact `Pi-symbols-<version>`(bundle 的版本),保留 90 天。它在签名旁边运行、不带 key;发布等它,所以没有构建在没有符号的情况下发布。CI 的测试签名构建不保留。

`pick` 取 main 持有的最新提交(它的顶端或它后面),它的 `ci.yml` 为一次到 main 的 push 成功运行过、且它的 `pi-roam-windows-ci.yml` 为一次 push 或 dispatch(任何分支)成功运行过(pull request 的运行不算:它测的是合并提交);dispatch 的 `sha` 改为点名提交,它必须满足同样的条件。每次查询至多读 100 次运行:带 `sha` 时,那个提交的运行;不带时,`ci.yml` 在 main 上最新的 100 次成功 push 运行,和 `pi-roam-windows-ci.yml` 最新的 100 次成功 push 运行加它最新的 100 次成功 dispatch 运行,分开问,这样它的 pull-request 运行永远填不满一页。然后只有比频道的更新、按 git 历史和它的版本(`ci/channel.sh`)的提交才继续:一个没有更新的夜晚什么都不构建,一次对不更新提交的 dispatch 立刻失败。`publish` 在频道的锁下再问一次 `channel.sh`。

Push 和 nightly 都暂停时,一个提交的签名构建是两次 dispatch:发布签的是 `pi-roam-windows-ci.yml` 的运行测过的提交,main 那时可能已经走过它。提交的 `ci.yml` 为它到 main 的 push 的运行也必须通过过:

```sh
url=$(gh workflow run pi-roam-windows-ci.yml --ref main) && run=${url##*/} && [ -n "$run" ] &&
  gh run watch "$run" --exit-status &&
  sha=$(gh run view "$run" --json headSha -q .headSha) && [ -n "$sha" ] &&
  gh workflow run pi-roam-windows-release.yml --ref main -f sha="$sha"
```

每一步失败或什么都没找到时就停下这条链:不带 `sha` dispatch 的发布会自己挑一个提交。`gh workflow run` 只在 GitHub 返回该运行时打印它的 URL;如果没打印,在仓库的 Actions 标签里找你的运行(或 `gh run list -w pi-roam-windows-ci.yml -e workflow_dispatch`),把 `run` 设成它的 id,从 `gh run watch` 继续。发布发布到 nightly 频道:它不是彩排。

**签名的设置**是 `ci/release-setup.sh`(它的头部说明谁跑哪部分)。不涉及 secret:azure/login 用发布 job 的 GitHub OIDC token 经一个为 `repo:earendil-works/pi:environment:pi-windows-release` 的联合凭据换到一个 Entra 应用注册的 token,所以 `pi-windows-release` 持有三个 ID。仓库的管理员运行 `ci/release-setup.sh environments`(两个环境,只从 main 部署);有 Azure tenant 和 subscription 权限的人在 `az login` 之后运行 `ci/release-setup.sh azure`:它检查证书 profile 是 Active、打印它的 subject 和账号的 URI 并比对它们、把账号和 profile 与 workflow 的 `RELEASE_PUBLISHER`、`ARTIFACT_SIGNING_ENDPOINT`、`ARTIFACT_SIGNING_ACCOUNT` 和 `ARTIFACT_SIGNING_PROFILE` 比对、做成或复用应用注册、它的 service principal、联合凭据和 profile 上的 Artifact Signing Certificate Profile Signer 角色,并打印带 ID 的三条 `gh variable set` 命令,由管理员运行。`ci/release-setup.sh status` 显示设置了什么,并像 `azure` 一样比对 workflow 的常量;每个部分都能再跑一次,只改缺的东西。

Azure 一侧已设置好:profile、应用注册、它的联合凭据和它在 profile 上的角色。剩下的是管理员的部分,环境和发布环境的变量:

```sh
ci/release-setup.sh environments
gh variable set AZURE_CLIENT_ID --env pi-windows-release --repo earendil-works/pi --body 74167ed3-882b-42be-85f7-58c5a681c304
gh variable set AZURE_TENANT_ID --env pi-windows-release --repo earendil-works/pi --body 719ef8a9-bfdc-47f3-92e7-139c47bac5d9
gh variable set AZURE_SUBSCRIPTION_ID --env pi-windows-release --repo earendil-works/pi --body f6e5abbb-4f4e-4c0b-865b-6c5a4ff0ada5
```

- `ci/publish-zip.ps1`:publish 文件夹,带调试符号,在构建 job 和签它们或存它们符号的 job 之间,写入任何东西之前按 SHA-256 并逐项检查。
- `ci/sign-pack.ps1`:签名 job 的工作,两种证书都一样:`code.ps1`、每个 `Pi.exe` 签名、`pack.ps1`、bundle 签名。
- `ci/version.sh`:一个提交的版本,从 GitHub 记录的 committer time。
- `ci/channel.sh`:一个提交相对频道的位置(更新、被这次运行发布过、更旧),按 git 历史、版本和 dl 的运行顺序。
- `ci/publish.sh`:bundle,然后频道的文件,每个请求带自己的 OIDC token;然后检查频道和被服务的文件。
- `ci/previous-contents.sh`:最新签名 nightly 的内容报告(`pi-roam-windows-release.yml` 的),供 diff 用。
- `ci/release-setup.sh`:发布的 GitHub 环境和 Azure 签名身份(上面)。
- `ci/test.sh`:`version.sh`、`channel.sh` 和 `publish.sh` 的测试,对着 dl 的替身(`ci/test/stand-in-dl.py`),以及 `release-setup.sh` 的测试,对着 `gh` 和 `az` 的替身;CI 在 Linux 上于 shellcheck 和 `shfmt -d ci` 之后运行(`.shellcheckrc`、`.editorconfig`);Mac 上也跑。

## 已知限制

- 遮罩一直留到页面对应用最新的 `hello`(它的 commit 之后发给它自己的 `hello`)以 `ready` 和那个编号(或更晚的)作答,所以那始终不来时窗口不显示页面(没有 host bridge 或带着另一个版本的页面、错误页、说过 `bye` 且此后没有 `hello` 的桥接):8 秒后遮罩给出 Reload,并在有 Pi 文档的地方给 Show anyway(ERNDL-1185)。
- WinUI 3 没有在 WebView2 继续绘制时把它挡在屏幕阅读器触及之外的办法:它页面的 UI Automation 树是 Edge 自己的,被 WinUI 放在窗口的下面,XAML 的手段够不到它(`AccessibilityView.Raw`、automation peer 没有子元素的 panel、盖在它上面的 `ContentDialog`、Chrome 窗口上的 `EnableWindow(false)`、opacity 0 或移出屏幕:页面的元素仍被找到),而收起的 web view(`CoreWebView2Controller.IsVisible` false)或隐藏的 Chrome 窗口停止绘制,所以页面在遮罩下永远说不出 `ready`(用 FlaUI 的 UIA3 量过;页面 root 或 body 上的 `aria-hidden` 被忽略)。所以应用自己把那里的文档设为 `inert`(DevTools 对那里文档调用的一个函数,`Runtime.callFunctionOn`;从它创建起的新文档):在 UI Automation 的触及之外,仍在绘制。模态对话框逃得出它 root 的 `inert`(顶层),所以应用也把打开的那些设为 inert,以及被遮住时打开的那些;shadow root 里的看不到。inert 的文档不能有焦点:遮罩升起时有焦点的元素在显示后拿回它,但页面在被遮住时给的焦点无处可去,所以加载时聚焦一个输入框的页面(Pi Roam 的输入区)显示时没有它(人去点或 tab 进去)。一帧之内 frame 拿回焦点,不是它的元素。与遮罩不分开的:页面自己放在它 root 上的 `inert`(被当作遮罩的:它的模态对话框在遮罩下仍可达,显示后清除,被遮住时清除它的页面可达)或遮罩设为 inert 的模态对话框上。不覆盖:页面在被遮住时放到原处的 root,和 fullscreen 元素(`requestFullscreen`),它像模态对话框一样逃得出它 root 的 `inert`(没量过)。
- 窗口经询问 Windows 得知指针在哪里(光标在已显示页面的 titlebar 区域里时每帧,否则每 100 ms):WebView2 不给它页面上的鼠标消息(量过)。光标停在页面上时这花掉应用一个核的 0.26 %(在 VM 里量;整个窗口每帧花 0.94 %)。窗口只在页面已答复某个像素可拖之后从那个像素拖动,所以指针移动中的一次按压归页面(ERNDL-1474 第 6 节),光标进入 bar 后 100 ms 内的也如此。
- 闪烁测试约每 25 到 40 ms 读一次屏幕,所以单帧的闪可能漏过它;它抓到窗口在 `FirstFrame.cs` 之前有过的闪(VM 里无 GPU、多数运行),以及 Chromium 的空画布——页面在绘制后立刻说它 ready、WebView2 还没呈现它时显示的(有 GPU,20 次启动中 2 次;页面等它的第一次 contentful paint 之后,40 次中 0 次)。
- Alt+Left 和鼠标的后退键在页面的历史里后退(WebView2 的浏览器按键开着),但从不到 Pi 根之前的登录文档(窗口取消它,`PageNavigation.Decide`)。滑动手势导航关着。
- WebView2 不给每次导航设时限:应用在 5 秒后停掉登录文档的加载(macOS 应用的请求超时);这样结束而没有 Pi 的文档时,Pi 不可达。登录脚本的请求在 5 秒后失败。
- 一个根本起不来的 web view(没有 WebView2 runtime、环境失败)结束应用,像启动时那样。一个浏览器进程每次启动都结束的只在窗口需要它时才新建(人的 Reload 或 Sign in,负载只测过一次),所以它等人而不是循环(ERNDL-1185)。
- WebView2 的浏览器延迟把页面的存储写到磁盘:它结束时,几秒前保留的一份登录可能随它丢掉(量过:启动后紧跟着的 2 次运行中 1 次)。检查自己登录的 Pi 页面于是没有登录并说出来(`signedOut`),人的 Sign in 兑换一个新的所有者链接(替身按它给出的登录提供它的页面,照样显示它的页面)。
- 页面进程结束时进行中的脚本在 WebView2 说了之后结束(`ProcessFailed`),像运行过的一个(`null`),从不是失败(量过,2026-12-09,ARM64 VM:16 次结束带着应用的 `hello` 扣在页面里,脚本的结束在 `ProcessFailed` 后 9 到 75 ms;`WindowTests`,页面扣着应用的 hello)。所以这个结束就是它是一次崩溃:页面就地重载,第二次结束时的崩溃给后备界面。macOS 应用的 WebKit 在它说进程 ended 之前就让这样的脚本失败;它的模型把它们当作崩溃接(`PiWindowModel.swift`)。没量过:WebView2 能不能在说页面进程 ended 之前结束一次进行中的导航。如果能,一个在导航期间保留了 `ready` 的页面在那次导航结束时显示(恢复被还回),于是进程的结束重载它而不是给后备界面:一次导航的结束不告诉页面的进程没了。
- Show anyway 时桥接安静,所以页面对指针什么都不答:窗口在页面的下一个 `hello` 之前不能从它的顶栏拖动(caption 按钮管用)。页面也没有按无安全区的页面那样布局(ERNDL-1474 第 5 节):它保留它上次 `hello` 的值,期间的缩放到达它于它的下一个 `hello`(像 macOS 应用)。
- F11 在窗口活跃时是一个热键:WebView2 把页面不处理的键从 XAML 手里隔开,所以页面拿着键盘时 XAML 键盘加速键永远看不到 F11(`Pi/FullScreenKey.cs`)。
- 应用在页面里的脚本用页面自己的 `dispatchEvent` 和 `CustomEvent`:替换它们的页面能让一个脚本 throw,WebView2 把它报成运行过的脚本(它的结果是 `null`,像另一个源上的文档),所以应用分不出。这样的页面错过这些值或 `hello`、保持被遮住,像没有桥接的页面。遮罩的脚本(`PageInert.cs`)用页面自己的 `MutationObserver`、`matches` 和 `inert`:替换它们的页面能在显示后仍是 inert,或在遮罩下仍可达。
- 下载、权限提示和脚本对话框(`alert`、`beforeunload`)是 WebView2 自己的,遮罩升起时也如此:下载是 ERNDL-1233,权限是 ERNDL-1225。
- 拖出页面的带着 WebView2 给它的内容,从不是页面自己的文件:应用不提供 host bridge 的 `fileDrag`(把它们拖给 Explorer 是它自己的功能),所以页面不发 `drag`;发了的一个按共享用例读(`PageReading`)并丢掉,`download` 也一样。
- 页面的 `requestFullscreen` 不被处理:WebView2 用该元素填满窗口,但窗口保持原样(它的 caption 按钮在页面上方,没有全屏)。超出范围,直到一个视图要它(ERNDL-1211)。

## 它是如何构成的

- `Pi.Core/`:应用不靠 Windows 作出的决定(无 Windows 依赖):安全区(`SafeAreas.cs`)、host bridge 的应用一侧(`HostBridge.cs`;规格是 ERNDL-1474,它的 wire format 是 `apps/roam/plugins/host-bridge/spec/schemas.ts`)、经 web view 的脚本运行器对它一个 web view 的调用(`WebViewBridge.cs`:那些数字、按顺序的脚本、指针的最新值)、页面听说到的指针(`PagePointer.cs`)、两者按页面模型需要接好(`PageLink.cs`,应用的 web view 和一致性测试共享)、量出的窗口 titlebar 和它的 caption(`TitlebarLayout.cs`)、窗口显示什么,作为一个状态机(`WindowState.cs`,带 `NavigationIds.cs`;登录、页面的握手、失败脚本的新 `hello` 和恢复都在它的表里)、用 web view 的事件驱动它并运行其效果的页面模型、登录和对 web view 调用的失败,以及状态表在浏览器 ended 后需要下一个 web view 时把它交给它(`PageModel.cs`;模型从哪里开始:`WindowStart.cs`)、Pi 文档里登录的脚本(`PageSignIn.cs`)和它们怎么经 DevTools 的 `Runtime.evaluate` 运行(`PageScript.cs`)、登录对页面进程的调用、以它的 ended 为失败(`RendererCalls.cs`)、遮罩下 inert 的文档、它的焦点被保留(`PageInert.cs`)、没有 web view 接时按住遮罩上的一次按压(`PressHold.cs`)、在后面的 turn 上听到的脚本结束(`ScriptEnd.cs`)、没人等的活(`Unawaited.cs`)、崩溃日志的那一行(错误的类型、HRESULT 和位置,从不是它的消息;`CrashLine.cs`)、一个链接去哪里(`PageNavigation.cs`)、到 Pi 的通道(`PiChannel.cs`)、它的源(`PiOrigin.cs`)、它 WebView2 profile 的名字(`PiProfile.cs`)、页面的背景色(`PageBackground.cs`),以及更新器的状态机(`UpdateState.cs`)、它的 feed(`UpdateFeed.cs`)、bundle 自己的身份(`BundleManifest.cs`)和四段版本(`PackageVersion.cs`)。
- `Pi/`:应用。`PiWindow.xaml.cs` 是窗口:它的标题栏、测量、caption 区域、遮罩和它升起时的键盘、它从页面跟随的主题、全屏;`CursorWatch.cs` 光标在哪里。`PageHost.cs` 是一个 web view:它把 WebView2 的事件告诉页面模型并做模型要求的事,用 WebView2 的 `ExecuteScriptAsync` 运行桥接的脚本,登录的和遮罩的(`PageInert`)用 `CallDevToolsProtocolMethodAsync`;`PiWebView.cs` web view 的选项(Pi 的 profile)、`WindowSubclass.cs` 应用对窗口过程的钩子、`FirstFrame.cs` 让窗口保持 cloaked 直到 XAML 画出它的第一帧、`FullScreenKey.cs` 是 F11、`PageCoverView.cs` 遮罩的 UI Automation 所见、`App.xaml.cs` 以一行日志结束应用(`App.End`,也对没人等的活:Pi.Core 里的 `Unawaited`,以及排在 dispatcher 上的活:`Queued.cs`)、`PiDataDirectory.cs` 按真实路径的 Pi 数据目录(这台 PC 上一个 Pi 的 profile 的 key,现在是替身的)、`StandInChannel.cs` 替身 Pi(它的页面:共享的替身、页面和无登录的页面,由 `Pi.csproj` 链接进 `StandIn/`)、`AppPackage.cs` 应用运行于其中的包(免打包时没有)和它给的数据文件夹名、`Updater.cs` 更新器对 Windows 包管理器的效果、`Assets/Pi.ico` 图标。崩溃在应用数据文件夹的 `crash.log` 里留一行。页面的一条不符合桥接的消息报给调试输出(`Trace`:调试器或 DebugView 读它),固定的一行点名它的种类,从不是页面的文本。
- 图标是 macOS 应用的 logo:`magick -background none -density 300 ../roam-mac/App/AppIcon.icon/Assets/pi-logo-on-light.svg -resize 232x232 -gravity center -extent 256x256 -define icon:auto-resize=256,64,48,40,32,24,20,16 Pi/Assets/Pi.ico`。
- `Pi.UITests/`:UI 测试、它们的驱动(`PiApp.cs`)、它们的 DevTools client(`DevTools.cs`)、它们读的替身页面(`StandIn.cs`)和更新测试的频道主机(`FeedServer.cs`)。
- `tools/`:开发循环(`vm`)、`setup` 在 Windows 里装的东西(`guest/`)、桌面会话里的 UI 测试运行(`ui-test.ps1`)和测试包的安装(`install-package.ps1`),每个运行时拿着 VM 的锁(`lock.ps1`)、手动的 Windows 输入(`input.ps1`;UI 测试用 C# 做同样的事)、DevTools client(`cdp.mjs`)和测量(`measure.ps1`:经 UI Automation 到页面显示的时间、稳定后的内存,像 macOS 应用的;还有 `blank.html`,`measure` 在发布文件夹里用来顶替替身页面的空白页)。
- `Package/`:MSIX 包(上面,"包")。
- `ci/`:CI 除 `Package/`(上面,"CI")外运行的东西;`global.json` 锁定 .NET 10。
- 应用的数据,WebView2 的 user data 文件夹在其中,在 `%LocalAppData%\<name>\` 下,name 是包的(`AppPackage.cs`),今天每个构建都是 `Earendil.PiDev`(本地构建免打包,CI 的 nightly 和 stable);之后的正式应用的包是 `Earendil.Pi`(ERNDL-1085、ERNDL-1219)。其中每个 Pi 有自己的 WebView2 profile(owner, 2026-11-28),名字从 `pi-roam:<key>` 的 SHA-256 来,key 是远程 Pi 的 id(ERNDL-1088)、这台 PC 上一个 Pi 的数据目录真实路径的大写,直到它的 id 可读(现在是替身的文件夹,它在已安装包带版本的文件夹里:每个打包版本为它开一个新 profile),所以没有 Pi 收到别人的 cookie 或读到别人保留的登录(两个 Pi 在不同时间共用一个 `127.0.0.1` 端口共享一个源);像 macOS 应用的按 Pi 的网站数据存储。一个被挪动的目录,或在它存在之前经链接或短名首次看到的,得到一个新 profile(页面的 local storage 从空开始,旧 profile 留在磁盘上);每个 Pi 在 key 变成它的 id 时一次如此,替身在 key 是大写或带前缀 `p4` 之前的构建之后一次如此。大小写敏感的目录里(如 WSL 标记的)两个名字只有大小写不同的 Pi 共享一个 profile。这之前的一个构建把替身的浏览器数据放在 WebView2 的默认 profile 里,它留在磁盘上,没人用。
- 构建需要两个在原型验证里发现的项目设置:`EnableMsixTooling`(没有它,publish 出的应用缺它的资源、启动时崩溃)和 `WindowsSdkPackageVersion` 10.0.26100.87(默认值会给 trimming 警告)。
