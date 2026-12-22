<p align="center">
  <a href="https://pi.dev">
    <img alt="pi logo" src="https://pi.dev/logo-auto.svg" width="128">
  </a>
</p>
<p align="center">
  <a href="https://discord.com/invite/3cU7Bz4UPx"><img alt="Discord" src="https://img.shields.io/badge/discord-community-5865F2?style=flat-square&logo=discord&logoColor=white" /></a>
  <a href="https://www.npmjs.com/package/@earendil-works/pi-coding-agent"><img alt="npm" src="https://img.shields.io/npm/v/@earendil-works/pi-coding-agent?style=flat-square" /></a>
</p>

[English](README.en.md) | [简体中文](README.md)

> 本仓库是 [Pi](https://github.com/earendil-works/pi)(Earendil 出品的极简可扩展 agent harness)的**简体中文汉化版本**:代码与上游一致,交互界面、CLI 输出和文档提供中文。英文版见 [README.en.md](README.en.md)。
>
> 界面语言在 `/settings` 里选择(自动 / English / 中文),也可以用环境变量 `PI_LANG=zh` 或系统区域设置(`LC_ALL`、`LC_MESSAGES`、`LANG`)决定。文档的中文版在 [docs/zh](packages/coding-agent/docs/zh/index.md)。

# Pi

Pi 是一个极简、可扩展、可以按自己方式定制的 agent harness。

让 Pi 适应你的工作流程,而不是反过来。用[扩展](packages/coding-agent/docs/zh/extensions.md)、[技能](packages/coding-agent/docs/zh/skills.md)、[提示模板](packages/coding-agent/docs/zh/prompt-templates.md)和[主题](packages/coding-agent/docs/zh/themes.md)定制 Pi,把它们打包成 [Pi 包](packages/coding-agent/docs/zh/packages.md),通过 npm 或 git 分享。

Pi 自带强大的默认能力,但不做子代理、计划模式这类功能。想要什么就直接让 Pi 写,或者装一个符合你习惯的包。

可以[交互式使用](packages/coding-agent/docs/zh/usage.md),用[打印或 JSON 模式](packages/coding-agent/docs/zh/cli.md)自动化,通过 [RPC](packages/coding-agent/docs/zh/rpc.md)控制它,或用 [Pi TypeScript SDK](packages/coding-agent/docs/zh/sdk.md)构建应用。真实集成案例见 [OpenClaw](https://github.com/OpenClaw/OpenClaw)。

## 快速开始

安装命令行工具:

```bash
curl -fsSL https://pi.dev/install.sh | sh
```

Windows:

```shell
powershell -c "irm https://pi.dev/install.ps1 | iex"
```

安装脚本会锁定全部依赖,Pi 自身用 `pi update` 更新。也可以直接用 npm 安装,它不锁定间接依赖:

```bash
npm install -g --ignore-scripts @earendil-works/pi-coding-agent
```

Pi 需要 Node.js 22.19 或更高版本。macOS、Linux 和 Windows 的安装脚本可以在需要时一并装好 Node.js。普通 npm 安装不需要依赖的生命周期脚本(lifecycle script)。

在你希望它工作的目录里启动 Pi:

```bash
cd /path/to/project
pi
```

使用内置 AI 提供商时,在 Pi 里运行 `/login` 接入订阅或 API key,然后交给 Pi 一个任务。

完整设置和用法见[文档](packages/coding-agent/docs/zh/index.md),演示见 [pi.dev](https://pi.dev)。

## 用 Nix 运行

```bash
nix run github:earendil-works/pi/stable
```

`stable` 指向最新 release。安装用 `nix profile add github:earendil-works/pi/stable`,更新用 `nix profile upgrade pi`。想锁定版本就用 `github:earendil-works/pi/v1.0.0` 这类 tag,想用 `main` 上未发布的改动就用 `github:earendil-works/pi`。Nix 从源码构建 Pi。

支持 Linux 和 macOS 的 ARM64 与 x86-64。在自己的检出目录里用 `nix build .` 或 `nix run .` 构建、运行。

Nix 构建是离线的,所以随包附带的模型数据来自 `nix/model-catalog.json` 里锁定的 pi.dev 模型目录版本;运行时 Pi 照常叠加 pi.dev 更新的目录数据。当这个 pin 与检出不一致时(例如新增了提供商或新的模型类型),`main` 上的 Nix 流程会替换它。手动刷新:

```bash
npm run update:model-catalog-pin
```

## 包

这个 monorepo 包含 Pi CLI 和它依赖的各种库。

| 包 | 说明 |
|---------|-------------|
| **[@earendil-works/chord](packages/chord)** | 跨进程应用的运行时:契约、文档、存储、链接、支持热重载的插件、HTTP、worker,以及 web 与终端客户端 |
| **[@earendil-works/pi-telemetry](packages/telemetry)** | 与厂商无关的遥测契约、参考适配器、一致性测试和类型化 schema |
| **[@earendil-works/pi-ai](packages/ai)** | 统一的多提供商 LLM API(OpenAI、Anthropic、Google 等) |
| **[@earendil-works/pi-durable](packages/durable)** | 持久化的会话、任务与文档运行时 |
| **[@earendil-works/pi-agent-core](packages/agent)** | 带工具调用和状态管理的 agent 运行时 |
| **[@earendil-works/pi-coding-agent](packages/coding-agent)** | 交互式编码代理 CLI |
| **[@earendil-works/pi-tui](packages/tui)** | 带差分渲染的终端 UI 库 |

Slack/聊天自动化和工作流见 [earendil-works/pi-chat](https://github.com/earendil-works/pi-chat)。

## 权限与容器化

Pi 没有内置的权限系统来限制文件系统、进程、网络或凭据访问。默认情况下,它以启动它的用户和进程的权限运行。

需要更强的边界时,把 Pi 放进容器或沙箱。[packages/coding-agent/docs/zh/containerization.md](packages/coding-agent/docs/zh/containerization.md) 给了三种做法:

- **Gondolin 扩展**:`pi` 和提供商认证留在宿主机,内置工具和 `!` 命令路由进本地的 Linux 微型虚拟机。
- **朴素 Docker**:把整个 `pi` 进程放进本地容器,做简单隔离。
- **OpenShell**:把整个 `pi` 进程放进有策略控制的沙箱。

## 贡献

贡献指南见 [CONTRIBUTING.md](CONTRIBUTING.md)([English](CONTRIBUTING.en.md)),项目自己的规则(面向人和 agent)见 [AGENTS.md](AGENTS.md)([English](AGENTS.en.md)),安全策略见 [SECURITY.md](SECURITY.md)([English](SECURITY.en.md))。Pi 的长期规划见 [RFCs](https://rfc.earendil.com/keyword/pi),只有英文。

## 开发

```bash
npm install --ignore-scripts  # 安装全部依赖,不运行生命周期脚本
npm run build         # 刷新模型数据,然后构建所有包
npm run build:offline # 用已有模型数据离线重建
npm run check         # lint、格式化和类型检查
./test.sh            # 跑测试(没有 API key 时跳过依赖 LLM 的测试)
./pi-test.sh         # 从源码运行 pi(在任意目录都能执行)
```

### 在 monorepo 之外使用本地包

把所有公开包构建成一套一致的本地产物:

```bash
npm run pack:packages -- --out .artifacts/pi-packages
```

它会在构建 `pi-ai` 之前刷新模型数据。模型数据已经就位、想避免联网时,加上 `--offline-model-data`。

然后配置一个外部项目消费其中一个包,并让它的 Pi 依赖都从同一套产物里解析。默认用 npm:

```bash
node scripts/use-local-packages.mjs \
  --manifest .artifacts/pi-packages/manifest.json \
  --consumer ../my-project \
  --package @earendil-works/pi-durable \
  --package @earendil-works/pi-agent-core
cd ../my-project
npm install --ignore-scripts
```

pnpm 项目把 `--consumer` 指向 workspace 根目录:

```bash
node scripts/use-local-packages.mjs \
  --manifest .artifacts/pi-packages/manifest.json \
  --consumer ../my-project \
  --package @earendil-works/pi-agent-core \
  --package-manager pnpm
cd ../my-project
pnpm install --ignore-scripts
```

每个直接依赖都重复一次 `--package`。这条命令会用带内容哈希的本地 `file:` 引用更新消费方的 `package.json`,间接依赖的覆盖写法对 npm 写进 `package.json`,对 pnpm 写进 `pnpm-workspace.yaml`。安装或更新消费方期间要保留产物目录。改动 Pi 源码后,两条命令都要重跑。

## 从 release 源码构建独立二进制

GitHub release 附带带版本号的源码包,并由该 release 的 `SHA256SUMS` 校验。解压它,然后运行官方独立二进制用的同一个构建脚本:

```bash
VERSION="<release-version>"
tar -xzf "pi-${VERSION}-source.tar.gz"
cd "pi-${VERSION}"
./scripts/build-binaries.sh --offline-model-data --platform linux-x64 --out "$PWD/out"
```

压缩包内含 release 的模型数据和原生预编译产物。`--offline-model-data` 直接用这份模型数据,不刷新提供商目录。脚本会安装依赖并连同运行时资产构建出可执行文件;依赖已经准备好时传 `--skip-install`。

## 供应链加固

我们把 npm 依赖变更当作经过评审的代码变更。

- 直接的外部依赖锁定到精确版本,内部 workspace 包保持版本范围。
- `.npmrc` 设置 `save-exact=true` 和 `min-release-age=2`,避免 npm 解析时拿到当天发布的依赖。
- `package-lock.json` 是依赖的唯一事实来源。pre-commit 会拦住误提交的 lockfile,除非设了 `PI_ALLOW_LOCKFILE_CHANGE=1`。
- `npm run check` 校验锁定的直接依赖、原生 TypeScript import 兼容性,以及生成的 coding-agent install lock。
- pi.dev 的安装脚本从 `packages/coding-agent/install-lock/`(由根 lockfile 生成)安装,以锁定间接依赖。npm 包不锁定间接依赖。
- 本地 release 冒烟测试和 npm 发布用同一个 tarball 打包器;npm 发布的是校验过的 tarball,而不是重新打包的 workspace 目录。
- 本地 release 安装、文档里的 npm 安装和 `pi update --self` 在支持的地方都用 `--ignore-scripts`。
- CI 用 `npm ci --ignore-scripts` 安装,另有一个定时的 GitHub workflow 跑 `npm audit --omit=dev` 和 `npm audit signatures --omit=dev`。
- install lock 的生成脚本对依赖生命周期脚本有显式白名单;新增带生命周期脚本的依赖在评审通过前会让检查失败。

## 分享你的开源编码代理会话

如果你用 Pi 或其他编码代理做开源工作,欢迎分享你的会话记录。

公开的开源会话数据能用真实的任务、工具调用、失败和修复来改进编码代理,而不是只靠玩具基准测试。

完整说明见[这篇 X 帖子](https://x.com/badlogicgames/status/2037811643774652911)。

发布会话用 [`badlogic/pi-share-hf`](https://github.com/badlogic/pi-share-hf),读它的 README.md 就知道怎么配置。你只需要一个 Hugging Face 账号、Hugging Face CLI 和 `pi-share-hf`。

也可以看[这段视频](https://x.com/badlogicgames/status/2041151967695634619),里面演示了我怎么发布自己的 `pi-mono` 会话。

我自己的 `pi-mono` 工作会话会定期发布在这里:

- [badlogicgames/pi-mono on Hugging Face](https://huggingface.co/datasets/badlogicgames/pi-mono)

## 许可

MIT

### Fork 与 Google AI Ultra 套餐登录

pi 的 Google AI Ultra 套餐登录用的是 Google 只为 pi 批准的 OAuth client(`packages/coding-agent/src/core/client-identity.ts` 里的 `PI_GOOGLE_AI_ULTRA_CLIENT`)。Fork 和基于 pi 各包构建的其他应用必须注册自己的 Google OAuth client 来替换 pi 的。`@earendil-works/pi-ai` 不自带 client;见 [`packages/ai/README.md`](packages/ai/README.md#oauth-providers) 的 "OAuth Providers"。

<p align="center">
  <a href="https://pi.dev">pi.dev</a> domain graciously donated by
  <br /><br />
  <a href="https://exe.dev"><img src="packages/coding-agent/docs/images/exy.png" alt="Exy mascot" width="48" /><br />exe.dev</a>
</p>
