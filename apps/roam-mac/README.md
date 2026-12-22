# macOS 版 Pi Roam

[English](README.en.md) | [简体中文](README.md)

Pi Roam 的 macOS 应用 `Pi Roam.app`(以及它的 dev 变体 `Pi Roam Dev.app`:"变体",见下):原生窗口,显示运行在这台 Mac 上的某个 Pi 的页面,或默认 Pi 所登录的 Radius 账号里某个 Pi 的页面;每个窗口以其所有者的身份登录,窗口按钮、Back、Forward、Home 和 Pi 切换器浮在页面上方,页面知道它们在哪里(它的安全区);File > New Window 再开一个窗口,切换器把一个窗口切到这台 Mac 的另一个 Pi 或账号的另一个 Pi。计划与决定在 ERNDL-1084("macOS app: skeleton")里,多个 Pi 的部分在 ERNDL-1693。SwiftUI 加 SwiftUI 的 `WebView`,macOS 26.2 或更新(第一个带 WebKit 26.2 的版本,Pi Roam 的页面需要它的 Navigation API),仅 Apple Silicon。

## 构建和运行

从这个检出目录启动一个 Pi(在 `apps/roam` 里,Node 26.15.1 或更新:`node --conditions=source --disable-warning=ExperimentalWarning src/bin.ts`),然后:

```sh
cd apps/roam-mac
xcodebuild -scheme Pi -derivedDataPath build/dd build      # build/dd/Build/Products/Debug/Pi Roam Dev.app
open "build/dd/Build/Products/Debug/Pi Roam Dev.app"
```

或者 `make run`:它构建应用,从这个检出目录启动默认 Pi(除非它已在运行),并在前台运行应用;`make run PI=<name>` 改为启动那个名字的 Pi,窗口的切换器会列出它;`make stop` 停掉 Pi。或者 `open Pi.xcodeproj` 打开再运行。新窗口显示默认 Pi(它的数据目录是 `~/Library/Application Support/Pi/pis/default`,macOS 上的 Pi Roam 就把它放在这里:`packages/env/docs/paths.md`;没有变量能挪动它);窗口的切换器和 Dock 的菜单列出这台 Mac 的其他 Pi(`pi-roam list --json` 给出的),以及默认 Pi 所登录的 Radius 账号的 Pi("多个 Pi",见下)。要显示另一个 home 的 Pi,用 `CFFIXED_USER_HOME=<home>` 启动应用:应用运行的每个 `pi-roam` 都把那个 home 文件夹当作它的 `HOME`。Debug 构建不带运行时、也不启动任何 Pi:没有 Pi 应答时它就等着,窗口提示用 `pi-roam` 启动一个,命名 Pi 的遮罩给出启动它的命令。它用检出目录里的 `pi-roam` 列出这些 Pi,来自源码(先在根目录 `npm ci --ignore-scripts && npm run build`),用登录 shell `PATH` 上的第一个 Node,没有就用 Homebrew 的。打包后的应用自己启动默认 Pi,人在里面挑选时启动命名的 Pi("启动 Pi",见下)。菜单栏项,以及窗口都关掉之后发生什么:"菜单栏项"和"在后台",见下。

## 测试

```sh
xcodebuild test -scheme Pi -testPlan UITests             # the UI tests (or ⌘U in Xcode: the scheme Pi's test plan)
xcodebuild test -scheme Pi -testPlan UITests -only-testing:PiUITests/PiUITests/<test>
xcodebuild test -scheme Pi -testPlan PackagedApp -derivedDataPath build/apptests   # the packaged app's start (build/Pi Roam Dev.app, else TEST_RUNNER_PI_APP=<app>; package-app.sh runs it)
scripts/test-pikit.sh                                    # the package's tests, no Xcode project (windows open briefly, no pointer; in Xcode: the scheme PiKit)
scripts/test-scripts.sh                                  # the release scripts' tests (scripts/test/)
shellcheck scripts/*.sh scripts/test/*.sh && shfmt -d scripts   # the scripts' lint and format
xcrun swift-format lint --strict -r PiKit App UITests AppTests scripts   # the Swift files' lint, as test-pikit.sh runs it first
xcrun swift-format format -i -r PiKit App UITests AppTests scripts         # applies the format
```

UI 测试从这个检出目录的源码启动它们自己的 Pi Roam,每个测试类一个(`UITests/Support/PiRoam.swift`;先在根目录 `npm ci --ignore-scripts && npm run build`),用 `PI_ROAM_NODE` 点名的 Node,没有就用 Homebrew 的:测试的 runner 拿到的是 launchd 的 `PATH`。给 xcodebuild 用它的 environment 里的 `TEST_RUNNER_PI_ROAM_NODE=<path>`,给 ⌘U 用 scheme 或 test plan 的环境里的 `PI_ROAM_NODE`。每个测试在自己的 home(`/tmp/pi-roam-ui-XXXX`)里运行,带着该类点名的 Pi(`PiRoam.start(pis:)`:默认 Pi 和 `dev`),应用也用它启动(`CFFIXED_USER_HOME`),于是它显示并列出那个 home 的 Pi。它随测试的 runner 一起结束,运行被中断或被杀时也如此;为此 runner 不开沙箱(`Config/UITestRunner.entitlements`)。test plan(`TestPlans/UITests.xctestplan`)给每个测试 5 分钟。一次只跑一个 UI 测试:同时跑第二个会立刻失败(屏幕、自动化模式),并且什么都不留。UI 测试不覆盖:退出后窗口回到它们的 Pi(SwiftUI 的状态恢复)。测试用 `-ApplePersistenceIgnoreState YES` 启动应用,它什么都不恢复,于是它们从不写 dev 应用 bundle id 的保存状态——人自己的 dev 构建共用那个 id;窗口的值是 `PiWindowValueTests` 的,恢复本身手工检查。

一次在测试中途结束的运行可能让 testmanagerd(XCTest 的每用户守护进程)不应答:下一次运行以 "Timed out … while initiating control session with daemon" 或 "The test runner hung before establishing connection" 失败。确认没有其他测试在跑之后,`pkill -KILL -x testmanagerd`;launchd 会启动一个新的。

每次改动跑:打包的测试和该改动涉及的 UI 测试(`-only-testing:PiUITests/PiUITests/<test>`);完整评审时跑整个 UI 套件(owner, 2026-12-04)。测试运行期间占用屏幕,需要一台未锁屏、处于自动化模式的 Mac:`sudo automationmodetool enable-automationmode-without-authentication` 跑一次即可。它们用停掉"是否让 Pi 服务器保持运行"这个提问的方式启动应用(`-askToKeepPiRunning NO`,在 arguments 域里),于是没有测试等它,回答它的那个除外("在后台",见下);并把它们的运行写掉的 dev 应用 user defaults 放回去(`UITests/Support/KeptDefaults.swift`:菜单栏项的可见性和位置、该提问的答案、各开关的选择)。桥接的页面一侧在 Pi Roam 的浏览器测试里测(`apps/roam/plugins/host-bridge/test/`)。

`scripts/test-pikit.sh` 运行 `swift test`(参数原样传递,单个套件用 `--filter`),除非 Swift Testing 报告了一次通过的运行就失败(它的头部说明了原因)。`scripts/test-scripts.sh` 运行发布脚本的测试:`scripts/test/` 里的 Bash 文件(每个脚本一个),每个测试在 `scripts/bounded 300` 下自己的 shell 里跑,同时跑的个数等于 Mac 的核数,夹具用 Sparkle 的 package artifact 做成。每个测试做自己的夹具:一个 app 带着它那个测试的替身 feed,端口因测试而异。

对源码的检查,CI 的 test job 也会跑:

- **脚本:**每个可执行的 bash 脚本以 `#!/bin/bash` 开头:macOS 的 bash 3.2,CI 的 macOS job 就在它下面运行它们;要 `cd` 的先取消设置 `CDPATH`,因为 `cd` 可能打印内容或落进 `CDPATH` 选中的文件夹。ShellCheck(`.shellcheckrc`;每个脚本按它 shebang 的方言,被 source 的文件按它首行点名的方言)和 shfmt(`.editorconfig` 的 `[*.sh]`:tab、case 缩进),从这个文件夹运行。本地 `brew install shellcheck shfmt`;CI 锁定 ShellCheck 0.12.0 和 shfmt 3.15.0,别的版本可能查出别的结果。ShellCheck 的发现要么修掉,要么是误报时在它那一行连同原因禁用。有一个例外是全文件的:`scripts/test/*.sh` 的 SC2154,它们的 `$scratch`、`$feed`、`$key` 和 `$dl` 来自 `test/lib.sh`,`test-scripts.sh` 先 source 它;ShellCheck 逐个文件单独检查。
- **Swift:**swift-format(Xcode 自带的,`.swift-format`:它的默认值、tab、120 列、文档规则开启),覆盖 `PiKit`、`App`、`UITests`、`AppTests` 和 `scripts`(它唯一的 Swift 程序 `copy-runtime.swift`)。`test-pikit.sh` 在测试前用 `--strict` lint,任何发现都失败,lint 跑不起来也算失败。swift-format 不动注释和字符串字面量:它们靠手工保持在 120 列内(重排注释、用 `+` 拆字面量或多行字面量的续行),例外是 string catalog 的 key,它保持完整。

UI 测试还需要一个醒着的会话(Mac 锁屏时 WebKit 什么都不画)和没有其他窗口抢焦点;不需要 Screen Recording。macOS 向 Accessibility 要的是哪个进程,目前还不知道。按住一个键的测试(按住的 ⌘R、按住的 ⌥⌘L:`UITests/Support/HeldKey.swift`)自己补发它的重复事件,XCUIAutomation 打不出来;而 macOS 只把它信任了 Device Control and Data Access(macOS 27 对 Accessibility 的叫法)的 runner 送达这些事件。这个授权跟着 runner 的签名走,所以用你自己的 Apple Development 身份签 runner:`Config/UITests.local.xcconfig`(git 忽略它)里写 `DEVELOPMENT_TEAM = <your team>` 和 `CODE_SIGN_IDENTITY = Apple Development`,只给 UI-test target(app 仍是 ad hoc)。然后在 System Settings › Privacy & Security › Device Control and Data Access 里把 `PiUITests-Runner.app`(在 derived data 的 `Build/Products/Debug/` 里)加一次;新构建保留这个授权。没有它就跳过这些测试,并说明原因。

测试怎么写(owner, 2026-11-27 和 2026-11-28;Windows 应用遵循同样的规则):

- 一个行为在能展示它的最低层测:页面一侧在 Pi Roam 的浏览器测试里,应用的逻辑在 `PiKit` 里不用指针测(它的窗口会短暂打开),其余在 UI 测试里。窗口的决定(登录、遮到 `ready` 为止、恢复、各个运行)属于 `PageModel`,在一个没有 WebKit、没有窗口的替身视图上测(`PageModelTests`、`SignInGroupTests`);需要 WebKit 的留在 `PiWindowModelTests`(它的导航、真实登录脚本、decider、对话框),由测试替页面的桥接应答。
- 单元测试不等 WebKit 绘制:应用画了什么、Pi Roam 真实的页面桥接在画面上一帧出现后说 `ready`,都归 UI 测试(`testThePageLoadsThroughTheSocketAndReplacesTheCoverOnceReady`、`testTheEmptyPartOfTheTopBarDragsTheWindowAndThePagesControlsThereDoNot`)。
- 没有测试专用模式:测试只用人或平台本来就有的东西(user defaults、系统设置,用完放回去)。
- 测试通过 accessibility 读页面显示的内容,用真实输入。
- 替身 Pi(`TestPi.swift`)从外面扮演一个 Pi:它应答命令通道、Pi Roam 的登录和页面的文档。
- 量出来的值从不硬编码:顶栏的高度从窗口读。
- 测试任务上的等待(`until`、`Until.swift`)自己没有期限:那些会等待的套件上的 Swift Testing `.timeLimit(.minutes(1))` 给每个测试设界并取消它,取消时记下它还在等什么(owner, 2026-12-09)。阻塞线程的等待(子进程、信号量)有自己的期限,因为 time limit 只取消任务:程序都走 `ChildProcess.run(…, deadline:)`,不用 `Process.waitUntilExit()`。自带界限的脚本 harness 拿到一个高于这些界限的期限,让它的守护先报告并清理。
- 会开窗口或 alert、或者改动整个测试进程共享且应用会读的状态(AppKit 的全局状态、user defaults)的套件,嵌在 `OnScreen` 里,它让这类套件一次只跑一个(`OnScreen.swift` 说明了原因)。
- 每条规则都做变异检查:把它撤销,必须有测试失败(`apps/roam/docs/testing.md`,规则 12)。

## 性能

```sh
xcodebuild test -scheme Pi -testPlan Performance -derivedDataPath build/apptests   # launch time and memory of build/Pi Roam Dev.app (else TEST_RUNNER_PI_APP=<app>)
```

