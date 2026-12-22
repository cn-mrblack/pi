# @earendil-works/pi-env

[English](README.en.md) | [简体中文](README.md)

[Pi Durable](../durable) 的远程执行环境:agent 的工具在另一台机器上运行(通常经 SSH),而 Durable worker、它的存储和凭据留在本地。

- `pi-env`(`daemon/`):在远程机器上运行的小 Rust 程序。它在 stdin 和 stdout 上说一种带帧的协议([docs/protocol.md](docs/protocol.md)),并在那里执行文件操作和命令。
- `RemoteExecutionEnv`:一个 Durable `ExecutionEnv`,通过 `Connection` 和 daemon 通话。它的结果与在远程机器上运行的 `NodeExecutionEnv` 一致;只有错误信息可能不同([docs/semantics.md](docs/semantics.md))。

```ts
import { acceptHostKey, connectSsh, RemoteExecutionEnv, scanHostKey, sshConnection } from "@earendil-works/pi-env";

const target = { host: "gpu-box", knownHostsFile: "/data/ssh/known_hosts", hostKeyAlias: "pi-env-gpu" };
// Once: show the host's key fingerprint to the owner, who compares it out of band and accepts it.
const { lines, fingerprints } = await scanHostKey(target);
await acceptHostKey(target, lines);

// Detects the remote system, deploys the daemon if missing (named by its SHA-256 and verified before every start),
// and returns a connection that starts it over ssh.
const { connection } = await connectSsh(target);
const env = new RemoteExecutionEnv({ connection, id: "pi-env:gpu", cwd: "/home/me/project" });

// Or lazily: nothing happens until the first operation, which detects, deploys and connects. A failure (no network,
// untrusted host key) is that operation's error, and the next operation tries again.
const lazy = sshConnection(target);
const lazyEnv = new RemoteExecutionEnv({ connection: lazy.connection, id: "pi-env:gpu", cwd: "/home/me/project" });
```

本包在 `bin/` 里为每个支持的远程系统附带 daemon。`ssh` 运行时带 `BatchMode`,对着应用自己的 known-hosts 文件按固定别名做严格主机密钥检查,任何形式都不转发,不用共享连接(但应用自己的 master(`controlPath`)或配置好的命令可以),也不转发本地 locale。在 Windows 上,检测和部署走 PowerShell,daemon 经服务器的默认 shell(cmd.exe 或 PowerShell)启动。

`env.listFiles(path, options, context)` 列出 daemon 里某目录之下的树,像 `fd --hidden --exclude .git` 那样但不跟随符号链接:文件、目录和链接以相对 `/` 路径给出,跳过 work tree 里 git 忽略的东西,受 `maxEntries`、`maxBytes` 和 `timeoutMs` 限制并带一个 `truncated` 标志,中止 context 即停止。它是 Durable 可选的 `ExecutionEnv.listFiles`。早于它发布的 daemon 报告 `not_supported`(`hello.features` 缺 `listFiles`),调用方退回自己的遍历。对本地会话,`LocalExecutionEnv` 是 `NodeExecutionEnv` 加上经同一台机器上的 daemon 实现的 `listFiles` 和 `openFileSearch`。`DaemonCommandsExecutionEnv` 带同样的选项,它的 `exec` 也在 daemon 里运行;这在超时、中止或 `cleanup()` 时结束命令启动的一切(Windows 上同样如此,每条命令一个 job 对象),而 Node 的 `taskkill /T` 会漏掉父进程已退出的进程;它的文件仍归 Node:

```ts
const local = new Connection({ command: [localDaemon()] }); // owned by the caller; close() it at shutdown
const env = new LocalExecutionEnv({ cwd: "/home/me/project", connection: local });
const listing = await env.listFiles(".", { exclude: ["node_modules"] }, context);
// { ok: true, value: { entries: [{ path: "src", kind: "directory" }, { path: "src/a.ts", kind: "file" }], truncated } }
```

