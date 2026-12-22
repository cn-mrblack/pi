# 开发规则

[English](AGENTS.en.md) | [简体中文](AGENTS.md)

## 说话方式

- 回答简短、精炼
- commit、issue、PR 评论和代码里不用 emoji
- 不写客套话和无关的填充词(比如写 "Thanks @user",不要写 "Thanks so much @user!")
- 只写技术性的文字,直接说
- 用简洁、清楚、简单的语言。躲不开的术语,在用到它之前先解释。
- 讲不简单的设计和问题时,按这个顺序:问题、具体例子或简短的推演,然后是解法。说明为什么这个解法是必要的,并把它和可选的复杂度区分开。
- 宁可给具体行为和小例子,也不要抽象总结、密集术语或不加解释的改动清单。
- 用户问问题时,先回答问题,再动手改文件或跑实现命令。
- 回应用户反馈或一份分析时,先明确说同意还是不同意,再说自己改了什么。

## 代码质量

- 做大范围改动之前、编辑还没完整看过的文件之前、以及被要求调查或审计时,都要把文件整个读完。大范围改动不要只依赖搜索片段。
- 推荐修法设计之前,先看兄弟实现(其他 adapter、provider、command)怎么处理同一件事,并照着做。要偏离就说为什么。
- 除非绝对必要,不用 `any`。
- 永远不要用 `in` 去区分一个有类型联合的成员(`"report" in entry`):把它做成 tagged union(一个 `kind` 字段),按 tag switch。`in` 只用于信任边界上类型未知的值(wire input、文件、Node 的错误)、特性检测,以及版本升级时必须改掉的已存储或已冻结的 wire 格式(这种情况在注释里说明)。
- 不做 TypeScript 已经保证类型的值的运行时检查(对已有类型的参数、回调结果或声明不加 `typeof`/`instanceof`/`Array.isArray`/形状守卫)。只在定好的信任边界上校验(wire input、经 schema 检查的参数和 arguments)。
- 永远不要靠序列化来比较值(`JSON.stringify`、规范 JSON、拼出来的文本 key):每次比较都会分配内存,哪怕什么都没变。值共享时就按身份比,否则逐字段比(一组名字:数量相同且每个名字都在对方里)。躲不开文本 key 的地方(比如 `Map` 的 key),建一次并留着。
- 只有一个调用点的单行 helper 直接内联。
- 外部 API 的类型去 node_modules 里查,不要猜。
- **不用内联 import**(`await import()`、`import("pkg").Type`、动态类型 import)。只写顶层 import。
- 在 `packages/coding-agent` 里,通过 `src/config.ts` 的 helper 解析包资产。不要直接用 `__dirname`;这些 helper 兼顾源码检出、npm 安装和独立二进制三种情况。
- 不要因为依赖过旧导致的类型错误去删代码或降级实现;应该升级那个依赖。
- 在根配置检查的代码里(`packages/*/src`、`packages/*/test`、`packages/coding-agent/examples`)只用可擦除的 TypeScript 语法(Node strip-only 模式):不用参数属性、`enum`、`namespace`/`module`、`import =`、`export =`,以及其他需要 JS emit 的构造。用显式字段加构造函数赋值。
- 要删除看起来是有意为之的功能或代码时,一律先问。
- 除非用户要求,不保留向后兼容。
- 永远不要写死按键判断(比如 `matchesKey(keyData, "ctrl+x")`)。把默认值加到 `TUI_KEYBINDINGS`(`packages/tui`)或 `APP_KEYBINDINGS`(`packages/coding-agent`)里,让它们保持可配置。
- 永远不要直接改 `packages/ai/src/models.generated.ts`;应该改 `packages/ai/catalog/` 里的 catalog 定义(见它的 README),然后重新生成。由此产生的 `models.generated.ts` diff 随时可以一起提交,即便重新生成带来了无关的上游模型元数据改动。`packages/ai/src/providers/data/` 里生成的模型数据在 gitignore 里:永远不要 stage 它,也不要去 git 历史里找它。

## Chord v2 代码风格

对 Chord v2(`packages/chord/src/`)和它的测试有约束力,写的时候和评审的时候都适用。范本是 pi-durable 的源码。