它需要 `build/Pi Roam Dev.app`(`scripts/package-app.sh`)或 `TEST_RUNNER_PI_APP` 点名的 app,以及一台空闲的 Mac。该 plan 只跑 `AppTests/LaunchTests.swift` 的 `testLaunchPerformance()`,那个测试说明了怎么跑;`PackagedApp` plan 在它旁边跑两个启动测试。XCTest 对每个指标打印 5 次附着到运行中 Pi 的启动的平均值、相对标准差和各次的值:`Duration (ApplicationFirstFramePresentationResponsive)` 在应用开始应答事件时结束,页面显示之前;`Memory Physical` 和 `Memory Peak Physical`(kB)只是应用进程本身,在页面首次显示时读取,不是稳定之后。页面的内存(WebKit 的进程)不在这里测。在 page-shown signpost 到来之前,启动测试对一次附着的启动打印一个 page-shown 时间。

## 打包

```sh
scripts/package-app.sh                 # build/Pi Roam Dev.app as it ships: build, payload, unsigned app, signed, smoke test
scripts/dmg.sh "build/Pi Roam Dev.app"  # build/dist/Pi-Roam-Dev.dmg of the signed app (volume "Pi Roam Dev"), at most 150 MB
PI_VARIANT=public scripts/package-app.sh   # build/Pi Roam.app, the public variant (dmg.sh: build/dist/Pi-Roam.dmg)
scripts/nightly-daemons.sh ../../packages/env  # the nightly's pi-env daemons into packages/env/bin, which package-app.sh needs
```

它需要检出目录已安装(在根目录:`npm ci --ignore-scripts`,然后 `npm run hydrate:model-data`)、`PATH` 上的 Node 26、Xcode(含 `ar` 和 `c++`)、perl、jq、unzip、nodejs.org(官方 Node 压缩包)、npm registry(esbuild 的包)、GitHub(PatchELF 源码)和 deb.debian.org(仅 Linux Node 组件用的 libatomic;锁定的包若已离开 pool,用 snapshot.debian.org)。下载保留在 `$TMPDIR/pi-roam-pieces-cache/`。它还需要每个系统的 pi-env daemon 在 `packages/env/bin/`(`pi-env-<system>/pi-env`,模式 0755):`scripts/nightly-daemons.sh ../../packages/env` 把最新 nightly 的放进去,每块都对过它的 manifest。应用发布的是 `pieces:roam:local` 用它们做出的 pi-env 组件。CI 改为在同一次运行里从提交构建它们(`env-daemons.yml` 带 `stamp`,版本是 `<version>-build.<build>`):daemon 的 pin 不用手动挪,应用和 dl 的组件也不需要 pi-env 的 npm release。

默认 ad hoc 签名。发布签名(ERNDL-1326)来自两个用 Xcode 名字的设置:Team ID 和证书种类,`pi-roam-mac-release.yml` 从它的 `RELEASE_TEAM` 和 `RELEASE_IDENTITY`(ERNDL-1089)取值,开发者把它们放进 `apps/roam-mac/.env`(git 忽略它;环境变量优先于它,两者都设为空就 ad hoc 签),形如:

```sh
DEVELOPMENT_TEAM=6R72WLY85S
CODE_SIGN_IDENTITY="Developer ID Application"
```

脚本用该种类里证书属于那个 team 的唯一有效身份签名(`scripts/signing-identity.sh`),带 hardened runtime 和 secure timestamp;`sign-app.sh` 检查它做出的每个签名(team、hardened runtime、timestamp、entitlements)。只有这些脚本签发布版;Xcode 自己的构建保持 ad hoc、不带 hardened runtime(ERNDL-1326,决定 1)。应用的 entitlements(`App/Pi.entitlements`)是摄像头和麦克风——hardened runtime 没有它们会拒绝——以及 Apple events、通讯录、日历(和提醒事项)、照片和位置,给 agent 在 Pi 的 shell 里运行的程序,系统把它们记在应用头上(它们的 usage strings 在 `Config/App.xcconfig`);Node 的(`scripts/pins/node.entitlements`)是 V8 的 JIT。Notarization 和 stapling 归 CI(ERNDL-1089)。发布还需要环境里的更新频道:`PI_FEED_URL` 和 `PI_SPARKLE_PUBLIC_KEY`,供构建把它们放进应用、供签名检查它们("更新",见下)。

应用带着它自己的 Node 和这个提交的 Pi Roam(ERNDL-1375)在 `Contents/Resources/runtime/` 里。`package-app.sh` 构建这个提交的 Pi Roam,然后运行四个脚本,一个对应 CI job 的一个步骤(ERNDL-1089),再跑 `PackagedApp` test plan("启动 Pi",见下):

- `npm run pieces:roam:local`(`apps/roam/scripts/install-pieces.ts`)像 CI 的 `build-pi-roam` job 那样把 Pi Roam 构建进一个临时文件夹:命令行安装的组件和它们的 manifest(`apps/roam/docs/install.md`, "The pieces"),由锁定的 Node 从 `release:roam:local` 做出的 Pi Roam 组件。不是它的 trial,那个对着这些组件跑 Pi Roam 的发布测试(`npm run pieces:roam:trial`,CI 的 `build-pi-roam`)。它做出每个平台的组件,约 360 MB,而应用只取三种。
- `scripts/payload.sh <build>` 从它组装 payload,每块先对过 manifest:darwin-arm64 Node 组件里的 Node v26.15.1(官方构建,对过 `scripts/pins/pins.env`);Pi Roam 组件的 `node_modules`(Pi Roam、它的依赖、esbuild),它们的链接换成它们点名的东西、每个 pi-env 组件的 daemon 和 Node 组件的 esbuild;以及 `build.json`,说明这是哪次构建。
- `scripts/build-app.sh` 做出 `PI_VARIANT` 点名的变体的 Release 应用(默认 dev,"变体"),放进那个变体自己的 derived data(`build/dd-<variant>`),不签名,并把 payload 放进去。环境里的 `PI_FEED_URL` 和 `PI_SPARKLE_PUBLIC_KEY`,更新频道的 appcast 和 EdDSA 公钥,进它的 `Info.plist`:两个都要,或者都不要,得到一个没有更新器的应用;只有一个会让构建失败。它的 `CFBundleVersion` 是提交的 committer time 折算到 UTC 分钟(`202612100214`),Sparkle 按它给构建排序;它的短版本,人们读的那个,是 Pi Roam 的(`apps/roam/package.json` 的 `version`,`1.10.0`),它的每次发布都把它抬高。
- `scripts/sign-app.sh <app>` 在发布的签名策略下签名。第一次签名之前,它对着常见的打包错误检查应用:没有特殊文件、没有离开它文件夹的链接、更新策略、bundle id、锁定的 Node,以及原生代码(Mach-O、ELF、PE)只在它该在的地方(应用的可执行文件、Sparkle、`scripts/pins/payload-code.txt` 里 payload 的代码、其他系统的 pi-env daemon)。然后它从最内层的代码向外签,在封住应用之前写下 payload 的 `MANIFEST`(每个文件的 sha256 和大小),并检查它做出的每个签名。它的头部列出每项检查和步骤。
- `scripts/smoke-app.sh <app>` 检查应用运行它自己的 Pi:payload 用应用自己的代码复制、对过每个哈希,Pi Roam 在裸环境里启动并登录,会话的 worker 运行发布的 worker bundle 和它的 WebAssembly。它运行检出目录里的复制代码、测试探针和 socket client(已安装,不是构建的),所以检出必须是应用的提交(会检查)。它的头部列出每一步。

Pi 从不从 bundle 里运行:`copyRuntime`(`Runtime.swift`)把 payload 克隆进一个以它 manifest 的 sha256 命名的文件夹,并在那里检查。所以 payload 的 Mach-O 文件留在 `Contents/Resources/runtime/`,与 Apple 的放置规则相悖(代码在 `Contents/MacOS` 或 `Contents/Helpers`),每个逐个签名、从不用 `--deep`(owner, ERNDL-1326 decision 5)。Notarization 在那里接受它们;如果它不再接受,把它们移到 `Contents/Helpers/` 是后备。Debug 构建不带 payload,显示检出目录的 Pi Roam,照旧。

## 启动 Pi

打包后的应用在没有任何 Pi 运行时启动默认 Pi(除非人把它关了),在人要它时启动这台 Mac 上的任何另一个 Pi(owner, ERNDL-1220,反转了 "named Pis listed, never started"),并停掉人关掉的一个(菜单栏项的开关,"菜单栏项"):每个 Pi 一次启动,自己一张显式的状态表(`LocalPiState.swift`,由 `LocalPi.swift` 运行,This Mac 的每个 Pi 按它的身份一个:`LocalPis.swift`),放在窗口的表旁边,后者保持原样:那张表与 Windows 应用共享,而一次启动是 Pi 的,它的所有窗口共享。Radius 账号的 Pi 从不被应用启动;Debug 构建一个都不启动(它的遮罩说明怎么用 `pi-roam` 启动一个)。

- **应用在哪里运行**是应用自己在启动时的一步,在开始之前(`AppMove.swift`、`AppLocation.swift`、`Relaunch.swift`)。从只读卷(它挂载的磁盘映像,或 macOS translocate 到的路径)它先提议以自己名字把自己移进 Applications(`/Applications/Pi Roam.app`,否则 `~/Applications/Pi Roam.app`;dev 变体的 `Pi Roam Dev.app`)并从那里重新启动(owner, 2026-12-05):从 DMG 运行时跨卷逐文件复制、每个哈希都检查,而从 Applications 则是一次 APFS clone(数字:`AppLocation.swift`)。这次移动用 `ditto` 复制应用,把每个文件的隔离属性去掉(否则 macOS 会再 translocate 它),改名到位(那里有它自己的一份副本、同一个 bundle id,就进废纸篓,除非它在运行;那里是另一个应用、别的 bundle id 顶着它的名字,就原样留下并停掉这次移动,alert 像 Finder 那样点名它、说把它移到废纸篓或改个名,然后重新打开 Pi Roam(owner, 2026-12-15);副本备好之后两个都再问一次),等这一个退出后启动它并弹出磁盘映像;一个到了该退出的时间一分钟还在运行的应用既不重启也不弹出。Not Now,或一次失败或停下的移动,就从应用所在处继续开始;移好后没能设为从 Applications 启动的应用也如此,alert 单独说明。两个变体,各有名字和 bundle id,彼此旁边各移各的;p2 的 `Pi.app`(`com.earendil.pi`)是另一个应用(`AppLocation.move`)。
- **何时。**默认 Pi 在启动时,除非人把它留着关;登录时的每次启动打开每个留着开的 Pi("在后台",见下);这台 Mac 上的任何 Pi 在人要它时:在 Pi 的菜单里(切换器、Dock 的菜单、菜单栏项)挑一个没在运行的 Pi(目录上次看到的样子),它的窗口立刻打开、显示开始的进度,它的开关转开,或遮罩上的 Start Pi / Try Again。之后从不自己开始(owner, 2026-12-09:经 socket,一次停止看起来像崩溃,而停止必须保持是停止):在停掉的 Pi 上恢复的窗口给出 Start Pi。每个 Pi 一次一个。
- **怎么。**运行中的 Pi 照用。否则应用复制它自己的 payload(`copyRuntime` 到 `~/Library/Application Support/Pi/runtime/<key>/`,构建相同就复用;`Current`、备份和修剪是这些副本的生命周期,ERNDL-1385),把副本的 Node 运行一次(macOS 在第一次运行时检查新可执行文件),再运行副本的 `pi-roam start`(命名 Pi 用 `pi-roam --pi <name> start`),像人的 `pi-roam` 启动它一样。一次运行的所有开始共用同一份副本。它在登录 shell 的环境里运行(`LoginEnvironment.swift`:agent 的工具找得到人的 Terminal 找得到的东西),在运行时复制的同时读取,把应用的 home 文件夹当作 `HOME`,从它的 home 文件夹出发;它的输出带着一个所有者链接,从不被读。副本每次运行做一份,与列出这台 Mac 的 Pi 的那个 `pi-roam` 共享(`RuntimeCopies.swift`)。`pi-roam start` 等一个正在开始的 Pi,并留下一个负责运行的 supervisor。supervisor 有自己的会话,所以 Pi 活得比应用的退出久;应用在人关掉它时、或应用退出时人答 Stop 时停掉一个 Pi(`pi-roam [--pi <name>] stop`,至多 30 秒;"在后台",见下)。它运行的每个程序都有界限,在一个自己的进程组里,由一个期限整个结束(`ChildProcess.swift`)。
- **窗口显示什么。**等 Pi 时,它的遮罩说明这一步(移动、设置、开始);失败的开始说明为什么(应用自己的原因用它的措辞,细节在它的日志里;`pi-roam` 的最后一行照它说的),带 Try Again,以及那行日志点名的 Show Log(应用不硬编码 Pi 文件的任何路径);不应答的 Pi 得到 Start Pi。命名 Pi 的遮罩在任何开始之前,说目录对它的说法(停着,带 Start Pi)。一次结束的开始立刻结束窗口对 Pi 的等待(那次等待的计时不再算数)。
- **Pi Roam 自己的地址。**窗口在 Pi Roam 的前缀下登录(`/_pi-roam/signed-in`,Radius Pi 的 `/_pi-roam/sign-in/radius/`;所有者链接的 token 发到该链接自己的地址)。Pi Roam 也在旧前缀 `/_p4/` 下提供它的路由(`apps/roam/docs/install.md`, "Open"):应用在任一个前缀下接受所有者链接(`CommandChannel.swift`),并且不在任一个前缀下把任何路由当作窗口的(`PageRoute.swift`)。

