<p align="center">
  <a href="https://pi.dev">
    <img alt="Pi logo" src="https://pi.dev/logo-auto.svg" width="128">
  </a>
</p>
<p align="center">
  <a href="https://discord.com/invite/3cU7Bz4UPx"><img alt="Discord" src="https://img.shields.io/badge/discord-community-5865F2?style=flat-square&logo=discord&logoColor=white" /></a>
  <a href="https://www.npmjs.com/package/@earendil-works/pi-coding-agent"><img alt="npm" src="https://img.shields.io/npm/v/@earendil-works/pi-coding-agent?style=flat-square&logo=npm&logoColor=white" /></a>
</p>

[English](README.en.md) | [简体中文](README.md)

> 这是 [Pi](https://github.com/earendil-works/pi) 的**简体中文汉化版本**:`@earendil-works/pi-coding-agent` 这个交互式编码代理 CLI 的界面、CLI 输出和文档都有中文。英文版见 [README.en.md](README.en.md),中文文档在 [docs/zh](docs/zh/index.md)。
>
> 界面语言在 `/settings` 里选择(自动 / English / 中文),也可以用 `PI_LANG=zh` 或系统区域设置(`LC_ALL`、`LC_MESSAGES`、`LANG`)决定。发给模型的提示词、工具描述和工具结果仍是英文,配置里你自己写的标识符也保持原样。

# Pi

Pi 是一个极简、可扩展、可以按自己方式定制的 agent harness。

让 Pi 适应你的工作流程,而不是反过来。用[扩展](docs/zh/extensions.md)、[技能](docs/zh/skills.md)、[提示模板](docs/zh/prompt-templates.md)和[主题](docs/zh/themes.md)定制 Pi,把它们打包成 [Pi 包](docs/zh/packages.md),通过 npm 或 git 分享。

Pi 自带强大的默认能力,但不做子代理、计划模式这类功能。想要什么就直接让 Pi 写,或者装一个符合你习惯的包。

可以[交互式使用](docs/zh/usage.md),用[打印或 JSON 模式](docs/zh/cli.md)自动化,通过 [RPC](docs/zh/rpc.md)控制它,或用 [Pi TypeScript SDK](docs/zh/sdk.md)构建应用。真实集成案例见 [OpenClaw](https://github.com/OpenClaw/OpenClaw)。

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

在 macOS 和 Linux 上,Nix 用户可以用 `nix profile add github:earendil-works/pi/stable` 安装最新版本。更新和锁定 release 见[快速上手](docs/zh/quickstart.md#1-install-pi)。

在你希望它工作的目录里启动 Pi:

```bash
cd /path/to/project
pi
```

使用内置 AI 提供商时,在 Pi 里运行 `/login` 接入订阅或 API key,然后交给 Pi 一个任务。

完整设置和用法见[文档](docs/zh/index.md)。

## 分享你的开源编码代理会话

如果你用 Pi 做开源工作,欢迎分享你的编码代理会话记录。

公开的开源会话数据能用真实的开发流程来改进模型、提示词、工具和评测。

完整说明见[这篇 X 帖子](https://x.com/badlogicgames/status/2037811643774652911)。

发布会话用 [`badlogic/pi-share-hf`](https://github.com/badlogic/pi-share-hf),需要一个 Hugging Face 账号和 Hugging Face CLI。

- [演示视频](https://x.com/badlogicgames/status/2041151967695634619):怎么发布 Pi 的会话
- 已发布的 Pi 开发会话:[`badlogicgames/pi-mono` on Hugging Face](https://huggingface.co/datasets/badlogicgames/pi-mono)

## 开发

克隆仓库、安装依赖,然后从源码运行 Pi:

```bash
git clone https://github.com/earendil-works/pi
cd pi
npm install --ignore-scripts
./pi-test.sh
```

`pi-test.sh` 可以在任意目录调用,并且会保留调用方当时的工作目录。

提交改动前跑:

```bash
npm run check
./test.sh
```

开 issue 或 PR 前先读 [CONTRIBUTING.md](https://github.com/earendil-works/pi/blob/main/CONTRIBUTING.md),它定义了贡献门槛、issue 质量要求和必备检查。仓库自带的实现、测试、依赖和发布规则见 [AGENTS.md](https://github.com/earendil-works/pi/blob/main/AGENTS.md)。

## 许可

MIT

### Fork 与 Google AI Ultra 套餐登录

pi 的 Google AI Ultra 套餐登录用的是 Google 只为 pi 批准的 OAuth client([`packages/coding-agent/src/core/client-identity.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/client-identity.ts) 里的 `PI_GOOGLE_AI_ULTRA_CLIENT`)。Fork 和基于 pi 各包构建的其他应用必须注册自己的 Google OAuth client 来替换 pi 的。`@earendil-works/pi-ai` 不自带 client;见它 README 里的 [OAuth Providers](https://github.com/earendil-works/pi/blob/main/packages/ai/README.md#oauth-providers)。