- 文件:一个文件一个概念,按概念命名;不要只有一个 helper 的文件,也不要大杂烩文件。第一行是说明这个文件干什么的注释。顺序:import、导出的类型,然后公开的入口点放在最前、它的 helper 按使用顺序放在下面;常量紧贴在第一个用它的东西上面。顶层声明之间空一行。按概念分文件,永远不按大小分:一个概念可以占很长的文件(约 1000 行以内没问题);文件里出现第二个概念才是拆分的理由。
- 函数:每个导出都有一行 doc comment,说它做什么或保证什么。行内注释解释不明显的原因(成本、竞态、定下的规则),绝不解释下一行在干什么。函数短、只干一件事(约 40 行需要有理由;对 tagged union 写一个 `switch` 没问题)。不用布尔开关参数切换行为:用两个函数或一个 tagged 值。永远不要把同样的行写两遍。context 放最后:必填参数,然后 `context`/`ctx`(总是必填,和 Durable 一样;只有上报错误的路径可选),然后是可选参数。
- 类型和检查:每种状态和结果都用 tagged union。只有在 TypeScript 表达不出某条已定不变量时才用 cast,每处配一句简短的理由。剩下的每个运行时检查都要说清它服务的是哪个信任边界(wire input、经 schema 检查的 params 和 arguments、类型表达不出的声明策略)。同一主机上的值是普通数据,靠约定不可变:永远不为了强制它而复制、freeze 或遍历;只在某个决定要求时 freeze Chord 自己持有的元数据。不为坏掉的 adapter、调用方或我们自己的模块写防御性代码。
- 成本和内存:热路径上不做某个决定没要求的工作(遍历、复制、编译、每次调用的分配)。做带计数工作的函数通过自己的 context 计数;调用点永远不替别人计数。缓存是以持有者为 key 的 `WeakMap`,每个都配 GC 测试;不要模块级强引用缓存。
- 命名和 API:用设计里的词汇(`params`、`binding`、`principal key`),不自造同义词;用定好的 `ChordError` code 和 reason。只导出后续层或应用需要的东西。不要 dev 或 test 模式,不要没被要求的选项。
- 测试:一个源文件对应一个测试文件,一个机制一个 `describe`,按层规格里的测试清单逐条来(除非某个文件会是它整套里最慢的、拖住整个运行:这时可以按它的 `describe` 块拆,或者把某一个下面慢的用例在同一个 describe 标题下拆到同级的 `<source>-<topic>.test.ts` 文件里,用例和名字不变,共享 helper 放进已有的 support 文件);成本守卫走内存里的 telemetry adapter;每个缓存和 binding 都要有 GC 测试。每个切片还要在 `packages/chord/test/examples/NN-topic.ts` 加一个或多个可运行示例,一个示例一个主题,跨切片连续编号,写成给 Chord 使用者的参考(Durable 的 `test/examples/` 格式:开头说明它展示什么、怎么跑,步骤带注释,打印结果)。
- 切片:Chord v2 按垂直切片构建(`packages/chord/docs/slices.md`)。实现者和评审者要完整读完切片规格、`slices.md` 里的功能地图以及整个 `packages/chord/docs/design.md`,并对着这三样检查工作;切片规格引用设计章节是为了定位,不是限定阅读范围。
- 推迟的工作:留给后面切片的任何东西,在同一次改动里写进 `packages/chord/docs/slices.md` 中该切片下的 "Carry-over" 一节;一个切片的规格和构建包含它那一节的每一条。
- 汇报之前:像陌生人一样把每个改过的文件从头到尾重读一遍;每个文件不用来回跳也要能看懂。然后跑 `npm run check` 和这一层的测试。

## 评审

- 当评审者(子 agent 或其他 session)陆续上报、还有人没审完时,不要零碎地总结或转述他们的发现。等所有报告都到齐,再给一份覆盖全部的报告。

## 命令

