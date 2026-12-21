# 在隔离环境中运行 Pi

用隔离环境限制生成的命令能访问或影响的文件、凭据、进程和网络服务。

可以隔离完整的 Pi 进程,也可以让 Pi 留在主机上,只把选定的工具路由进隔离环境。

## 选择隔离方式

| 方式 | Pi 运行位置 | 被隔离的内容 | 凭据处理 | 最适合 |
|---|---|---|---|---|
| 普通 Docker | 容器 | Pi、内置工具、`!` 命令和扩展 | 传入容器的凭据 | 直接了当的本地容器边界 |
| Docker Sandboxes | 托管沙箱 | Pi、内置工具、`!` 命令和扩展 | 提供商凭据留在主机上,由代理替换 | 不暴露真实提供商密钥的托管本地隔离 |
| OpenShell | 本地或远程沙箱 | Pi、内置工具、`!` 命令和扩展 | 策略控制的凭据和推理路由 | 文件系统、进程、网络和凭据策略 |
| Gondolin 扩展 | 主机 | 内置工具和 `!` 命令 | 已存的 Pi 凭据留在主机上,但命令继承主机环境变量 | 保留主机接口的本地工具执行微 VM |

方式不同,扩展的运行位置也不同。完整 Pi 进程在隔离环境内运行时,其扩展也在那里运行。主机 Pi 通过 Gondolin 委派内置工具时,其他扩展工具仍在主机上运行,除非它们也委派自己的工作。

## 决定 Pi 能访问什么

隔离的进程仍可能影响你暴露给它的资源:

- 读写的主机挂载让 Pi 修改那些主机文件。
- 挂载 `~/.pi/agent` 会暴露你的 Pi 凭据、设置、扩展和会话。
- 传入容器的环境变量对容器内的进程可用。
- 网络访问可能让代码或工具输出离开环境。
- 仅工具的隔离不约束主机 Pi 进程,也不约束未使用隔离后端的扩展工具。

只暴露任务所需的工作文件夹、凭据和网络目标。不希望写入影响主机时,使用只读挂载,或在环境内外复制文件。

## 在普通 Docker 中运行 Pi

普通 Docker 提供极简的整进程容器边界。

### 构建镜像

创建 `Dockerfile.pi`:

```dockerfile
FROM node:24-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends bash ca-certificates git ripgrep \
  && rm -rf /var/lib/apt/lists/*
RUN npm install -g --ignore-scripts @earendil-works/pi-coding-agent

WORKDIR /workspace
ENTRYPOINT ["pi"]
```

在包含该文件的目录中构建:

```bash
docker build -t pi-sandbox -f Dockerfile.pi .
```

### 启动 Pi

在希望 Pi 访问的工作文件夹中运行:

```bash
docker run --rm -it \
  -e ANTHROPIC_API_KEY \
  -v "$PWD:/workspace" \
  -v pi-agent-home:/root/.pi/agent \
  pi-sandbox
```

把 `ANTHROPIC_API_KEY` 换成你的提供商所需的凭据。名为 `pi-agent-home` 的卷让容器本地的设置、凭据和会话在多次运行之间保留。

除非容器应该访问主机上的 Pi 配置和凭据,否则不要挂载主机的 `~/.pi/agent`。

### 验证工作区

在 Pi 内运行:

```text
!pwd
```

命令应报告 `/workspace`。`/workspace` 下的改动会写入挂载的主机文件夹。不可接受时,移除 bind 挂载或改用只读挂载。

## 用 Docker Sandboxes 运行 Pi

[Docker Sandboxes](https://docs.docker.com/ai/sandboxes/)在托管沙箱内运行完整的 Pi 进程。它的代理可以把真实的提供商凭据留在主机上,并在请求离开沙箱时替换进去。

创建沙箱前先配置凭据。不要在沙箱内运行 `/login`,那会把真实凭据写进去。

### 使用 Claude Pro 或 Max token

在装有 Claude Code 的机器上用 `claude setup-token` 生成 token。已配置 `anthropic` secret 时先移除它,免得代理在 bearer token 之外再加一个 API key 头:

```bash
sbx secret rm anthropic

sbx secret set-custom \
  --host api.anthropic.com \
  --env ANTHROPIC_OAUTH_TOKEN \
  --placeholder 'sk-ant-oat01-{rand}'
```

`sbx secret set-custom` 从标准输入读取真实 token。沙箱收到一个 OAuth 形状的占位符,代理只对发往所配置主机的请求替换它。

Anthropic API key 改用 `sbx secret set anthropic`。

### 启动 Pi

在希望挂载的工作文件夹中运行:

```bash
sbx run --kit "docker.io/sbx/pi-kit:latest" pi
```

对已有沙箱,用以下命令非交互地运行 Pi:

```bash
sbx exec <sandbox-name> -- pi -p "列出失败的测试"
```

其他提供商、排查问题和镜像固定见 [Pi kit 文档](https://github.com/docker/sbx-kits-contrib/tree/main/pi)。

## 用 OpenShell 运行 Pi

[NVIDIA OpenShell](https://docs.nvidia.com/openshell/about/overview)提供带文件系统、进程、网络、凭据和推理策略的本地或远程沙箱。

### 选择网关

每个沙箱都需要一个活动网关:

```bash
openshell gateway add <gateway-url> --name <name>
openshell gateway select <name>
```

### 创建沙箱

```bash
openshell sandbox create --name pi-sandbox --from pi -- pi
```

Pi、其内置工具、`!` 命令和扩展工具都在 OpenShell 边界内运行。

### 向远程沙箱传输文件

远程网关不会 bind 挂载你的主机工作文件夹。在沙箱内克隆仓库,或显式传输文件:

```bash
openshell sandbox upload pi-sandbox ./working-folder /workspace
openshell sandbox download pi-sandbox /workspace/working-folder ./working-folder-out
```

OpenShell 的推理路由可以把原始模型凭据留在沙箱之外。配置好后,把 Pi 指向网关暴露的相应 OpenAI 兼容或 Anthropic 兼容端点。

## 通过 Gondolin 路由工具

[Gondolin](https://github.com/earendil-works/gondolin)是一个本地 Linux 微 VM。它的示例扩展让 Pi 进程和基于文件的提供商凭据留在主机上,同时把内置工具和用户 `!` 命令路由进 VM。

VM 内的命令继承主机进程环境。因此通过环境变量提供的提供商密钥在 VM 内可能可见。除非移除敏感变量或改变扩展的环境处理,否则不要把这种方式当作凭据边界。

Gondolin 需要 Node.js 23.6 及更新版本,以及通过操作系统包管理器安装的 QEMU。

### 安装扩展

从 Pi 源码检出:

```bash
mkdir -p ~/.pi/agent/extensions
cp -R packages/coding-agent/examples/extensions/gondolin ~/.pi/agent/extensions/gondolin
cd ~/.pi/agent/extensions/gondolin
npm install --ignore-scripts
```

### 启动 Pi

在希望挂载的工作文件夹中运行 Pi:

```bash
cd /path/to/working-folder
pi -e ~/.pi/agent/extensions/gondolin
```

扩展把主机工作文件夹挂载到 VM 的 `/workspace`,并覆盖 `read`、`write`、`edit`、`bash`、`grep`、`find` 和 `ls`。`/workspace` 下的文件改动会写入主机。

其他扩展工具仍在主机上运行,除非它们显式委派自己的操作。添加可能绕过 VM 边界的工具之前,先审查 [Gondolin 示例](../../examples/extensions/gondolin/)。