部署的 daemon 放在远程系统的 Tools 文件夹,它的系统把这类文件存在那里([docs/paths.md](docs/paths.md)):macOS 上是 `~/Library/Application Support/Pi/tools`,Linux 和 Android 上是 `~/.local/share/pi/tools`(pi-env 不跟随任何 `XDG_*` 变量),Windows 上是 `%LOCALAPPDATA%\Pi\tools`。`remoteToolsDir(remote)` 为检测到的系统给出它;`envPathsOn(platform, env, home)` 给出任意平台上 pi-env 的文件夹(data、state、Tools),`pi-env paths` 在机器上打印它们。

`nodePlatform(await connection.info())` 用 Node 的名字给出远程系统(`win32`、`darwin`、`x64`、`arm64`),拼写同 `process.platform` 和 `process.arch`。

`openTerminal(connection, options)` 在 daemon 的伪终端里运行一个程序,默认是用户的登录 shell:原始输出、输入、调整大小和它的退出码,供交互式终端用。`localDaemon()` 是本机的 daemon,用于不经 SSH 的终端(`new Connection({ command: [localDaemon()] })`)。在 Windows 上,终端是 Microsoft console host 的伪控制台,daemon 自带它(docs/protocol.md),默认 shell 是 OpenSSH 的 `DefaultShell`(若设置),否则 PowerShell。`terminal.foreground()` 回答前面是什么:程序(停在提示符上的 shell)、它启动的作业,或者在 Windows 上没有进程组、回答 `unknown`:那里可能有程序在跑,杀之前先问。早于它发布的 Windows daemon 让打开以 `not_supported` 失败(`hello.features` 缺 `pty`)。

带 `keep: { scope, tag? }` 时,程序比连接活得久,像 `dtach` 之下:机器上的一个持有进程保住它和它输出的最后 4 MiB。`listTerminals(connection, scope)` 列出一个 scope 里保住的终端,`attachTerminal(connection, { scope, id, from, onData })` 重新接上并从某个偏移重放输出(`onData` 收到每块的偏移),`terminal.detach()` 结束一次附着,`closeTerminal`(或 `terminal.close()`)杀掉程序。丢弃一个 scope 时,先停止在里面打开终端,然后对列出的每个终端(包括已结束的)用 `await closeTerminal(connection, scope, id)`。关闭连接只是解除附着。早于保住终端发布的 daemon(Windows 上是早于 Windows 的保住终端)报告 `not_supported`(`hello.features` 缺 `keptPty`)。在 Windows 上,持有者经命名管道到达;在一个禁止离开它的 job 里启动的 daemon(比如 SSH 服务器的)把持有者留在那个 job 里,job 可能随连接结束它们。

```ts
const terminal = await openTerminal(connection, { cwd, cols: 80, rows: 24, keep: { scope: "pi-roam" }, onData });
// Later, from another connection:
const [kept] = await listTerminals(connection, "pi-roam");
const again = await attachTerminal(connection, { scope: "pi-roam", id: kept.id, from: seen, onData });
```

`openProcess(connection, options)` 用普通管道运行一个程序,供在 stdin 和 stdout 上说协议的程序(比如 MCP 服务器)使用:`write()` 和 `closeStdin()` 管输入,原始 stdout 和 stderr 字节经 `onStdout` 和 `onStderr`,`close()` 杀掉它的进程组,`exited` 给出退出码。程序退出时,它在进程组里启动的东西也被杀,所以像 `npx` 这样的包装器不留任何在跑的东西。不像终端,没有东西被回显、翻译或合并;它在每个支持的系统上都能用。早于它发布的 daemon 让打开以 `not_supported` 失败。`argv` 按 `exec` argv 命令的方式运行:在 Windows 上,批处理文件如 `npx.cmd` 被拒绝,像 Node 没有 shell 时拒绝它们一样,调用方经 `cmd.exe` 启动它们。