- 改了代码之后(不只是文档),以及每次提交之前:在仓库根目录跑 `npm run check`(输出要完整,不要只看尾部)。它覆盖 `packages/*` 和 `apps/roam`(不含 `apps/p2`),把各项检查并排跑:Biome 检查相对 `origin/main` 改过的文件(`npm run check:all` 像 CI 那样检查每个文件)、TypeScript 增量检查(它的 build info 在 `node_modules/.cache/check`)、仓库自己的检查。热起来几秒;新 worktree 里第一次约 6 秒。pre-commit hook 也会跑它。提交前修掉所有 error、warning 和 info。它不跑测试。
- `apps/p2` 在根检查和根测试之外。改了 p2 之后还要跑 `cd apps/p2 && npm run check`;p2 的套件是 `cd apps/p2 && npm test`(TUI 测试需要 Node 26,浏览器测试需要 `CHROMIUM_BIN`)。
- 共享测试 worker(coding-agent、Chord、Durable):它们的测试文件共用 worker 进程(`isolate: false`),所以一个模块在每个 worker 里只加载一次,不是每个文件一次。测试文件不要给后面的文件留下东西:用 `vi.stubEnv`、`vi.stubGlobal` 和 `vi.spyOn`(每个测试后撤销),永远不要直接给 `process.env` 赋值;也不要在别的文件也在用的模块对象上数调用次数(`vi.spyOn(lockfile, "lock")` 然后 `toHaveBeenCalledTimes`):按自己的参数过滤调用。`vitest.shared-setup.ts` 在每个文件之后把环境、工作目录和真实定时器还原。support 模块(测试文件 import 的模块)在每个 worker 里只求值一次,所以它里面的顶层 `afterEach`/`afterAll` 只挂在第一个 import 它的文件上:改用 `vitest.support-hooks.ts` 注册(`afterEachTest`、`afterEachFile`、`beforeEachFile`)。给共享类方法打的补丁必须在自己的测试或套件结束时收尾(Chord:`test/support.ts` 里的 `patchMethod` 和 `instancesOf`)。Chord 会在一个文件结束后关掉它留下的 host(`test/file-hosts-setup.ts`);测试留下未决的调用要给它 handler(`.catch(() => {})`),否则关闭时它的 rejection 会让整次运行失败。
- 隔离的测试文件:文件在两种情况下跑在全新模块图里(该包的 `*-isolated` 项目):它调用了 `vi.mock`/`vi.doMock`(自动识别,见 `vitest.base.ts` 的 `isolatedTestFiles`),或者需要别的文件没碰过的模块状态(首次使用时才填充的模块级缓存、计数器或注册表):在文件头注释后加一行 `// vitest: isolated (<原因>)` 标记。优先让测试不依赖模块状态;实在不行再标记。一个测试单独跑通过、整轮却失败,几乎总是同一个 worker 里前面某个文件的泄漏,或者对全新模块状态的依赖。
- 源码检出目录里没有 pi-env daemon 二进制:在跑 p2 或它的文件补全测试之前用 `npm --prefix packages/env run build:daemon`(Cargo)构建它,改动 `packages/env/daemon` 之后再构建一次。没有它,本地 session 就没有 `@` 文件补全。
- 只要有什么东西需要构建产物(`dist/`)就跑 `npm run build`:import 已构建包的测试或 benchmark、Durable 的 workerd 套件。Chord 和 Durable 的完整套件都需要它:Chord 里启动 Node 进程或用 esbuild 打包的测试从 `dist/` 加载 workspace 包(其余按它的 vitest 配置从源码跑),而 Durable import pi-ai 的 `utils/*`,它们没有源码导出。永远不要拿它做类型检查或 lint:那是 `npm run check`,首选的检查。
- 除非用户要求,永远不要跑 `npm test`。
- 永远不要用 `sleep N`(`Start-Sleep`)干等命令结束:把它放到后台跑,留下 pid 和日志,在超时保护下等那个效果出现,然后读日志。固定时长的 sleep 要么白等要么醒得太早。
  - POSIX shell:`nohup … > log 2>&1 & pid=$!`;结束时 `timeout 900 tail --pid=$pid -f /dev/null`;等日志里的一行 `timeout 900 grep -q -m1 '<pattern>' <(tail -F log)`。
  - PowerShell:`$p = Start-Process <exe> -ArgumentList … -RedirectStandardOutput log.txt -RedirectStandardError err.txt -NoNewWindow -PassThru`;结束时 `Wait-Process -Id $p.Id -Timeout 900`;等日志里的一行 `Start-Job { Get-Content <完整路径>\log.txt -Wait | Select-String '<pattern>' | Select-Object -First 1 } | Wait-Job -Timeout 900`。