`AppTests/LaunchTests.swift` 在打包后的应用上端到端检查它(`PackagedApp` test plan,`package-app.sh` 运行它;它像 UI 测试一样占用屏幕):在自己的 home(`/private/tmp/pi-roam-app-XXXX`,`CFFIXED_USER_HOME`)里启动,它的默认 Pi 就是应用启动的那个,应用把它的运行时复制进那个 home,从副本启动 Pi Roam 并显示页面;Pi 活得比它的 ⌘Q 久;下一次启动用它(它的日志说它附着了)。它打印每一步花了多久。第二个用例启动一个命名的 Pi:那个 home 里一个叫 `dev` 的 Pi,启动过一次又停掉,在菜单栏项的菜单里挑它,立刻打开它的窗口、从副本开始并显示它的页面(它打印花了多久)。两者都用停掉"是否让 Pi 服务器保持运行"这个提问的方式启动应用(`-askToKeepPiRunning NO`,arguments 域),于是 ⌘Q 立刻退出,Pi 留着运行,什么都不注册登录项。测试结束时,它的运行被中断或被杀时也一样,一个 wrapper 杀掉那个 home 自己的进程(应用、从副本运行的 Pi)并删掉它(`AppTests/Support/PackagedApp.swift`);进行中的启动始终没带来它的应用、或进程的查找失败时,它保留那个 home、测试失败,因为它们可能还会来或还在跑。被测应用的 bundle id 有另一个应用在跑时(一个 Debug 构建、另一个打包的)它拒绝运行:那次启动会结束它或失败。XCTest 把应用的 `DYLD_FRAMEWORK_PATH` 和 `DYLD_LIBRARY_PATH` 指向测试产物,没有 hardened runtime 的 ad hoc 应用理会它们:测试把两者清空,在自己的 derived data(`build/apptests`)里运行,没有 Debug 产物。屏幕外的窗口(另一个应用全屏)不显示页面,WebKit 在那里什么都不画:等待失败,附上应用的日志、Pi 的服务器日志和一张截图。

## 变体

应用有两个变体,一台 Mac 上并排,每个定义一次,在 `Config/App.xcconfig`(`PI_PRODUCT_NAME_<variant>`、`PI_BUNDLE_ID_<variant>`、`PI_APP_ICON_<variant>`)里,构建和脚本(`scripts/variant.sh`)读它们:

| | dev | public |
| -- | -- | -- |
| 应用 | `Pi Roam Dev.app`,名为 "Pi Roam Dev" | `Pi Roam.app`,名为 "Pi Roam" |
| Bundle id 和 URL scheme | `com.earendil.pi-roam.dev` | `com.earendil.pi-roam` |
| 图标 | `App/AppIconDev.icon`:无色玻璃里的 Pi logo | `App/AppIcon.icon`:有颜色的 Pi logo |
| 文件(CI,dl) | `Pi-Roam-Dev.dmg`、`Pi-Roam-Dev-<version>.dmg` | `Pi-Roam.dmg`、`Pi-Roam-<version>.dmg` |
| dl.earendil.com 的应用和频道 | `pi-roam-mac-dev`:`nightly`、`test` | `pi-roam-mac`:`stable` |
| 命令行安装在 dl 上的频道(`pi-roam`) | `nightly` | `stable` |
| GitHub environment | `pi-roam-mac-dev-release`,无审核者 | `pi-roam-mac-release`,它的审核者批准 `sign`、`publish-app` 和 `publish-cli` |
| Sparkle 密钥对 | 它自己的 | 它自己的 |

两个变体运行同样的 Pi,这台 Mac 上 Pi Roam 自己的,像 Terminal 里的 `pi-roam`:按名字(`pi-roam [--pi <name>]`,`pi-roam list --json` 列出),它们的数据在 `~/Library/Application Support/Pi/pis`,配置和插件在 `~/.config/pi`,默认 Pi 在 8799。它们也共享运行时副本(`~/Library/Application Support/Pi/runtime/<key>/`):每个构建按它 manifest 的哈希复制一份,除了崩溃者的 staging 文件夹,没有东西移除一份副本,都在副本的锁下(`Runtime.swift`),所以哪个应用都拿不走另一个应用的 Pi 运行于其上的副本(修剪,ERNDL-1385,是保住每份运行中的 Pi 在用的副本)。两个应用都开着时,一个 Pi 只运行一次:发现它在运行的应用照用它(它开始的 `ask`,`LocalPi.swift`),不管是哪个应用或命令启动的、它从哪个构建运行;任一个应用的停止(它的开关,或它退出时的 Stop)对两个都停掉它,另一个的窗口像等任何消失了的 Pi 一样等它。每个应用保留自己的 user defaults(它 bundle id 的):它打开了哪些 Pi、它的窗口、它的菜单栏项。

**给早期 dev 应用的测试者**(`Pi Roam.app`,bundle id `com.earendil.pi.dev`,从 `https://dl.earendil.com/pi-mac-dev/nightly` 更新):它两个变体的更新都收不到,因为 Sparkle 只把一个应用从它自己的 feed 更新到它自己的 bundle id。从它频道的 DMG 全新安装 Pi Roam Dev,然后把旧应用移到废纸篓。它的 Pi 也是新应用的 Pi(`~/Library/Application Support/Pi/pis`,它们的配置在 `~/.config/pi`):没有东西要挪。

应用在说出自己名字的地方都按它的显示名称呼自己(`AppName.swift`,读一次):About、Quit、Allow … to Open at Login…、菜单栏项的 VoiceOver 名字、移进 Applications 的 alert 和更新提醒(dev 应用里的 "Quit Pi Roam Dev")、string catalog 里为它带着 `%@` 的 key。

每个本地构建都是 dev 变体:Xcode 的、`make` 的、测试的。一个脚本构建、签名或检查 `PI_VARIANT` 点名的变体(`dev`,默认,或 `public`),`xcodebuild` 用 `PI_VARIANT=public` 构建它。测试的 target 是 dev 应用的(`com.earendil.pi-roam.dev.apptests`、`com.earendil.pi-roam.dev.uitests`)。两个变体都把 Pi Roam 的版本(`apps/roam/package.json`)当作它们的短版本,把提交的分钟当作 `CFBundleVersion`。workflow 保留每个变体的 dl 应用、environment 和 Sparkle 公钥(`DEV_*`、`PUBLIC_*`),`scripts/release-keys.sh` 也读它们。p2 的 `Pi.app`(`com.earendil.pi`,安装为 "Pi Classic")对两者都是另一个应用。

## CI

一个 workflow,`.github/workflows/pi-roam-mac-release.yml`(ERNDL-1089),为一个提交测试、构建和检查应用,并在 main 上签名并发布它。它的头部列出各 job 和每个做什么;它们背后的决定:

- 一次运行构建一个提交:它 dispatch 的 `ref`(一个提交、一个像 `stable` 的分支、一个 release tag),否则它自己的,在 main 上的运行即 main 的头;`plan` 解析它,每个 job 检出它。这个提交必须带着这套发布设置(`scripts/variant.sh`):`plan` 拒绝更旧的,那个构建不出这些变体。运行本身留在它被启动于的 ref 上,发布时在 main:dl 只收这个 workflow 在 main 上的发布。
- 频道挑变体:`stable` 是公开应用,`nightly` 和 `test` 是 dev 应用;什么都不发布的运行构建 dev 应用。
- 一次运行只在 main 持有它的提交时发布它(每个频道都如此:一个 `stable` 分支或 tag 必须点名 main 的一个提交)、`plan` 发现它比频道的构建新(git 的历史和版本,`scripts/channel.sh`)、且 `ci.yml` 为它通过过(`ci.yml` 在到 main 和 tag `v*.*.*` 的 push 上运行;一个提交 3 分钟后还没有它的运行——紧跟一次 push 的 dispatch 的等待——就让一次 dispatch 的 `plan` 失败,并让一次计划运行什么都不发布):红的 `ci.yml` 意味着那晚没有构建,也没有更旧的提交顶替着签(owner, 2026-12-08)。还没有构建的频道收任何提交。`plan` 在构建任何东西之前问,所以 notarization 不花在一个没人得到的构建上(owner, 2026-12-10);什么都不发布的计划运行什么都不构建。
- pi-ai 的模型数据被 gitignore,从每小时都在变、有时拒绝请求的上游 catalog 获取(一次 HTTP 429 弄挂过运行的测试)。`model-data` 取一次,于是这次运行构建和测试一个快照,一次拒绝代价是重试,不是整个运行。
- 应用和命令行安装发布同一个构建,`build-pi-roam` 的(`apps/roam/docs/install.md`, "The build"),Pi Roam 的发布测试跑一次,在它的 trial 里,对着这次运行发布的组件。npm 形式在它发布的地方测(`build-binaries.yml`)。
- `verify` 检查发布的 DMG 和从它里面复制出来的应用:它检查的就是人们安装的。`verify-ad-hoc` 是一个自己的 job 而不是 `verify` 的一种模式,所以每个都一路读下来,没有 key 的 job 不等有 key 的。
- 两个发布互不等待;每个在它的频道锁下再问一次它的频道(一个 dl 应用和频道一次一个发布,从不切断,dl 的保证如此假设)。
- 超时是 20 分钟,是各 job 平时时间的几倍:`sign` 和 `publish-app` 45(notarization 的等待、那些差值),`plan` 50(它最多等 `ci.yml` 45)。

一次发布东西的 `nightly` 或 `stable` 运行把组件放上 dl 的 `pi-roam`(命令行安装的)的同一个频道;一次 `test` dispatch 什么都不发布(`pi-roam` 没有 `test` 频道),tar 留作约 360 MB、30 天的 artifact。

nightly 计划、pull request 和 push 都暂停了;workflow 只在被 dispatch 时运行:

```sh
gh workflow run pi-roam-mac-release.yml --ref main -f channel=test                  # main's head to the test channel
gh workflow run pi-roam-mac-release.yml --ref main -f channel=stable -f ref=stable  # branch stable's commit to stable
gh workflow run pi-roam-mac-release.yml --ref <branch or tag>                        # builds and checks that ref, ad hoc
```

只有 main 签名并发布。当 `plan` 因为 `ci.yml` 为提交失败而什么都不发布时,先让 `ci.yml` 对它变绿(不稳定的测试用 `gh run rerun <id> --failed`,真实失败修它);然后同一个提交就重跑这次运行,更新的提交就开一次新的。`channel=test` 不是彩排:它签名、notarize 并发布到 `test` 频道;`channel=nightly` 发给已安装的 nightly,`channel=stable` 发给已安装的公开应用。重新开启后,计划把 main 的头作为 nightly 发布,无人值守:dev environment 没有审核者。

只有 `sign`、`publish-app` 和 `publish-cli` 持有 key,且只在 `plan` 说这次运行发布时:变体的 environment 里的 `sign`、`publish-app` 和 `publish-cli`,每个只从 main 部署。`sign` 持有证书和 notary key,`publish-app` 持有变体的 Sparkle key 和给 dl 的 GitHub OIDC token,`publish-cli` 只有那些 token(dl 要求 token 的 `environment` claim)。它们只运行 Apple 的和 Sparkle 的工具以及检出目录里的脚本,应用的任何东西都没有;脚本和它们签的代码是一个提交。team 和证书种类是 workflow 的(`RELEASE_TEAM`、`RELEASE_IDENTITY`),所以只改一个 environment 改不了签的是什么。dl.earendil.com 只从那个变体的 environment 里 `pi-roam-mac-release.yml` 在 main 上的一次运行收一个变体的频道,`pi-roam` 的 `nightly` 只从 dev 变体里的一次,它的 `stable` 只从公开变体里的一次(earendil-pkg 的 `src/dl/config.ts`):GitHub 的 token 点名运行的顶层 workflow,所以从任何其他 workflow 到达的发布被拒,文件保住它的名字。

`scripts/release-keys.sh dev|public <command>` 把那些 key 上传为变体的 environment 的 secret,每个先检查:

- 证书,两种方式之一。CI 签名用的身份(Earendil Works GmbH 的,`6R72WLY85S`)已经在本地签名者的 login keychain 里:`upload-keychain-certificate` 把它上传到变体的 environment,如下检查(恰好一个 workflow 的 team 和种类的有效身份,由 Apple 的 Developer ID G2 中间签发),它的 key 从 `security export` 对 keychain 身份的导出里取出,macOS 会要求人允许;每个变体跑一次。改用新证书:`request-certificate` 做签名 key 和一个上传给 Apple 的 CSR,两个变体共用一个;`upload-certificate <file.cer>` 拿 Apple 的证书对那个 key、workflow 的 team 和种类、以及 Apple 的 Developer ID G2 中间(它到 macOS 信任的 Apple roots 的链)检查,然后两个都上传。每个变体用同一个文件跑一次:第一次还把它们导入 login keychain(备份,以及经 `.env` 的本地发布签名),并警告——除非本地签名随后恰好找到那一个身份(续期之后旧证书也在:删掉它);第二次删掉 pending 的 key。
- `upload-notary-key <AuthKey_ID.p8> <issuer ID>` 在 notarytool 接受一个 App Store Connect API key 之后上传它一次,每个变体一次。
- `make-sparkle-key` 在 login keychain 里做变体的 Sparkle 密钥对(它的账号是变体的 dl 应用),上传私钥并打印公钥,给 workflow 的 `<VARIANT>_SPARKLE_PUBLIC_KEY`;私钥放进密码管理器。它在账号已有 key 或 workflow 已信任一个时拒绝。
- `upload-sparkle-key` 上传 login keychain 里变体的 Sparkle key,只在它的公钥是 workflow 的那个时。它从不做新的:新 key 会停掉已安装应用的更新。
- `create-environment` 创建变体的 environment,只从 main 部署;公开变体的还把已登录的 `gh` 用户设为它的必需审核者(允许自审,所以一个人能批准自己的运行)。更多审核者在 GitHub 里加:仓库的 Settings › Environments › `pi-roam-mac-release` › Required reviewers。`status` 列出哪些 secret 上传了、何时,从不出它们的值,以及 environment 的保护规则:它的审核者和它的分支策略。

在一个变体的密钥对做出之前,workflow 为它的公钥持有一个占位符,`plan` 让要发布那个变体的运行失败。

你自己在终端里跑它,不要经 agent:key 从文件和 keychain 直接进 `gh secret set`,从不进输出。它的头部列出各命令。

应用在 job 之间以 `scripts/app-zip.sh` 的 zip 移动,解包进一个新文件夹之前按它的 sha256 和名字检查(全在变体的应用里,`Pi Roam Dev.app/`);Pi Roam 的构建作为 `pi-roam-build.tar`,`build-app` 和 `publish-cli` 用 `scripts/unpack-build.sh` 同样检查它(只有 manifest 和它的组件,没有链接);签名 keychain 是 `scripts/keychain.sh` 的。一次运行留下 `pi-roam-build.tar`(发布时 30 天,否则 7 天)、`<file name>-unsigned.zip`(`Pi-Roam-Dev-unsigned.zip`,7 天)和 `pi-roam-model-data`(3 天);签名的运行还留下 `<file name>.dmg`(30 天)和 `Pi-contents`(90 天);每次运行都有 `build-daemons` 的 `pi-env-*` daemon(仓库的默认保留期),`build-pi-roam` 取它们。这些文件的名字里没有空格,应用有:dl 一个都不要(earendil-pkg 的 `src/dl/names.ts`),一个名字服务构建、CI 和 dl。

### 内容报告

签名策略决定发布什么;内容报告逐文件说明里面有什么、以及自频道当前构建以来什么变了(`scripts/contents.sh`,ERNDL-1089)。`verify` 为它从 DMG 里复制出来的签名应用写一份(`Pi-contents`,保留 90 天)并显示在 job 的 summary 里:每个文件和链接连同它的大小、模式和 sha256(`files.tsv`)、payload 的每个包连同它的版本(`packages.tsv`)、`sign-app.sh` 签的代码连同它的架构、identifier、team 和 entitlements(`code.tsv`),以及每部分的合计(`summary.md`)。它的 diff 与发布频道当前构建的那次运行的报告比,频道点名它(它 JSON 里的 `run`):各部分的大小、增加、移除或换了版本的包、签名变了的代码,以及增加和移除的文件。它从不让 job 失败:大小被跟踪,不被限制(owner, 2026-12-12),DMG 的 150 MB 是 `dmg.sh` 和 `verify` 的。

应用没有 secret 扫描(owner, 2026-12-10):它里面的东西来自仓库,GitHub 的 secret scanning 覆盖它,以及来自 npm,npm 是公开的;构建 job 没有 secret。

报告一个本地构建:`scripts/contents.sh "build/Pi Roam Dev.app" build/dist/Pi-Roam-Dev.dmg https://dl.earendil.com/pi-roam-mac-dev/nightly <folder>`(diff 需要 `gh` 的登录)。还没有构建的频道给一份没有 diff 的报告。

## 更新

带 feed 的打包构建经 Sparkle 2.10.1 自我更新(ERNDL-1383;Updater 的 macOS 部分是 ERNDL-1218)。它每 4 小时、以及启动时上次检查更旧时,检查频道的签名 appcast(`https://dl.earendil.com/<dl app>/<channel>/appcast.xml`,变体的应用和频道,ERNDL-1608),并在后台下载。更新器在应用停在原处之后开始:在移进 Applications 被提议之后(不从只读磁盘映像,Sparkle 在那里换不了应用,而一次失败的检查算作它的最后一次)。

- **Check for Updates…**在应用菜单里跟在 **About Pi Roam** 后面,菜单栏项的菜单里也有(两处都放:该项可能被藏;从那里应用先到前面,免得 Sparkle 的窗口躲在另一个应用的后面)。一个下载好的更新等着时,**Restart to Update** 在两个菜单里都安装它并重新打开 Pi Roam;在那之前 Sparkle 不再检查。
- **Quit** 也安装等着的更新,但不重新打开 Pi Roam:Pi 服务器在应用下次启动时移到新版本(ERNDL-1218)。
- **提醒:**等了一周的更新(Sparkle 的急迫间隔,从它就绪那一刻算起)带来一个 alert,"An update is ready. Restart Pi Roam to update?",带 **Restart to Update**(Return)和 **Later**(Escape),只在 Pi Roam 是活跃应用时、从不盖在另一个应用的窗口上、没有 Dock 弹跳;每次回答后再一周,从给出那一刻算起(owner, 2026-12-08)。alert 不挡任何东西:它是盖在 Pi Roam 窗口之上的自己的窗口,不是模态会话,另一个应用活跃时藏起来,它的更新消失时它也跟着消失、或从不显示。另一个更新替换等着的那个,连同它的问题,并得到自己的一周。这一周在应用运行时计数:Sparkle 的安装器在应用随时结束时装入更新,所以没有更新跨一次启动等着。
- **已安装的应用保住它的名字:**更新把新构建装在应用所在处,用它在那里有的名字(Sparkle 按 bundle id 在更新里找到应用,`Autoupdate/SUInstaller.m`),人改过名的也如此。Sparkle 给已安装应用改名(`SPARKLE_NORMALIZE_INSTALLED_APPLICATION_NAME`)是 Sparkle 自己构建的设置,应用嵌入的 framework 里关着,没有 Info.plist key。应用的菜单栏名字照旧是构建的;Finder 显示文件的名字。
- **Settings:**`App/Info.plist` 里 Sparkle 的 key。feed 和 key 来自构建(`PI_FEED_URL` 和 `PI_SPARKLE_PUBLIC_KEY`,Xcode build settings),所以一个 Debug 构建、或不用它们打的包,没有更新器也没有这些菜单项;不是带 host 的 http(s) URL 的 feed、或 Sparkle 拒绝的 key,让更新器 `unavailable`。feed 总是构建的,从不是 user defaults 里的。发布只用频道的 feed 和 key 签,这些 key 照它们的样子(`scripts/sign-app.sh`)。
- **一个有意留下的例外:**`SUSignedFeedFailureExpirationInterval` 留在 Sparkle 的默认值,20 天(owner, 2026-12-08)。一个丢了 key 的频道在 feed 签名失败 20 天后仍可更新,经一个带新 key 的 Developer ID 签名 DMG。控制 feed 的 host 那么久的人能显示未签名的 feed 元数据,但装不了任何通不过 archive 自身签名检查的东西。一个测试把 key 钉在未设置,所以设它是个决定。
- Sparkle 的 XPC service 带着签名发布且关着:应用不开沙箱。

### 发布更新

CI 的 publish-app job(ERNDL-1384)把一个验证过的 DMG 放上 dl.earendil.com 上它的频道(ERNDL-1608):dev 应用的 `pi-roam-mac-dev` 有 `nightly`,已安装的 nightly 跟着它,还有 `test`,先试一次对发布的改动、或一次端到端的更新;公开应用的 `pi-roam-mac` 有 `stable`。一个频道保有它的 feed(`<channel>/appcast.xml`)和它的文件(`<channel>/files/`),并以 JSON 回答它的当前构建(`<channel>`)。这个 job 持有变体的 Sparkle key 和给 dl 的 OIDC token,没有别的,并运行:

- `scripts/sparkle-tools.sh`:应用嵌入的那个版本的 Sparkle 命令行工具,来自对着 `scripts/pins/pins.env` 里 sha256 检查过的 Sparkle Swift package artifact(与 `PiKit/Package.swift` 一个版本);
- `scripts/appcast.sh`:读频道的 feed,它必须在 job 发现频道时的那个状态,检查它的签名和它列出的每个构建,下载最新 3 个的 DMG 并每个对着它的条目检查,拒绝不比那些新、跟着另一个 feed 或为另一个最低 macOS 的构建(Sparkle 那时会把更旧 macOS 的构建留作自己的分支并重做它们的 delta:抬高部署目标需要在那里自己的改动)。它用 Sparkle 的 BinaryDelta 从最新 3 个构建的各一个做出到新应用的 delta,一次 2 个,然后 Sparkle 的 `generate_appcast` 写新的条目(它的最低 macOS 和 Apple silicon 从 bundle 读出),带着那些 delta 和签过名的 feed,feed 保住最新 7 个版本(owner, 2026-12-08)。一个落后超过 3 个构建的已安装应用下载 DMG;Sparkle 在应用处检查 delta,装不上一个的应用也下载 DMG。它按新应用给 delta 命名,`Pi Roam Dev<new>-<old>.delta`;dl 的名字里不收空格,所以 `appcast.sh` 把每个改名为 `Pi-Roam-Dev<new>-<old>.delta`,feed 里的 URL 跟着改,再签一次 feed。它检查这自己造成的:签名、其他条目与列出的完全一致、每个下载的构建恰好一个 delta。大小进 job 的 summary。一个构建在频道上是 `Pi-Roam-Dev-<version>.dmg`,装着 `Pi Roam Dev.app`(公开应用的 `Pi-Roam-<version>.dmg`,装着 `Pi Roam.app`)。频道的第一个构建没有 feed 可读,得到一个一条目的 feed;
- `scripts/publish-app.sh`:上传 DMG 和 delta,超过 64 MiB 的文件分块传(请求体不得超过 `earendil.com` zone 的 100 MB;earendil-pkg 的 README, "Large files, in parts"),然后是 feed,它移动频道(每个请求带自己的给 dl 的 GitHub OIDC token;5xx 回答再试一次),并检查频道提供它。

一次运行是否发布是 `scripts/channel.sh` 的回答:只有比频道在 git 历史里靠前、版本也更高的提交。`plan` 在构建任何东西之前问(只有更新的提交被签),`publish-app` 在持有频道的锁后再问一次(一个 dl 应用和频道一次一个发布),并把频道的版本交给 `appcast.sh`,它的 feed 必须在那个状态:被另一次运行的发布追上的运行什么都不发布,它发布之后的重跑会失败,留给人看。

delta 小只在一个构建不改它不必改的文件时:Sparkle 逐文件比较,带着存代码签名的扩展属性的文件根本不做 delta(只有 Mach-O 文件和 bundle 被签,由 `sign-app.sh`)。`scripts/test/appcast.sh` 对着 loopback 上的 dl 替身(`scripts/test/stand-in-dl.py`)运行 `appcast.sh`,用 PiKit 已解析 package 的 Sparkle 工具;`scripts/test/publish-app.sh` 对着它运行 `publish-app.sh`,`scripts/test/publish-cli.sh` 也对它运行 `publish-cli.sh`,后者发布 Pi Roam 的组件(`publish-cli`)。

## 多个 Pi

每个窗口显示一个 Pi,可以在原地切换到另一个:

- **Pi 目录**(`PiDirectory.swift`,应用的 delegate 拥有它,窗口从环境里读它):各来源的 Pi(`Pi.swift`:一个身份、一个状态、路由按最佳在前),按身份合并。两个来源:
  - This Mac(`ThisMacSource.swift`):应用的 `pi-roam`(`PiRoamCommand.swift`:Release 应用的运行时副本、Debug 构建的检出目录)运行 `pi-roam list --json`,它的答案按 wire input 读;默认 Pi 总是列出,应用启动的就是它。每个 Pi 说出它注册为哪个 Radius server id:运行中的 Pi 被问(Radius 插件的命令 `radius-status`,`RadiusCommands.swift`),答案按数据目录记在 user defaults(`radiusServers`)里,留给停下之后的那个 Pi;说没有的 Pi 被忘掉,说不出的保留记下的。这个来源留着它们,因为只有它知道每个 Pi 的数据目录和状态。运行中的 Pi 用所有者在 Radius 给它的名字命名(Settings → Radius),来自同一个答案,否则用它的本地名:从不用设备在没给出名字时 Radius 拿到的主机名,也不用 Radius 那份名字的副本,那个分不清两者。这个名字在 Pi 运行且说不出口时留在内存里,它停下就丢掉(停下的 Pi 按它的本地名命名:没法问它是否改过名);不说话的更旧 Pi 没有名字。
  - Radius(`RadiusSource.swift`):默认 Pi 所登录的 Radius 账号自己的 Pi,问默认 Pi(`radius-pis`):应用不持有 Radius token。以账号的组织为标题,每个 Pi 按它的 gateway、组织和 server id 命名(`Pi.ID.radius`);online 即运行,offline 即停着(Radius 在离线 30 天后丢掉一个 Pi:应用自己不记时间),unknown 即不知;页面不说话 host bridge 的 online Pi(一个 p2 Pi)列出但显示不了。别人分享给这个账号的 Pi 跟在后面,来自任何组织(在 Radius 没有自己 Pi 的人只得到这些):各按它的组织(它的 `Pi.ID.radius` 带着那个组织),名为 "<name> · <organization>"(Radius 不给所有者命名,只给 Pi 和它的组织),并在那里打开(`radius-open` 带它的组织;账号自己的打开不带,因为更旧的 Pi 都不带)。登出时,它的列表提供默认 Pi 的登录;Radius 不向账号提供 Pi 是自己的一份列表,没有 Radius 命令的默认 Pi(更旧版本的 Pi Roam)也是。默认 Pi 没运行或在开始时,它保持加载直到第一次答案,然后把它的 Pi 留在一份失败的列表里。

  被几个来源列出的一个 Pi 是一个 Pi,显示在第一个列出它的来源的分区里,按那个来源说的命名,它的路由依次是各来源的。它的状态是第一个来源的,除非那个来源说不清(unknown、不应答)而另一个看到它在运行:那它就是运行着(This Mac 问不到一个 Radius 视为 online 的 Pi)。This Mac 列为停着的 Pi 在 Radius 说 online 时保持停着:一个 Pi 不能既是又是,所以链接过期了,以 This Mac 的话为准;Radius offline 什么都不说明(远程访问关着时 Pi 离线运行)。This Mac 和 Radius 都知道的一个 Pi 是本地 Pi:账号自己的一个 Pi(在它的组织里,没有分享给它)带着一个 This Mac Pi 注册成的 server id 就合并进它,它保住它的名字和它的开关,它的 socket 是第一路由、Radius 是下一个,于是 Radius 分区里账号自己的 Pi 只是别的机器的(过期的 id 最坏把同一个 Pi 显示两次,直到它再运行);`pi(id)` 用它的 Radius 身份找到本地 Pi。光有 server id 不够:Radius 只在一个组织内保持唯一,所以从另一个组织分享给账号的一个 Pi 可能带着一个 This Mac Pi 在账号里注册成的 id;Pi 对任何别的 gateway、组织或账号做一个新 id(Radius 插件的 `remote.ts`),所以账号里带那个 id 自己的 Pi 就是同一个注册。This Mac 的列表不知道一个 Pi 注册在哪个组织(`radius-status` 只点名 server id),所以链接从 Radius 的列表做出:分享给账号的一个 Pi 从不是 This Mac 自己的,包括一个登录到另一个把这个分享给这个的账号的 This Mac Pi,它仍是一个自己的 Pi,经 Radius 到达,像一个分享给这个账号的 Pi。一个在本地 Pi 的 Radius 身份上的窗口(比如恢复的)取本地的那个,它的值被改写,于是它经 socket 打开,它的切换器、开始、遮罩和路由都是本地 Pi 的;直到 Radius 把那个身份列为账号自己的(第一次恢复在 Radius 回答之前),它像 Radius Pi 一样等。目录何时刷新是一张显式的状态表(`PiDirectoryState.swift`):启动的步骤结束(移进 Applications)之前什么都不做,然后所有来源一起;之后,应用变活跃、任何菜单打开(AppKit 只告诉它一个菜单开始跟踪了)、Dock 的菜单、应用自己的开始和一次询问结束(`RefreshPisAction`,在环境里:Pi 停止应答的窗口每次等待问一次)。每个来源一次一个运行,期间一个请求再跟一个;没有计时器。
- **窗口**(`PiWindow.swift`):它的值,窗口的 UUID 和它 Pi 的身份,SwiftUI 在重新启动时恢复;它 Pi 的页面(`PiPage.swift`)为它切换到的每个 Pi 重做,前一个页面丢掉;它上次显示的每个 Pi 的路由记在内存里,回来时加载;它的标题是 Pi 的名字,藏在 bar 里。页面经 Pi 最佳路由的连接到达它的 Pi(`PiConnection.swift`:这台 Mac 的 Pi 用命令通道,账号的用 Radius)。应用打开的窗口(`OpenWindows.swift`,只有值)和 `openPi`(`OpenPiAction.swift`)在新窗口里打开一个 Pi,或把显示它的窗口带到前面。
- **一个 Radius Pi** 经默认 Pi 在它的 Radius origin(`https://<label>.rdtun.com`)上打开,默认 Pi 持有账号的登录(`RadiusConnection.swift`);窗口的状态表是这台 Mac 上一个 Pi 的那张(`WindowState.swift`,不变)。它的 origin:先要账号的 Pi(`radius-pis`),因为 Radius 铸一个 grant、而那个 origin 离线时也把它换成一个 Pi(那样的页面会失败并止于后备界面),所以只有账号列为 `online` 的 Pi 才继续;然后一个 grant(`radius-open`,对 `/`:应用从不加载 grant 的路径;在 Pi 的组织里,除非那份列表说它是账号自己的,后者打开不带组织,因为更旧的 Pi 都不带,在目录列出它之前就恢复在一个分享 Pi 上的窗口也如此)被换掉——不带它的路径、像标签页自己的一次加载——换成那个 origin 的 view cookie(`ViewCookie.swift`:一个不留 cookie 的临时会话,204 带 `Set-Cookie`),应用把它放进 Pi 自己的数据存储,按它的 gateway、组织和 server id 作 key(`PiDataStore.swift`);grant 的 origin,https(http 只在 loopback,给替身),就是 Pi 的。它的登录:那个 origin 上 Pi Roam 的 `radius` 登录(`/_pi-roam/sign-in/radius/`),像所有者链接一样从 `/_pi-roam/signed-in` 发出(`PageSignIn.redeem`),登录像任何 Pi 一样被保留和复用:所有者,或在分享给账号的一个 Pi 上分享给它的那个人,Pi 在他们在那里有角色时按他们的 Radius 身份让他们登录(用一个分享的 Pi 在线检查过:它的 grant 换掉了,登录的 post 答了一个 token)。一个 offline 或 unknown 的 Pi、账号不列的一个(或现在登录着另一个账号)、没有 grant(登出、没提供 Pi、没有这样的 Pi、更旧的默认 Pi、默认 Pi 没运行)或一次被拒的交换,都是一个不应答的 Pi:窗口等着,退避(`PiWait`,页面模型的等待:每次询问是两个对 Radius 的请求),5 秒,然后每次翻倍直到一分钟,Pi 应答后从 5 秒重来;没人能看见窗口时(应用不活跃、或窗口最小化)它什么都不问,人转回它时(窗口变成 key、应用活跃、窗口从 Dock 回来)立刻问、从 5 秒重来。这台 Mac 上的 Pi 每秒都问,看不看到都问。为了页面的寿命,view cookie(12 小时)每 6 小时用一个新 grant 续,失败后 5 分钟,在连续的时钟上,页面从不重载;cookie 照样过期的页面被 origin 送到 gateway 的 `/pi/forward`,窗口取消它、当作它的 Pi 丢了(`PiConnection.loss`、`PageNavigation.swift`):它在 forward 点名的路由上要一个新 grant 并重新登录。
- **Sign In to Radius…**(各菜单、菜单栏项、遮罩;`BrowserSignIn.swift`)不像 p2-mac 的:它不开应用自己的窗口,默认 Pi 以浏览器的方式开始登录(`radius-login` 带 `{"way":"browser"}`,`RadiusCommands.swift`)并应答 Radius 的 authorize 地址(wire input:https,http 只在 loopback),应用在人的浏览器里打开它;Radius 把浏览器送回 Pi 自己的回调,它完成登录,切换器在目录下次刷新时填满(人回来时应用变活跃)。一个开不了的登录(默认 Pi 没运行或在开始、更旧的那个拒绝浏览器方式或答一个 device code)显示一个说明原因的 alert。一个进行中的时候第二次挑会开始另一个。
- **菜单们**:同一个 SwiftUI 视图显示这些 Pi(`PiMenuContent.swift`:每个来源一个分区、加载或失败时一行、每个 Pi 按名字和状态、分享给 Radius 账号的 Pi 在它自己的分区之后另占一个分区,"Shared with you";账号登出时 Sign In to Radius…,在人的浏览器里(上面);Radius 不向账号提供 Pi 或默认 Pi 没有 Radius 命令时没有 Radius 分区;应用显示不了的 Pi 禁用,带一行说明,作为它条目的 subtitle)在切换器里(`PiSwitcher.swift`:窗口按钮和 Back、Forward、Home 之后的一个 toolbar 菜单,窗口的 Pi 打勾;页面把它收到区域 `pi-switcher`,它的 titlebar 区域在其后)和 Dock 的菜单里(来自 delegate 的 `NSHostingMenu`:挑一个把显示该 Pi 的窗口带到前面,否则开一个)。挑一个 Pi 时按着 ⌥ 在新窗口打开它,从那次挑取自己的事件读(`NSApp.currentEvent`)。File › New Window ⌘N(`PiCommands.swift`)在最前窗口的 Pi 上开一个窗口。视图填哪个菜单是它自己的一个值(`PiMenuContent.Menu`:切换器、Dock),它决定 Pi 的状态怎么显示(`PiMenuLabel.Look`)。切换器在每个 Pi 的名字前显示它的点(`PiStateDot.swift`),实心、由颜色说明:运行时绿色,开始时也是(这时在切换器的标签里脉动,开了 Reduce Motion 和在菜单里时恒定),不应答时琥珀色,停着或 unknown 时灰色;VoiceOver 说出它状态的词,这些词能把正在开始和运行区分开。macOS 27 起 AppKit 藏起一个菜单项的图像,除非该项要它(`NSMenuItem.preferredImageVisibility`);这个点通过一个 title 和 icon 样式的 label 要它(量过:不要时任何菜单里都没有点)。Dock 的菜单根本不画任何条目的图像(量过,要了也没用):它只显示每个 Pi 的名字,没运行时它下面一行是它的状态("Starting…"、"Not running"、"Not answering";运行中或状态不知时没有,因为没什么可说),它状态的词作为条目的 help,VoiceOver 读它(tooltip,运行中的 Pi 也有)。应用显示不了的一个 Pi 在运行(Radius 只在它 online 时知道它的页面):它的那行就是说明的那个。菜单栏项的菜单是 AppKit 的,它的 Pi 是它们自己的行("菜单栏项")。
- 等一个命名 Pi 的窗口的**遮罩**说目录对它的说法(`WindowCover.swift`):正在开始、没在运行、不应答、不在这台 Mac 上了;Radius Pi 则是默认 Pi 登出了 Radius,带 Sign In to Radius…(在人的浏览器里)、Pi 离线、Radius 不知道它状态时的 "Waiting for <name>…"、或它不在 Radius 账号里(账号回答时没有它、或不再有 Pi)。默认 Pi 的遮罩说应用对它的开始到哪一步了,命名 Pi 的被要过一次开始后也如此;在那之前,停着的命名 Pi 的有 Start Pi(Debug 构建:启动它的命令,`pi-roam --pi dev`,和 Copy)。

## 链接

