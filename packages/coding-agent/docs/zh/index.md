# Pi

[简体中文](index.md) | [English](../index.md)

Pi 是一个可扩展的 AI 代理,在你的终端里工作。给它一个目标和一本工作目录,它就能查看文件、运行命令、编辑内容,并完成多步骤任务。

可以把 Pi 用于软件开发、研究笔记、写作项目、数据文件或业余创作。你可以直接使用 Pi,用提示词让它适应你的工作流程,也可以用 SDK 构建由 Pi 驱动的其他应用。

## 开始使用 Pi

第一次接触 Pi?跟着[快速上手](quickstart.md)安装 Pi、连接模型并完成第一个任务。

如果已经安装了 Pi,选择你想做的事:

- [交互式使用 Pi](usage.md):添加文件、运行命令、指导正在进行的工作、导出结果。
- [选择模型](models.md),或连接订阅、API key、本地模型、兼容端点。
- [继续或分叉会话](sessions.md):恢复工作,或在不丢失历史的情况下尝试另一种做法。
- [配置 Pi](configuration.md):偏好、工作目录、指令和可复用资源。
- [了解 Pi 的工作方式](how-pi-works.md),包括工具、上下文、会话和代理循环。

## 定制 Pi

Pi 可以复用提示词、加载专门指令、添加可执行集成、更改终端界面、连接模型服务,并以包的形式分发这些资源。
用[快速上手的定制选择器](quickstart.md)选出满足需要的最小机制。

## 自动化或嵌入 Pi

- 用 [print 模式](cli.md)处理一次性任务和脚本任务。
- 用 [JSON 事件流模式](json.md)消费单次运行的结构化事件。
- 用 [RPC 模式](rpc.md)控制一个独立的 Pi 进程。
- 用 [TypeScript SDK](sdk.md)在应用内运行 Pi。

## 查找参考与配置信息

用参考页查找 [CLI 选项](cli.md)、[设置](settings.md)、[提供商](providers.md)、[键绑定](keybindings.md)和[环境变量](environment-variables.md)。

平台相关问题见[终端配置](terminal-setup.md)、[Windows](windows.md)、[tmux](tmux.md)、[Android 上的 Termux](termux.md)或[容器化](containerization.md)。

## 安全工作

Pi 的工具和扩展以 Pi 进程的权限运行。项目信任控制 Pi 加载哪些项目资源,但不会沙箱化工具调用。使用不受信任的文件、仓库、扩展或无人值守自动化之前,先阅读[安全](security.md)。