- `./test.sh` 需要 `PATH` 上有 `rg`(ripgrep)和 `fd`。它的隔离 home 里没有工具,coding-agent 的测试离线跑。如果 Pi 已经装了这两个,用 `PATH="$PATH:$HOME/.pi/agent/bin" ./test.sh`。
- 永远不要直接跑完整的 vitest 套件:它包含 endpoint/auth 环境变量存在时才会激活的 e2e 测试。要跑所有非 e2e 测试,就从仓库根目录跑 `./test.sh`,它只跑 `packages/*`。否则在包根目录跑指定测试:
  - Vitest:`node "$(git rev-parse --show-toplevel)/node_modules/vitest/dist/cli.js" --run test/specific.test.ts`
  - `packages/tui`(`node:test`):`node --test test/specific.test.ts`
- 新建或修改测试文件时,跑它并迭代测试或实现直到通过。
- Pi Roam 的测试文件(`apps/roam`,含 stand-in)只能通过它的 runner 跑:`cd apps/roam && npm test -- <files>`(用 `--name <pattern>` 挑用例,用 `--node-arg <arg>` 传 Node 参数,比如 loader hook),永远不要 `node --test <file>`,也永远不要自己指定 `TMPDIR`。runner 会给每次运行一个自己的临时文件夹;在条目很多的系统临时文件夹里,测试里每次插件构建都要花几秒而不是几毫秒,因为 esbuild 会完整列出每一级父文件夹(`apps/roam/docs/testing.md`,"Running the suite")。
- `packages/coding-agent/test/suite/` 用 `test/suite/harness.ts` 加 faux provider。不用真实提供商 API、key 或付费 token。
- 为修某个 github issue 写回归测试时,在测试旁边加一行注释写上 issue 编号。
- 临时脚本用 `write` 写到临时文件(比如 `/tmp`),运行,需要就改,用完删掉。不要把多行脚本塞进 `bash` 命令里。
- 除非用户要求,永远不要提交。

## 依赖与安装安全

- 把 npm 依赖和 lockfile 的改动当作评审过的代码。直连的 registry 依赖,包括内部 workspace 依赖,都锁到精确版本。
- 更新 `undici` 时,必须先读目标版本的 changelog/release notes,评估有没有可能影响功能的改动,再决定应用这次更新。
- 本地 hydrate/更新用 `npm install --ignore-scripts`;干净或 CI 风格用 `npm ci --ignore-scripts`。除非用户要求,不跑生命周期脚本。
- 依赖元数据变了,就用 `npm install --package-lock-only --ignore-scripts` 刷新 `package-lock.json`。
- `packages/coding-agent/install-lock/` 需要重新生成时,跑 `node scripts/generate-coding-agent-install-lock.mjs`(用 `--check` 或 `npm run check` 验证)。带生命周期脚本的新依赖要评审,并在那个脚本里显式加白名单条目;永远不要悄悄加。
- Git hook 放在 `.husky/`(纳入版本管理)。在主检出目录里,`npm install`(`prepare`)和 `npm run build` 会在未设置时把 `core.hooksPath` 设成 `.husky`(`scripts/git-hooks.mjs`)。linked worktree 共享这个设置,setup 期间从不改它。想只为某一次提交启用 hook 而不改共享配置,用 `git -c core.hooksPath=.husky commit`。
- pre-commit 会拦住 lockfile 提交,除非设了 `PI_ALLOW_LOCKFILE_CHANGE=1`。除非用户想把 lockfile 改动一起提交,否则不要绕过。

## Git

同一个 cwd 里可能同时跑着多个 pi session,各自改不同的文件。凡是你自己的改动之外、碰得到未 stage、已 stage 或未跟踪文件的 git 操作,都会踩掉别的 session 的工作。遵守这些规则:

提交:

- 只提交你在本次 session 里改的文件。
- 显式 stage 路径(`git add <path1> <path2>`);永远不要 `git add -A` / `git add .`。
- 提交前跑 `git status`,确认自己只 stage 了自己的文件。
- `packages/ai/src/models.generated.ts` 随时可以和你的文件一起带上。
- Message 格式:`{feat,fix,docs}[(ai,tui,agent,coding-agent)]: <commit message>`(可以多行)。message 要有信息量且简洁。

永远不要跑(会毁掉别的 agent 的工作或绕过检查):

- `git reset --hard`、`git checkout .`、`git clean -fd`、`git stash`、`git add -A`、`git add .`、`git commit --no-verify`。

出现 rebase 冲突时:

- 只在你改过的文件里解决冲突。
- 如果冲突在你没改过的文件里,中止并问用户。
- 永远不要 force push。

## Issue 和 PR

贡献者门槛(自动关闭 workflow、`lgtm`/`lgtmi`、质量要求)见 `CONTRIBUTING.md`。

评审 PR 时:

- 除非用户明确要求,不要跑 `gh pr checkout`、`git switch`,也不要用其他方式把工作区移到 PR 分支上。
- 用 `gh pr view`、`gh pr diff`、`gh api`,以及对已 fetch 的 ref 做本地 `git show`/`git diff` 来查看 PR 元数据、commit 和补丁,不切换分支。
- 需要 PR 里的文件内容时,把它们 fetch/read 到临时文件,或者用 `git show <ref>:<path>`,不切分支。

建 issue 时:

- 给受影响的包加 `pkg:*` 标签(`pkg:agent`、`pkg:ai`、`pkg:coding-agent`、`pkg:tui`);适用的都用上。

发 issue/PR 评论时:

- 把评论写到临时文件,用 `gh issue/pr comment --body-file` 发出(永远不要用 `--body` 传多行 markdown)。
- 评论保持简洁、技术化,语气和用户一致。
- 每条 AI 发的评论结尾都加上发起它的那条 prompt 指定的 AI 生成声明行(比如 `This comment is AI-generated by `/wr``)。

用 commit 关 issue 时:

- 在 message 里写 `fixes #<number>` 或 `closes #<number>`,合并时就会自动关掉 issue。多个 issue 要每个都重复关键字(`closes #1, closes #2`);共用一个关键字(`closes #1, #2`)只关掉第一个。

## 写 p2 插件代码

在 `apps/p2` 里写或评审插件代码(server 和 worker 两个 facet、契约、store)之前,完整读 [apps/p2/docs/plugin-practices.md](apps/p2/docs/plugin-practices.md) 并照着做。

## 在 Pi Roam 上工作

在 Pi Roam(`apps/roam`:它的底座、插件、文档)上动手之前,先读 [apps/roam/docs/README.md](apps/roam/docs/README.md),然后按它给你那个角色列出的阅读路径,依次完整读完。照着做。

## 构建 p2 的 web UI

构建或修改 p2 的 web UI(`apps/p2`)时,加载并遵循 [.pi/skills/p2-ui.md](.pi/skills/p2-ui.md)。

## 用 tmux 测试 pi 交互模式

测试 pi 的交互模式时,加载并遵循 [.pi/skills/interactive-testing.md](.pi/skills/interactive-testing.md)。

## Changelog

位置:`packages/*/CHANGELOG.md`(每个包一个)。

`## [Unreleased]` 下的小节:`### Breaking Changes`(需要迁移的 API 改动)、`### Added`、`### Changed`、`### Fixed`、`### Removed`。

规则:

- 所有新条目都放在 `## [Unreleased]` 下。先读完整个小节,追加到已有小节后头;永远不要重复建小节。
- 已发布版本的小节(比如 `## [0.12.2]`)不可变;永远不要改。
- 工作目标是 `main` 以外的分支时,不要写 changelog 条目

署名:

- 内部(来自 issue):`Fixed foo bar ([#123](https://github.com/earendil-works/pi/issues/123))`
- 外部贡献:`Added feature X ([#456](https://github.com/earendil-works/pi/pull/456) by [@username](https://github.com/username))`

## 发布

发布准备、发布、验证或恢复,加载并遵循 [.pi/skills/release.md](.pi/skills/release.md)。

## 用户覆盖

如果用户的指示和这份文档里的某条规则冲突,先要 explicit 确认再覆盖。只有那时才执行他们的指示。