```ts
const server = await openProcess(connection, {
	cwd: "/home/me/project",
	argv: ["npx", "-y", "@modelcontextprotocol/server-filesystem", "."],
	onStdout: (bytes) => parser.push(bytes),
});
server.write(`${JSON.stringify(initialize)}\n`);
```

`connectionFetch(connection, options)` 返回一个标准 `fetch`,它的请求从连接的那台机器发出,于是只有那台机器能到的服务器(它的 `localhost`、它所在的 VPN)也能应答([docs/http.md](docs/http.md)):操作系统信任库、它的代理变量(回环总是直连)、未读时在机器上等待的流式响应体、`signal` 和 `redirect`,与 `fetch` 相同。它在第一个请求时在那台机器上启动 `pi-env http`,程序结束或请求按丢失失败后再次启动;失败的请求从不重发。`close()` 结束它。`openHttp(connection, options)` 是低一层:一个程序,它结束后请求按丢失失败。早于它们发布的 daemon 以 `not_supported` 失败。

```ts
const machine = connectionFetch(connection);
const response = await machine.fetch("https://mcp.corp.internal/mcp", { method: "POST", headers, body });
```

`Connection` 用命令启动它的 daemon(`command`,后面追加 `serve --token <hex>`),或以别的方式打开到一个 daemon 的字节流(`transport`):一个以 token 为参数的函数,解析为 `{ write, close }`,并经收到的事件报告 daemon 的字节、诊断文本和流的结束。这个流就是 daemon 的 stdout:同步行 `PI-ENV <token>\n`,然后是帧,任意分块;关闭它结束 daemon 的工作(保住的终端除外),如同 stdin EOF;返回 promise 的 `close` 告诉流何时消失。两者都拿到一个信号,连接关闭时中止,于是一个进行中的启动(一次检测、一次上传)会停下,且 `await connection.close()` 在启动和连接的各 transport 都停止后解析。帧、keepalive 和断连处理对两者相同。p2 用它连接一台运行 `pi-env agent` 的机器,经中继通道到达:

```ts
const connection = new Connection({
	transport: async (token, events) => {
		const socket = await openChannel(); // anything carrying bytes both ways
		socket.send(JSON.stringify({ type: "pi-env", token }));
		socket.on("message", (bytes) => events.data(bytes));
		socket.on("close", () => events.end("channel closed"));
		return { write: (bytes) => socket.send(bytes), close: () => socket.close() };
	},
});
```

支持的远程系统:Linux、macOS、Android(Termux)和 Windows,x86-64 和 arm64。在 Windows 上,字符串命令经 Git Bash 运行,像 `NodeExecutionEnv` 在那里运行它们一样;argv 命令直接运行。

## 开发

`npm run build:daemon` 用 Cargo 构建 daemon。从源码 checkout 运行应用之前先构建它:`bin/` 只在发布的包里放已发布的 daemon,所以 `localDaemon()` 退回 `daemon/target` 里最新的构建(p2 的 `@` 文件补全需要它)。测试经管道对 `daemon/target/debug/pi-env` 说话,或对 `PI_ENV_DAEMON` 指名的二进制说话(CI 用这种方式测发布构建)。它们对 `RemoteExecutionEnv` 跑 Durable 的 env 一致性套件,并把随机操作序列和 Durable 的工具与同一台机器上的 `NodeExecutionEnv` 对比。设置 `PI_ENV_SSH_HOST` 时,`test/ssh-external.test.ts` 经真实 SSH 服务器跑该套件。

Windows 的 daemon 构建用 `curl` 下载 Microsoft console host(NuGet 包 `Microsoft.Windows.Console.ConPTY`,在 `daemon/build.rs` 里按版本和 SHA-256 固定)并嵌入它。没有网络访问时,把 `PI_ENV_CONPTY_PACKAGE` 设为 `.nupkg` 的一份副本;它照样被校验。它的许可证在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