一个分享的 Pi 的页面在浏览器里打开;人可以选择改在应用里打开它,经一个点名 Pi 的 id 和页面路由的深链。应用是个宿主:它从不解析这个 id,而是问默认 Pi 这个 id 点名的是哪个 Pi,并在该路由上打开那个 Pi 的新页面(设计:https://radius.earendil.com/artifact/01ma7cvk06epqb5yvrparh4jsq)。一个链接要么打开它的 Pi,要么什么都不发生(owner)。

- **人看到什么**:一个点名某个 Pi 的链接把已经显示那个 Pi 的窗口带到前面、它的页面在该链接的路由上重做,或在那个路由上开一个新窗口。别的什么都不开窗、什么都不显示(没有 alert、没有提示),因为链接留在浏览器的标签页里:Apple 的 HIG("Alerts"、"Best practices")要求少用 alert、避免只用来告知的,而 macOS 在应用看到 URL 之前就把它带到前面(Apple 的 "Defining a custom URL scheme for your app":"the system launches your app, if necessary, and brings it to the foreground")。应用的窗口都不在屏幕上时应用退到后面(`NSApp.hide`:macOS 在它之前先激活应用、浏览器);有窗口在屏上时,Pi 留在前面。发生了什么被记下来(`pis`, "link: ")。
- **接受的代价**(owner):指向一个窗口正显示的 Pi 的链接重载那个窗口的页面,因为切到另一个 Pi 会重做页面,于是页面上未保存的状态(没发出的草稿、滚动位置)丢了;应用凭默认 Pi 的回答打开一个 Pi,自己没有检查,所以指向一个 p2 Pi 的链接开出一个显示不了它页面的窗口;Pi 的窗口在屏上时,什么都没开的链接让 Pi 留在前面而不是浏览器;经一个什么都没开的链接的启动让应用没有窗口地跑着,在 Dock 里(在那里点一下打开默认窗口,SwiftUI 自己的 reopen)。
- **scheme**是应用的 bundle identifier(`com.earendil.pi-roam`,dev 应用的 `com.earendil.pi-roam.dev`),所以每个变体打开自己 scheme 的链接,在 `App/Info.plist` 的 `CFBundleURLTypes` 里声明为 `$(PRODUCT_BUNDLE_IDENTIFIER)`(role Editor;Xcode 没有它的 `INFOPLIST_KEY_` 设置)。`sign-app.sh` 只检查 bundle id 和 Sparkle 的 key,所以这个 key 原样通过。
- **打开入口**(计划中,尚未构建):分享 Pi 链接旁的 "Open in Pi",由 Radius shell 或 radius 插件的页面做出;两者都可以提供公开应用的 scheme 和 dev 应用的。
- **深链**,唯一的 URL 形式:`<bundle id>://open/<pi id>/<route>?<query>#<fragment>`(`DeepLink.swift`)。例如 `com.earendil.pi-roam://open/01a27dfb-bc79-7167-abde-65baaf6a6e4f/at/w/ws?app=pi.coding.app` 点名 Pi `01a27dfb-…`(一个 Radius server id)和路由 `/at/w/ws?app=pi.coding.app`;单独的 `…://open/<id>` 是路由 `/`,`…://open/<id>?app=x` 是路由 `/?app=x`;fragment 是路由的。它按 Pi 的 id 点名它,不是按指向它的链接(owner):入口知道 Pi 的 id,而它的地址是中继自己的(隧道的 host,会被另一个中继或后来的地址替换),所以应用不读链接、默认 Pi 回答也不需要中继的地址簿。当作信任边界读,因为任何页面或应用都可能打开它,它的各部分照写的算(编码后的):scheme 是 bundle id(不分大小写),host 是 `open`,没有 user、没有端口(host 后面直接是路径,也不许空端口或溢出端口),第一个路径段是 Pi 的 id(字母、数字、`.`、`_`、`-`,1 到 128 个字符,所以没有 percent-encoded 的东西),路径的其余部分连同 query 和 fragment 是路由,照写的算,整个 URL 至多 8192 个字符。路由必须是一个页面的,它路径的各段按默认 Pi 的 router 解码的方式解码(`%2e` 是 `.`,`%5Fp4` 是 `_p4`):没有以 `//` 开头的、没有解不出来的(`%FF`)或解成 `/`、`\` 或 NUL 的段(router 拒绝这些)、没有 `.` 或 `..` 段,第一段也不是 `_pi-roam` 或 `_p4`(Pi Roam 自己的);query 和 fragment 是页面的。默认 Pi 拒绝同样的,应用在自己的边界上检查它们。别的什么都不开。
- **它怎么来**:到应用的 delegate,不是到窗口。SwiftUI 只把外部 URL 路由给一个 scene 的窗口,没有窗口接时它就做一个,而什么都没开的链接不该如此;所以窗口组不接受外部事件(`handlesExternalEvents(matching: [])`,`App/PiApp.swift`),delegate 的 `application(_:open:)`(应用的 `@NSApplicationDelegateAdaptor`,管 SwiftUI 不覆盖的应用级事件)把 URL 交给链接打开器(`LinkOpener.swift`)。它经 SwiftUI 的 `openWindow` 打开一个 Pi,像菜单栏项那样(`OpenPiAction`、`existingOrNew`,先告诉后台:回到 Dock 再带到前面)。
- **何时**:一个队列,URL 的一个 `AsyncStream`,由一个任务排空,于是链接按到达顺序一次处理一个、最新的赢;一个失败过的链接在后面的来过之后就被取代,把剩下的留给那一个。一连串链接每个花一次唤醒。每个链接等应用已有的状态,从不等计时器(Observation 的 `Observations` 盖在这些模型上):启动的结束(目录的表恰好在那时离开 `waiting`),之前什么都不动,不是深链的 URL 也不动;应用的默认 Pi 开始在检查、复制、预热或开始时(`LocalPiState`),链接等着;然后不管开始的结果如何都在它的 socket 上问默认 Pi(它命令通道上的 `pi-look-up` 带 `{"pi": <the id>, "route": <the route>}`,`PiLookUp.swift`,像运行 `radius-open` 一样):期间在 Terminal 里开始的一个会回答,应用从不为链接启动它。
- **回答**(wire input;各是什么意思:`apps/roam/docs/radius-sharing.md`, "Which Pi a link opens"):`pi`(Radius 刚刚为账号列出了那个 Pi;回答只点名 Pi)立刻在那个链接的路由上打开那个 Pi,按 Radius 来源列出的身份(`Pi.ID.radius`),或目录如此知道的、注册为它的 This Mac 的那个 Pi;不应答的 Pi,它的窗口说出来(它的遮罩)。其他每个回答(`notClaimed`,路由不是页面的、另一个中继的也算,`unreachable`、`signedOut`)、没在运行、还在开始、没有这个命令的默认 Pi,以及应用读不懂的回答什么都不开:它们的原因(`LinkFailure.swift`,带着应答的中继或回答读不懂的原因)被记下来,在一个地方。
- **到窗口的路由**:`openWindow` 只收窗口的值,一个存下的格式(状态恢复留着它),路由不该进去:它每次重新启动都会回来。所以链接的页面、它的 Pi 和它的路由,在应用打开的窗口里按窗口的 id 等着(`OpenWindows.link(of:)`,一个只有那个窗口观察的 `WindowLink`,先关的窗口带走了它),窗口取它一次(`PiWindow.swift`),只在它显示那个 Pi 时(或那个 Pi 的 Radius 身份解析到的本地身份):窗口在取走之前切到别的 Pi 的一个被丢掉。还没做的页面先加载路由;那里的页面在它上面重做,像切到另一个 Pi 一样,路由在做新页面时交给它(它的身份:Pi 和链接的页面),从不从窗口记住的路由里读,前一个页面边走边写它们。之后切回那个 Pi 加载窗口上次为它显示的路由,不是链接的。一个随后取同一个 Pi 本地身份的窗口(目录晚找到了它)带着它页面显示的路由、否则带着它记得的那个,交给它重做的页面。
- **绝不**有链接自己开始、停止、登录或登出任何东西:它开一个窗口,或者什么都不开。

在 macOS 27.2.1 上量过(先一个 spike 原型验证,然后 UI 测试):一个普通的 `WindowGroup` 为每个 URL 开一个新窗口,已有窗口开着时也是。它带上 `handlesExternalEvents(matching: [])` 后,有窗口开着时一个 URL 不开第二个窗口,没有开着时不做一个,经 URL 的启动也不开;delegate 拿到每个 URL,启动时在 `applicationDidFinishLaunching` 之前。一个为 URL 被激活的 accessory 应用变成了 regular 的(它的 Dock 图标显示出来)。

在 PiKit 里测过:深链的形式和它的路由检查(`DeepLinkTests`)、请求和回答的读取(`PiLookUpTests`)、经一个替身默认 Pi 的流程、记下应用一侧的行为(`LinkOpenerTests`:启动结束之前什么都不动,解析出的链接在它的路由上打开它的页面,其他每个为它的原因什么都不开,一串按到达顺序、被取代的被这么说,没人留着的打开器没了,每次等待由它等的状态驱动)、链接的页面等它的窗口并且只为它的 Pi 被取走(`OpenWindowsTests`),以及在真实窗口里(`PiWindowTests`):新窗口先加载路由,一个显示页面在它的路由上重做的窗口(路由先加载、前一个页面释放),之后切回加载上次显示的路由,一个在取走它之前切走的把它丢掉,一个晚取到它 Pi 本地身份的带着路由。UI 测试里,构建出的应用的 scheme 的一个深链点名一个没有中继认识的 Pi id,在 Finder 前置时打开:有窗口开着时它不开、Pi 留在前面;没有开着并启动应用时,它不开、Pi 退到后面,Finder 重新在前,启动的应用继续跑(`testALinkOfNoPi…`、`testALaunchByALinkOfNoPi…`);一个解析出的链接需要一个 Radius 账号的 Pi,UI 测试的 Pi Roam 服务器没有。它们用被测应用的 bundle 打开 URL(`NSWorkspace.open(_:withApplicationAt:)`):只按 scheme(`XCUIApplication.open`)时,Launch Services 在人的 home 里启动了应用的第二个实例(量过);启动的测试随后按它的 bundle 找应用(`XCUIApplication(url:)`),因为 dev 应用的一个已安装副本可能带着同一个 bundle id 在它旁边跑。

## 菜单栏项

AppKit 的 status item 和它的菜单(`MenuBarItem.swift`,ERNDL-1220),按 Wi-Fi 菜单的样子排(owner, 2026-12-18),它的按钮是 Pi logo(`pi.logo`,bar 里 Home 的 template symbol),给 VoiceOver 起的名字是 "Pi Roam":

```
This Mac
default                                   [switch]
dev                                       [switch]
─────
Radius
Signed in to Radius · <organization>     (signed out: Sign In to Radius… alone)
<the account's Pis>                      (other machines': This Mac's are under This Mac)
Shared with you                          (while others share Pis with the account)
<the Pis shared with the account>        (each "<name> · <its organization>"; offline ones disabled, as own ones)
Sign Out of Radius
─────
Check for Updates…                       (with an updater; Restart to Update while an update waits)
─────
Quit Pi Roam                    ⌘Q
```

- **这些 Pi**是行(`PiMenuRow.swift`),按 Wi-Fi 的网络的样子排:每行一个高度(32 pt,Wi-Fi 的),Pi 的名字(This Mac 上运行中的 Pi,有就是所有者在 Radius 给它的那个:"多个 Pi")放在菜单标题开始的地方,用满整行的宽度(长名字在屏幕上查过),trailing 一侧,This Mac 的 Pi 有一个开关,Pi 运行、开始或不应答时开着。名字后面没有状态的词(owner, 2026-12-18):应用的开始或停止运行时,开关禁用,显示它要去哪;状态是这一行的 VoiceOver value 和它的 help("Starting"、"Stopping",否则是状态的词)。只有应用显示不了的 Pi 有一行,说明它的行为什么禁用。打不开的 Pi 是一个禁用的条目,它的行用 AppKit 的禁用条目标题颜色灰掉(`disabledControlTextColor`;在 macOS 27 的屏幕上比过:亮色模式相同,暗色模式差 4 % 以内),没人高亮或打开它、方向键跳过它(量过):应用显示不了的 Pi,和离线的 Radius Pi(停着,没有开关),VoiceOver 叫它 offline。Dock 的菜单没有开关,名字下面留着它的一行("Not running" 也算)。点一行(点它的名字,不是开关的区域),或它高亮时按 Return,把显示该 Pi 的窗口带到前面,否则开一个,应用被带到前面(menu bar 里的一次点击不激活它)、从后台回到 Dock;⌥ 开一个新窗口;这台 Mac 上没在运行的 Pi 被打开。开着的开关像这样一次挑取一样开始 Pi,关掉的停掉它(`pi-roam [--pi <name>] stop`),选择被记住("在后台",见下),别的什么都不做:没有窗口打开或到前面,应用不激活,Dock 保持原样,菜单开着,像 Wi-Fi 的开关之后那样(量过),开关就地显示变化;行上别处、另一个条目上或菜单外的一次点击把它关掉,像 AppKit 的菜单。开关的区域——开关和它旁边的空间——不是行的点击的一部分:点一个禁用的开关也什么都不开;应用的开始或停止运行时,开关显示它要去哪并禁用。Debug 构建不开始也不停 Pi:它的开关禁用,它们的 help 是命令(`pi-roam --pi dev`、`pi-roam --pi dev stop`)。对 VoiceOver,一行是按 Pi 命名的按钮,它的状态是 value,开关是按 Pi 命名的 switch(`AXSwitch`;量过:藏起 label 的开关对 accessibility 是一个 "toggle button",所以行的那个用一个带 label 的代表)。
- **默认 Pi 的 Radius 账号**(Radius 登录是按 Pi 的:其他 Pi 从它们窗口的 Settings → Radius 登录),在默认 Pi 起来时用 `radius-status` 读,应用变活跃时(人从浏览器回来)和菜单打开时也读(`RadiusAccountSignIn.swift`,它的表是 `RadiusAccountSignInState.swift`):登出、有登录在进行或需要再登录时 **Sign In to Radius…**,否则 "Signed in to Radius · <organization>"(禁用;只有组织,像 p2-mac 显示的),账号的 Pi 作为行,和 **Sign Out of Radius**;默认 Pi 不应答或没有 Radius 命令时 Sign In 禁用、不隐藏。Sign In 是菜单们的(`BrowserSignIn.swift`,上面的 "Sign In to Radius…"):在人的浏览器里做默认 Pi 的登录,不开应用的窗口。Sign Out 确认后运行 `radius-logout`(`SignOutAlert.swift`:它断开 Pi 的 Radius models、machines 和远程访问)。
- **Check for Updates…** 和 **Restart to Update**("更新"),以及 macOS 等人批准登录项时的 **Allow Pi Roam to Open at Login…**(人在 System Settings › Login Items 里把它关了,它打开那里)。
- **Quit Pi Roam** ⌘Q,像应用菜单的 Quit 一样问("在后台",见下)。

为什么用 AppKit:SwiftUI 的菜单画不出开关。在 macOS 27 上量过:menu 样式的 `MenuBarExtra` 和 `NSHostingMenu` 把开关样式的 `Toggle` 变成一个打勾的、没有视图的条目,并把一行的视图拆成各自的条目。所以菜单是 AppKit 的,收在一个不持状态的文件里:它在 Observation 的跟踪下读应用的模型(目录、这台 Mac 的 Pi 的开始、Radius 账号、更新器、后台),把人的挑取传给它们。行是作为条目的视图托管的 SwiftUI 视图(`NSMenuItem.view`),按 Pi 保留,菜单在打开时重建(`menuNeedsUpdate`)、开着时它读的东西一变再重建。其他条目是普通的 `NSMenuItem`:`NSHostingMenu` 在它显示的东西任何变化时重建它全部条目、丢掉不是它做的(量过),所以它的条目和行不能共用一个菜单。AppKit 不为视图条目画高亮,但经指针或方向键告诉菜单的 delegate 它高亮哪个(`menu(_:willHighlight:)`):行自己画高亮(`MenuRowHighlight`),像 Wi-Fi:浅的圆角填充、文字用它 label 的颜色(`secondarySystemFill`,最接近 Wi-Fi 的系统填充,在亮色和暗色模式里屏幕上比过:Wi-Fi 的亮色模式暗 6 %、暗色模式亮 12 %,这个两者都 8 %),菜单自己的条目保留 AppKit 的强调色高亮。AppKit 不说它菜单的尺寸,所以行的尺寸在屏幕上量(macOS 27):标准条目的标题从菜单的边缘起 16 pt,高亮 5 pt;Wi-Fi 的行高 32 pt,高亮的角约 10 pt 圆。AppKit 不为视图条目上的 Return 发 action(量过:菜单开着),但在它接受键时把高亮条目的视图变成 first responder 并把键传给它(量过),所以行的视图在 Return 时打开它的 Pi;条目的 action 在那里给 VoiceOver 的按压(`performActionForItem`)。⌥ 从挑取的事件读,否则从它来时按住的键读:行的一次点击是视图的,应用看到的事件可能是另一个(量过:只凭事件 ⌥-click 没开新窗口)。菜单的打开刷新目录并读 Radius 账号,像任何菜单一样:量过,status item 的菜单在打开时 post `NSMenu.didBeginTrackingNotification`。

人决定这项在不在:⌘ 拖出菜单栏把它移除(`behavior = .removalAllowed`,AppKit 随后把 `isVisible` 设为 false),应用菜单里的 **Show in Menu Bar** 把它带回来。两者都走 user default `showsMenuBarItem`(默认开),这项跟随它;`autosaveName` 保住它的位置。每个项也都在别处(HIG:系统可能藏起它,人可能移除它):Pi 在切换器和 Dock 的菜单里(在那里挑一个把一个 Pi 打开;关是 Terminal 里的 `pi-roam [--pi <name>] stop`,或应用退出时的 Stop),登录在默认 Pi 的 Settings → Radius,其余在应用菜单(`AppCommands.swift`、`UpdateCommands.swift`),它的 Quit Pi Roam 是应用自己的(SwiftUI 的没有可留的 Quit and Keep Windows:量过)。

## 在后台

人留着开的 Pi 一直运行(菜单栏项各行的开关,`LocalPis.swift`),应用的窗口关闭和它的退出不让它们停。每个选择按 Pi 的名字记住(`pisSwitchedOn`):默认 Pi 开着直到人关掉它,任何其他 Pi 关着直到人打开它(开始它的挑取把它打开)。一张显式的状态表(`BackgroundState.swift`,由 `Background.swift` 运行)说最后一个窗口关闭时和人退出时应用做什么,取决于 This Mac 是否有 Pi 开着(运行、开始或不应答,以目录上次看到的为准):

- **都没开:**关掉最后的窗口就退出应用,quit 就只是 quit。
- **有开着的:**最后的窗口关闭时、以及人退出时(Quit Pi Roam、⌘Q,在应用菜单或菜单栏项里),应用问 "Keep Pi servers running?"("Your agents keep working, and you can reach your Pis from your other devices.",Keep Running 或 Stop,加上 AppKit 的 "Don't ask again" 复选框);人没在那里选的退出从不问(logout 时系统的、更新的 restart、移进 Applications),它们让 Pi 留着运行。**Keep Running** 让它们留着:关掉的最后窗口让应用没有 Dock 图标地跑着(accessory 应用,菜单栏项是它的脸),quit 就 quit。**Stop** 停掉 This Mac 每个在运行的 Pi(`pi-roam [--pi <name>] stop`,一起),然后应用退出;它不改任何开关,所以下次启动又开默认 Pi。复选框停掉询问(`askToKeepPiRunning`)并记住答案(`keepPiServersRunning`),之后就照它执行、不再问;提问停了又没留答案时,Pi 留着运行。
- **从后台回来:**从菜单栏项开窗口、或应用再被打开(Dock、Finder、Spotlight:`applicationShouldHandleReopen`),先把 Dock 图标带回来;没有窗口的 reopen 是 SwiftUI 自己的,打开默认窗口(量过:回到 Dock,0.3 秒内一个默认 Pi 的窗口)。量过:它的菜单们随窗口回到菜单栏。
- **启动**开默认 Pi,除非人留着它关(那时它的窗口说它没在运行,带 Start Pi);登录时的启动打开每个留着开的 Pi,不开窗口、留在后台,没有 Pi 留着开时就退出。Debug 构建不开始也不停任何 Pi。
- **登录项**(`SMAppService.mainApp`):人答 Keep Running 时注册,答 Stop 时取消注册(owner, 2026-12-17):那个提问就是同意,应用从不没问就注册它。登录时应用没有窗口、没有 Dock 图标地启动;启动由它的 Apple event 告知(`keyAELaunchedAsLogInItem`)。项注册期间,macOS 不再把它当作 logout 时运行过的应用 reopen(`disableRelaunchOnLogin`),那种启动会打开默认窗口。
- **提问**是窗口关闭后它自己的 alert,不是关闭中窗口上带 Cancel 的 sheet:SwiftUI 不给窗口对它的关闭发言权(它的 `NSWindow` delegate 是 SwiftUI 自己的)。它没有模态会话(`AlertWindow.swift`),所以它开着时应用的工作继续。
- **启动窗口**是 SwiftUI 自己的(默认窗口,或它恢复的窗口);登录项启动时应用在启动结束、离开 Dock 时关掉它(`closeWindows`,`.accessory`)。在 macOS 27 上量过,从一次带登录项 Apple event(`NSWorkspace.OpenConfiguration.appleEvent`)的启动起每 2 ms 采样应用的屏幕窗口和激活策略:窗口从不在屏上,应用 regular(它的 Dock 图标)约 0.2 秒;没有该事件的同样启动约 0.6 秒起显示它的窗口。应用自己打开启动窗口(`.defaultLaunchBehavior(.suppressed)` 加启动结束的 `openWindow`)代价是它的页面有焦点时窗口丢了菜单键:⌘Q 和 ⌘N 没反应(量过)。菜单栏项经 scenes 做好时交给 delegate 的 `openWindow` 开窗口(`WindowOpener`,scene 的 `onChange(of:initial:)`,在启动结束前运行:量过):AppKit 的条目没有 SwiftUI environment。

测试从不注册登录项:PiKit 的运行在替身动作上跑表和模型(`StandInBackground.swift`),UI 测试和 `LaunchTests` 用停掉提问的方式启动应用(`-askToKeepPiRunning NO`,arguments 域),回答它的那一个 UI 测试答 Stop(Debug 构建不停 Pi)并把它写掉的 user defaults 放回去。

## 历史记录:Back、Forward 和 Home

bar 的第一项,在窗口按钮之后、Home 和切换器之前,是 Back 和 Forward,像 Finder 的和 Safari 的:一组两个按钮(`PageHistory.swift`,带 History 菜单;鼠标的侧键:`SideButtons.swift`),总是显示,没处可去的地方禁用。它们让窗口的页面在它 Pi 里面沿历史移动,就是浏览器按钮给人的那个 Back,Pi Roam 的页面已经跟着它(开着的 sheet 先关):WebKit 的 back-forward list,一次一项、像 WebKit 自己的 Back,但只到 Pi 现在在其 origin 上的一个页面(`PageRoute.isPage`、`PiWindowModel.step`、`go`)。每次登录在 list 里留下 `/_pi-roam/signed-in`,它从不说 `ready`:Back 停在那里,因为后面躺着的是更早一次的登录(在另一个端口重开的 Pi,或 WebKit 的 back-forward cache 会原样带回登出状态的文档)。只在页面显示时:被遮住时(登录中、登出、后备界面、跨文档 Back 后加载的新文档)两个都禁用。切到另一个 Pi 的窗口重新开始它的页面和它的历史:Back 从不切 Pi。

它们何时变:WebKit 的 list 照它读,但 `WebPage.backForwardList` 不告诉变化、每次读取重做它的条目(量过)。所以窗口在它状态的每次变化(新文档)、页面地址的每次变化(页面在文档内部的移动,包括它桥接不说的)、和页面告知的每个 `route` 时重新找它们:应用把宿主桥接的 capability 命名为 `route`,WebKit 的 list 有了它之后在页面历史条目每次变化时发送,所以也包括一次 traversal(它的地址可能在 list 之前变)和一次到同地址条目的移动(sheet 上的 Back),后者没有地址变化告知。窗口弱持有它页面的模型(`WindowPage`,`PiWindow.swift`):视图图在切换和关闭之后强留着一个,前一个页面会留着。

- **bar 里的 Home**,就在切换器前面(`HomeControl`,`PageHistory.swift`):History 菜单的 Home 做成一个按钮,总是显示、像那一项一样禁用。它的图是 Pi logo,Elanor 的单色标记(它的 logos package,`sources/pi/mark-monochrome.svg`)作为自定义 symbol,PiKit asset catalog 里的 `pi.logo`(`PiKit/Sources/Resources/Assets.xcassets`),所以 bar 像系统的 chevron 一样给它着色:label 的颜色,禁用时变暗,随窗口亮或暗。它的几何是标记的,不变;它的大小让它在 bar 里 16 点高,每格 4 点,像素标记保持清晰(symbol 的文件说明怎么量的)。macOS 把它和切换器画在一个玻璃胶囊里,像它分组相邻的 toolbar 条目,就这样(owner, 2026-12-16;navigation 区域里固定的 `ToolbarSpacer` 反正也分不开它们:量过)。
- **History 菜单**,像 Safari 的:给最前窗口的 Home ⇧⌘H、Back ⌘[ 和 Forward ⌘]。Home 显示 Pi 的家(`/`),像切到该 Pi 的窗口显示它一样,经桥接的 `navigate`:不重载,一个新的历史条目。它的键是菜单的(SwiftUI 的 `keyboardShortcut`),页面留不住:WebKit 把主菜单有的 key equivalent 给菜单、从不给页面(量过:对每个 Command 键调 `preventDefault` 的页面从没见过 ⌘[)。每项把一个最前窗口能去哪读成一个 focused value(`historyMoves(of:)`),不是观察页面:菜单项只在它的菜单打开时观察,它的键会作用在它当时有的状态上(Home 之后的 ⌘[ 在菜单打开前没反应)。
- **鼠标的侧键**在窗口和它的全屏 bar 上,第四个是 Back,第五个是 Forward;页面不再把它们当作自己的鼠标事件收到。SwiftUI 没有它们的 API,也没有菜单项接它们:应用看这些事件(`SideButtons.swift`)。
- **页面让开**这组按钮和 Home,像对切换器一样(`ToolbarControl.swift`):区域 `back-forward` 和 `home`,最后一个控制件之后的 titlebar 区域。
- 长按还没有历史菜单:Pi Roam 的文档全都题为 "Pi Roam",列出来什么也不会说。

## 重新加载

**View › Reload**(⌘R,`ReloadCommands.swift`)按浏览器的规则:重载显示的东西,在错误屏上重试,登录和登出都不做。它做的是什么由窗口的状态的一个事实决定(`WindowState.reload`),不是新事件,所以与 Windows 应用共享的表保持原样:

- **显示的页面**(导航期间也算,反正已显示的也算):WebKit 重载当前地址,在同一个历史条目里。表像跟任何导航一样跟它:新文档的 commit 遮住页面直到它说 `ready`。换成登录会在历史里留下 `/_pi-roam/signed-in`,Back 停在那里。
- **去页面的路上被遮住时**(`measuring`、`loading`、8 秒前后)**和后备界面**:遮罩的 Reload,用保留的登录签入,然后是页面的路由。
- **等 Pi 时**:立刻问 Pi,像遮罩的 Reload;窗口从不开始它。
- **登出、登录中**(`connecting`、`opening`、`checking`、`redeeming`):禁用。登出时遮罩给 Sign in,浏览器对登录页的 Reload 也不登录,表在那里不收 commit(就地 reload 需要一条新的共享行);登录中,窗口已经在问了。

路由和登录留着。⌘R 是菜单的,页面留不住,像 History 菜单的键;⇧⌘R 和 ⌥⌘R 给页面(浏览器在那里有别的命令)。按住的 ⌘R 重载一次(菜单重复按住的 key equivalent,Reload 跳过重复):reload 的 commit 之后的一次重复会发现页面被遮住并登录。Windows 应用不需要新东西:它的 F5 和 Ctrl+R 是 WebView2 的就地 reload。

## 下载

页面像浏览器一样下载(owner, 2026-12-16),进人的 Downloads 文件夹、不问在哪,像 Safari 默认那样:在 Pi 的 origin 上的 frame 里点一个带 `download` 的链接(也包括页面做了、从没放进它文档的、指向 `blob:` 或 `data:` 地址的:Pi Roam 的图片查看器和它的 key 导出),以及一次到 Pi 的某个地址的导航,它应答一个要保存的文件(`Content-Disposition: attachment`)或一个 WebKit 显示不了的(`PageNavigation.swift`)。别的站点 frame 要的下载不算;别的站点应答的文件归 WebKit。

- **怎么**(`Downloads.swift`):SwiftUI 的 `WebPage` 没有下载 API(macOS 27.2 SDK),它自己的 navigation delegate 不接 WebKit 的任何下载,WebKit 随后取消它们。应用在窗口里找到页面的 `WKWebView`,像它为键盘和拖动做的那样,把 `WebPage` 前面的一个自己的 delegate 放上去(`Downloads.Taker`),经 runtime 的转发把每个调用交给它、接住两个下载调用:WebKit 于是像 Safari 一样下载,名字由服务器、链接的 `download` 属性或地址给,`blob:` 或 `data:` 链接由 WebKit 读,文件像下载的那样被隔离。它在 decider 决定一次下载时被放在前面(WebKit 在设置时读一个 delegate 应哪些调用),在 `WebPage` 新设一个 delegate 后再放一次;web view 不在任何窗口里时,下载被取消。只用 public API,但它倚赖 `WebPage` 把它的 delegate 留在 web view 上:一旦 `WebPage` 有了下载 API,它就走。
- **在哪**:每个窗口一个列表,最新的在前。文件进 Downloads 文件夹,用 WebKit 建议的名字,像 Finder 给第二个文件起名一样做到唯一(`report 2.txt`);下载的进度在它运行期间按它的文件发布给 Finder,结束时弹一下 Dock 的 Downloads stack;停下或失败的写出的东西被移除。
- **按钮**(`DownloadsList.swift`):在窗口 bar 的 trailing 端,应用有了下载之后,页面让开它(区域 `downloads`,titlebar 区域在它之前结束)。它在一个 popover 里打开列表,一次一个窗口:每个下载一行,带它的图标、名字和进度,大小或结束,运行中 Stop,结束后 Show in Finder,双击打开它;Clear 把结束的下载从列表里拿走,从不动它们的文件。
- **View › Show Downloads**(⌥⌘L,Safari 的)在最前的窗口里打开列表,开着时在那里读到 Hide Downloads。应用没有下载时禁用。按住的 ⌥⌘L 开或关它一次。

## 已知限制

- 切走的页面随它的请求一起结束到它的 Pi,每个都有界限:5 秒内。一个安静的 Pi 在这段时间留着一个模型和一个空页面;应答它 socket 而不答 HTTP 的 Pi 留着它小登录页的进程(约 30 MB)这段时间。等另一个窗口登录的一个立刻走:一个 Pi 的窗口共享一个进行中的登录(`SignInGroup.swift`);post 它的页面留到它的 post 结束。
- 菜单里挑的一个 Pi 在目录上次看到它停着、不应答或 unknown 时开始:自上次刷新以来在 Terminal 里停掉的一个打开时带着 Start Pi 的遮罩。关掉的开关和 Stop 的回答,不管谁开始的都停掉 Pi(Terminal 里的 `pi-roam start` 也算);Stop 的回答按目录上次看到的停着开着的 Pi,所以自上次刷新以来在 Terminal 里开始的一个留着跑。
- 菜单栏项的行是量过的,匹配 macOS 27 上 AppKit 的条目和 Wi-Fi 的行(标题内缩、高度、高亮);AppKit 不给尺寸可跟,所以后来挪动它条目标题的 macOS 把行留在原处。
- 登录启动由它的 Apple event 告知(`keyAELaunchedAsLogInItem`),Electron 和 Wails 也为 `SMAppService.mainApp` 这样读;这里没量过(它需要一次登录)。登录时的启动关掉 SwiftUI 开的每个窗口,包括它从一次留它们的退出恢复的。Dock 图标在应用登录启动时短暂显示(约 0.2 秒,量过),直到启动的结束拿走它。
- Radius Pi 的遮罩只说目录在它上次刷新时知道的:一个上线的要等窗口的下一次询问(一分钟内,人转向窗口时立刻)打开它。
- 目录只在它的刷新时知道一个 Pi 变了(应用变活跃、菜单打开、它自己的开始、Pi 停止应答的窗口):应用在前面时而在 Terminal 里开始或停掉的 Pi,在它们其中的下一次时显示出来。

- 应用够得着 socket 路径(`<data directory>/server.sock`)至多 252 字节的 Pi,macOS 上 socket 地址能放的最长(`LocalSocket.swift`);Pi Roam 经短链接绑一个更长的,应用不用它(`packages/env/docs/paths.md`, "Short links for long socket paths"),并像等谁一样等那个 Pi。在 `/Users/<user>/Library/Application Support/Pi/pis/<name>` 的 Pi 在 `<user>` 和 `<name>` 加起来至多 197 字节时留在它之内。
- 遮罩留到页面对应用发给它的最新 `hello` 说 `ready`(ERNDL-1474,宿主桥接的规格),把窗口的状态显示为一行调试信息(`WindowState.swift`;去页面的路上带一个加载指示器),所以那始终不来时窗口从不自己显示页面:没有 host bridge 插件或带着另一个版本的 Pi、服务器错误页、桥接插件被移除的页面。8 秒后遮罩给出 Reload 和 Show anyway(ERNDL-1185, "Recovery")。崩溃的页面重载一次,丢掉的 Pi 等一次;页面显示前的第二次失败把后备界面留在遮罩上,说明发生了什么,带 Reload(Pi 的文档在时还有 Show anyway)。它的样子和它的词在 ERNDL-1213 之前是提议。
- 窗口只从页面标记为可拖动的顶栏部分拖动(`--app-region: drag`,像 Chromium 里的 CSS `app-region`;Pi Roam 的顶栏标记它自己的),且只在页面答复那里没有控制件之后(指针移动时问它,它在一帧内答):指针刚到就落下的一次按压给页面,窗口不动。答复是一帧旧、到应用的路也旧:那段时间里页面在静止指针下画的一个控制件可能把一次按压丢给拖动。页面被遮住时,整个 bar 拖窗口。
- toolbar 的弹性空间,把 bar 弄成 52 点高,在 bar 中部接收右键点击:页面在那里拿不到 context menu。
- 页面在下载点击后立刻开始的导航(其中第二个下载)在 WebKit 还没决定它时替换掉那个下载,像它替换任何导航一样:一个页面每次点击存一个文件。
- 全屏时,bar 的窗口躺在页面顶栏上面:应用把它的按压和滚动传给页面,但指针的移动不传(WebKit 丢掉为它的窗口做的、另一个窗口在指针下时的移动),所以页面的顶栏在那里不显示它自己的 hover、tooltip 或光标,也没有手势(捏合、旋转、滑动),AppKit 不为应用的任何选定窗口做它们。
- 应用把自己移进 Applications 时收到的链接随 relaunch 丢掉。

## 它是如何构成的

- `PiKit/`:一个 Swift package,带着全部代码、它的字符串和它的单元测试,一个 target(`PiKit`,它的文件在 `Sources/`)和它的测试(`PiKitTests`,在 `Tests/`)。它的文件按区域在一层文件夹里:`Window/`(窗口、它的 chrome 和全屏)、`Page/`(网页:桥接、导航、登录)、`Pi/`(哪个 Pi、它的运行时副本、开始它、跟它说话)和 `Installation/`(应用自己的副本:移进 Applications、更新),根上是 `PiAppDelegate.swift`、logger(`Logger+Pi.swift`)和应用各部分观察的东西(`Observers.swift`)。测试镜像这些区域,加上 `Support/`(几个测试文件共享的 helper)和 `Scripts/`(`scripts/` 的测试)。不需要 UI 的文件(`SafeAreas.swift`、`WindowState.swift`、`HostBridgeWire.swift`、`BridgeOutbox.swift`、`PagePointer.swift`、`PageRoute.swift`、`PageSignIn.swift`、`ChildProcess.swift`、`CommandChannel.swift`、`LocalSocket.swift`、`LocalPiState.swift`、`RadiusAccountSignInState.swift`、`BackgroundState.swift`、`LoginEnvironment.swift`、`Pi.swift`、`PiConnection.swift`、`PiDataStore.swift`、`PiDirectoryState.swift`、`Quarantine.swift`、`AppName.swift`、`RadiusCommands.swift`、`RadiusConnection.swift`、`DeepLink.swift`、`LinkFailure.swift`、`PiLookUp.swift`、`Runtime.swift`、`AppLocation.swift`、`Relaunch.swift`、`UpdateMachine.swift`、`Logger+Pi.swift`)不 import AppKit、WebKit、SwiftUI 或 Sparkle,保持 nonisolated,评审守着的一条规则。两个也不 import UI 但是 `@MainActor`、窗口的 actor:`PageModel.swift`(窗口的表跑在一个 `PageView` 上:窗口做什么,没有 WebKit 也能测)和 `SignInGroup.swift`(一个 Pi 的窗口登录);它们跑的任务回调进它们,nonisolated 的类做不到。`PageHost.swift` 是页面的 WebKit 一侧(`WebPage`、它的导航映射到 `PageModel` 的事件),`PiWindowModel.swift` 把两者合起来并跟着窗口。窗口的状态(`WindowState.swift`)是 ERNDL-1474 的 "The window's states" 加上 ERNDL-1185 的恢复,与 Windows 应用共享,对着 `apps/roam/plugins/host-bridge/spec/reference-window.ts` 的轨迹检查过;桥接的 wire format 是 `apps/roam/plugins/host-bridge/spec/schemas.ts`,单元测试从 `apps/roam/plugins/host-bridge/spec/fixture/` 加载它的一致性用例,经 `PageModel` 跑。每个文件的第一条注释说它是干什么的。
- `Pi.xcodeproj`:一个薄项目,带着应用 target(`App/`:入口点、图标和 asset catalog)、UI 测试(`UITests/`)和打包应用的测试(`AppTests/`)。单靠 Swift Package Manager 构建不出 app bundle、也跑不了 UI 测试。它的 build settings 全在 `Config/*.xcconfig`,它的文件夹与磁盘同步,所以加一个文件从不改项目文件。
- bundle identifier 是变体的("变体"):每个本地构建都是 `com.earendil.pi-roam.dev`,所以它从不与已安装的公开应用(`com.earendil.pi-roam`)或 p2 的(`com.earendil.pi`)冲突。
- 全屏窗口上,带窗口按钮的 bar 保持透明:页面把它的顶栏留在 bar 的那一行,应用把那里的点击和滚动传给页面(`FullScreenClickForwarder.swift`);藏起 bar 的背景是一个 macOS internal 的唯一用法,一个视图的类名(`FullScreenBackground.swift`)。
