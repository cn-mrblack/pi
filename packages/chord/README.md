# @earendil-works/chord

[English](README.en.md) | [简体中文](README.md)

Chord 用**对象(objects)**构建应用:对象活在多个进程里(服务器、worker、浏览器标签页),并在它们的插件被**重载**时继续运行。

- 一个**对象类型(object type)**是一份契约:名字、选出实例的 params、它所在的主机、它的成员(状态和方法)和一个版本。契约是用 JSON Schema 描述的运行时值,用 `@earendil-works/pi-schema` 的构建器写出。
- **facet** 是插件对一个主机的声明:它服务的类型和它对注册表的贡献。工厂只声明;Chord 负责激活。
- 每个人都拿到一个**引用(reference)**,永远不拿对象本身。引用在它的 `get` 解析后即为活跃并完成水合,本地和跨 link 表现一致,并让它的对象保持存活。
- **Documents** 是对象拥有的命名 JSON 值,写在事务里并持久化到 Chord 的 store;**derives** 从 watchable 计算值;**jobs** 是被拥有的工作,比发起它的调用活得久。
- 每次调用都有一个 **principal**:links 给它盖章,应用为它定类型,对象按 principal key 分开保存。
- 一次**重载(reload)**在运行中的应用里换掉一个插件的代码,一台主机一台主机地铺开:主机保持运行,数据、连接和正在做的工作在可能的地方存活。

这一切的规则手册,即设计文档,是 [docs/design.md](docs/design.md)。

## 入口

| 导入 | 内容 | 运行在 |
|--------|----------|---------|
| `@earendil-works/chord` | 契约(`local`、`remote`、`method`、schema 构建器)、错误(`ChordError`、`isChordError`)、主机和 facet(`createHost`、`defineFacet`)、documents(`defineDocument`)、derives 和 natives(`constant`、`mapShared`)、routines 和 jobs(`defineJob`)、links(`memoryLinkPair`、`ipcLink`、`webSocketLink`)、注册表(`defineRegistry`)、store(`openStore`、`defineTable`、查询、导出和导入),以及各客户端界面(surfaces)的共享部分(`Themes`、`ThemeChoice`、`WebScripts`、`TuiScripts`、消息和语言:`defineMessages`、`Translations`、`LocaleChoice`、`formatTime`、`formatNumber`)。 | Node 和浏览器 |
| `@earendil-works/chord/http` | HTTP:由插件贡献给注册表 `Http` 的路由、wrap 和 socket 构成的 Web 标准 `fetch` 处理器(`createHttp`)、认证器(`Authenticators`)、以描述表示的响应、默认开启的安全基线、Chord 的 Node 监听器和 `nodeRequest`、link 端点。 | Node |
| `@earendil-works/chord/files` | 文件监视器(不是 app kit 的文件存储,那是 `/app` 的 `Files`):`FileWatcher` 靠只说 "再看一遍" 的 `fs.watch` 事件保持树和目录最新,并按内容比较想要的文件;它的读取限制器 `ContentReads`(一个 watcher 的 `reads`)限定它的调用和应用自己的读取用到的描述符。应用可以在 plugins 组件之外再做自己的 watcher。 | Node |
| `@earendil-works/chord/workers` | Workers:`createWorkers` 为一种主机类型的每个地址运行一个 fork 出的 worker,按需启动、空闲时停止;`workerMain` 是 worker 的入口;`processLock`。 | Node |
| `@earendil-works/chord/compression` | `nodeCompression`:`createHost({ compression })` 接受的同步压缩器(基于 `node:zlib` 的 raw deflate),于是主机发出的超过 16 KiB 的 JSON 部分走 deflate。 | Node |
| `@earendil-works/chord/workers/child` | 只有 worker 的那一侧:`workerMain` 和 `processLock`,不带 esbuild(worker 入口导入它)。 | Node |
| `@earendil-works/chord/plugins` | 插件:发现、用 esbuild 的构建(`buildFacet`)、求值、监视器、铺开、`createPlugins`、`installPlugin`、`fetchPlugin`、`testPlugin`、`pluginFile`;`esbuildBuild`,计数的 esbuild `build`(Chord 在 esbuild 空闲后停掉它的服务:同一进程里应用自己的 esbuild 构建也经过它)。 | Node |
| `@earendil-works/chord/plugins/runtime` | `createPluginRuntime`:不用 esbuild 加载已构建的插件(worker 的那一侧)。 | Node |
| `@earendil-works/chord/app` | app kit:`startServer`、`startWorker`、启动数据对象、会话和 owner 的登录、设备配对、文件、按地址的导出和导入、可选插件(用户、邀请、临时登录)。 | Node |
| `@earendil-works/chord/surfaces` | 各客户端界面的服务器侧:`webSurface`(基础 bundle、插件脚本、页面)和 `tuiSurface`(终端界面)。 | Node |
| `@earendil-works/chord/web` | Web 界面的浏览器侧:应用 web 入口里的 `startPage`、`followThemes`、`followLanguage`。 | 浏览器 |
| `@earendil-works/chord/react` | 可选的 React 绑定:`HostProvider`、`useHold`、`useWatch`、`useRefState`、`useLive`、`useRegistry`、`usePageState`、`useMessages`、`watchStore`。 | 浏览器 |
| `@earendil-works/chord/tui` | 终端界面的沙箱侧:应用终端入口里的 `startTerminalRuntime`、`BridgeTerminal`、`TerminalTheme`、`TuiScope`。 | Node(沙箱内) |
| `@earendil-works/chord/tui/launcher` | 终端启动器,终端客户端受信任的一侧:`startTerminal`、`requireSandboxNode`。 | Node |
| `@earendil-works/chord/context` | 显式取消、遥测和调用值:`BACKGROUND_CONTEXT`、`withCancel`、`withAbortSignal`、`withoutAbortSignal`、`withTelemetry`、`traceIn`、`withContextValue`、`awaitWithContext`。 | Node 和浏览器 |
| `@earendil-works/chord/delta` | 事务化的 JSON 跟踪器、结构化 diff、不可变 apply,以及操作批次的 wire 编码器/解码器。 | Node 和浏览器 |
| `@earendil-works/chord/json` | `JsonValue`、`JsonRepresentation`、`copyJson`、`isJsonValue`。 | Node 和浏览器 |
| `@earendil-works/chord/watch` | watch 类型 `Watchable`、`WatchHandle`、`NativeWatchable`、`NativeWatchHandle`、`WatchCall`、`NativeWatchCall` 和 `WatchEnd`,及其实现 `Watch` 和 `NativeWatch`。 | Node 和浏览器 |
| `@earendil-works/chord/output` | 有界的输出流和有节奏的进度:`OutputBuffer`(流的头部或尾部窗口、`OutputLimits`、`OutputSkip`)、`boundOutput`、`sanitizeOutput`、`utf8ByteLength`,以及 `Progress`(对变化值的自适应提交)。 | Node 和浏览器 |
| `@earendil-works/chord/telemetry-sqlite` | `createSqliteTelemetry(db, { retentionMs?, maxQueuedSpans? })`:缓冲记录和后端无关的 `TelemetryStore` 查询。 | 任意 SQLite 适配器 |
| `@earendil-works/chord/sqlite` | 可移植的 `SqliteDatabase`、`SqliteExecutor` 和 `SqliteValue`,原子的 `applySqliteMigrations(database, migrations, { table })`、`validateSqliteSchemaPrefix`,以及 `BOUND_LIMIT`(`LIMIT +?`:界限作为参数绑定,SQLite 只编译一次;裸 `LIMIT ?` 每次运行都编译)。元数据表必须是合法的、非保留的 SQLite 标识符;迁移版本从 1 开始且连续。 | 任意 SQLite 适配器 |
| `@earendil-works/chord/sqlite/node` | `NodeSqliteDatabase`、`openNodeSqliteDatabase` 和 `NodeSqliteDatabaseOptions`。 | Node |
| `@earendil-works/chord/sqlite/cloudflare` | `DurableObjectSqliteDatabase` 和结构化的 `DurableObjectSqliteStorage` 绑定类型。 | Cloudflare Durable Objects |
| `@earendil-works/chord/sync` | Sync(实验性):store 的 outbox 提交上传到远端一次性创建的槽位(`uploadSession`)、在另一份副本上应用(`pullSession`)、折叠进快照(`foldSession`);`FlushScheduler`;remote 和 sync-state 接口,以及经 `SyncFileSystem` 的目录后端实现,供开发和测试用。 | Node 和浏览器 |

`esbuild`(用于 `/plugins`、`/surfaces` 和 `/workers`)、`ws`(用于 `/http` 和 `/tui/launcher`)和 `react`(用于 `/react`)是可选的 peer 依赖,只在那里导入;`/app` 用到除 `react` 外的全部。

## 快速开始

```ts
import { createHost, defineFacet, local, method, obj, str, constant } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";

const context = BACKGROUND_CONTEXT; // every call takes a context, used for cancellation

// A contract: params select the instance (one object per language), members are state and methods.
const Greeter = local("example.greeter", {
	version: 1,
	params: { language: str() },
	members: { language: str(), greet: method(obj({ name: str() }), str()) },
});

// A facet serves types with factories; a factory only declares and returns the implementation.
const facet = defineFacet((host) => {
	host.serve(Greeter, ({ language }) => ({
		language: constant(language),
		greet: async ({ name }) => (language === "de" ? `Hallo ${name}` : `Hello ${name}`),
	}));
});

const host = createHost({ onError: (error) => console.error(error) });
await host.load([{ name: "@example/greeter", facet }], context);

const german = await host.get(Greeter, { language: "de" }, context); // live: state has values, methods can be called
console.log(german.language.value, await german.greet({ name: "Mario" }, context)); // de Hallo Mario
german.release(); // the last reference released ends the object
await host.close(context);
```

## 文档

- [设计](docs/design.md):目标设计,每条规则当前唯一的表述;[决定](docs/decisions.md):决定日志;[切片](docs/slices.md):构建计划及其结转事项。
- [插件与主机](docs/guide-plugins-hosts/book.md):用插件、HTTP 和 worker 构建笔记应用的教程;[插件编写](docs/plugin-authoring.md):给写插件的 agent 的指南。
- [示例](test/examples/):可运行的参考,每个一个主题。从 `packages/chord` 运行:`node --conditions=source --experimental-strip-types test/examples/01-objects.ts`。
- 每层的 README 在 `src/*/README.md` 和 `src/node/*/README.md`;[delta 指南](src/delta/README.md):`@earendil-works/chord/delta` 的所有权、生命周期、操作和副本契约。

## 显式 Context 遥测

`Context` 总是携带一个 `telemetry: TelemetrySpan`,与 `abortSignal` 并列。`BACKGROUND_CONTEXT` 和 `TODO_CONTEXT` 用共享的空操作 span `NOOP_TELEMETRY_CONTEXT`。适配器(`TelemetryContext`)属于主机并启动根 span;适配器从不放进 `Context`。

```ts
import { BACKGROUND_CONTEXT, traceIn, withTelemetry } from '@earendil-works/chord/context';
import { InMemoryTelemetryContext } from '@earendil-works/pi-telemetry';

const telemetry = new InMemoryTelemetryContext();
await telemetry.startSpan({ name: 'app.request' }, async (span) => {
  const context = withTelemetry(span, BACKGROUND_CONTEXT);
  await traceIn(
    { name: 'app.load' },
    async (child) => {
      child.telemetry.addEvent('cache.miss');
      return traceIn({ name: 'app.read' }, (nested) => readAccount(nested), child);
    },
    context,
  );
});
```

`withTelemetry(span, context)` 派生一个新 context;它从不改变其父级、取消或类型化值。`traceIn(options, fn, context)` 创建一个由回调管理的子 span,`fn` 收到它派生的 context。每个 context 都已支持 `telemetry.addEvent()` 和 `telemetry.addLink()`。值、取消、回调结果和拒绝身份都保留。并发调用保持各自独立的父级;没有环境式的当前 span。`value()`、`ContextKey` 和 `withContextValue()` 继续受支持。

这些辅助函数作用于独立的 `Context` API。它们还没有给 Chord 主机、方法或网络帧插桩。

## SQLite 遥测

```ts
import { createSqliteTelemetry } from '@earendil-works/chord/telemetry-sqlite';
import { openNodeSqliteDatabase } from '@earendil-works/chord/sqlite/node';
import { renderTrace } from '@earendil-works/pi-telemetry/render';

const db = await openNodeSqliteDatabase('telemetry.db');
const telemetry = await createSqliteTelemetry(db);
try {
  await telemetry.startSpan({ name: 'app.request' }, async (span) => {
    span.addEvent('request.accepted');
    await span.startSpan({ name: 'app.read' }, () => readAccount());
  });
  await telemetry.flush();
  const { traces } = await telemetry.findTraces({ name: 'app.request', limit: 10 });
  for (const trace of traces) console.log(renderTrace(trace.spans));
} finally {
  try { await telemetry.close(); } finally { await db.close(); }
}
```

适配器在 `SqliteDatabase` 之上可移植,不拥有任何连接。记录不执行 SQL。一个一秒定时器在一个事务里冲刷已完成的 span 和已满十秒的指标区间,包括保留期清理。指标按 name/kind/unit/attribute 序列保留计数、求和、最小值和最大值,不留原始样本、桶或 exemplar。`close()` 停止记录并排空未凑满的指标区间,不等业务回调,也不关闭数据库。迟到的 span 完成被忽略。

保留期默认七天。`maxQueuedSpans` 默认 10,000,数的是等待提交的已完成 span,包括一个在途批次。同一上限独立限定待处理的指标区间/序列对。溢出使 `droppedSpans` 或 `droppedMeasurements` 加一;这些上限限的是个数,不是字节或活跃 span。写入失败会永久停止记录:`flush()` 和 `close()` 用原始错误拒绝,不重试。

适配器实现 `TelemetryStore`:`findTraces()`、`getTrace()` 和 `findMetrics()` 读已提交的行,包括适配器关闭后、数据库仍开着的时候。过滤、分页和跨进程 trace 组装见[已存遥测](../telemetry/README.md#stored-telemetry)。Schema 表是 `telemetry_spans`、`telemetry_metrics` 和 `telemetry_schema`。

## 跟踪 JSON delta

从 `@earendil-works/chord/delta` 导入独立的事务化跟踪器:

```ts
import { applyImmutable, track } from "@earendil-works/chord/delta";

const tracker = track({ output: "", count: 0 });
const change = tracker.beginChange();
change.state.output += "done\n";
change.state.count += 1;
const prepared = change.prepare();

tracker.adopt(prepared);
const replica = applyImmutable(prepared.base, prepared.ops);
```

`tracker.value` 总是最新的已采纳不可变修订。准备不改变权威;采纳校验这份准备并换掉根指针。被赋值的容器按值复制,未变的子树可以在修订之间共享。

跟踪器使用受信任的不可变所有权,而不是防御性复制或冻结。`track(initial)`、`prepareReplace(value)`、`replicatedState(initial)` 和 `replace(context, value)` 取得无别名严格 JSON 根的所有权,不遍历它们。调用方不得改动已移交或已发布的数据。经 draft 放入的值已被复制,所以那次遍历也会在 draft 改变之前拒绝非严格 JSON。已发布的值不冻结。进程内消费者可以与提供者共享它们的容器;改动一个已消费的值违反契约,可能损坏权威。在任何可变的信任边界处克隆或序列化。

### Watch

`WatchHandle<T>` 是唯一的 watch 接口,由各种 watch 源实现,比如 Durable 的 documents、会话视图和任务图。在 `start(listener)` 装上唯一的异步监听器之前,`watch.value` 是取得时的值;之后每次变化以 `(call, context)` 到达,一次一个调用,`call: WatchCall<T>` 以 `kind` 标记(纯数据;context 是第二个参数):

- `{ kind: "value", value, ops, retired }`:新值,`watch.value` 推进到它;
- `{ kind: "failed", error }`:源现在算不出它的值。watch 保持打开,`watch.value` 留住上一个值;下一个值以 `[["r", value]]` 到达。

```ts
watch.start(async (call) => {
	if (call.kind === "failed") return showError(call.error);
	render(call.value);
});
```

监听器运行期间(或 `start` 之前)发生的改动在一个调用里到达:最新的值、它们全部的操作经 Delta 的 `PendingOps` 折叠,以及最新改动的 context。折叠后超过 10,000 个待处理操作时,这个调用改为拿到一个根替换 `[["r", newest]]`。失败丢掉待处理的值,以一次 `failed` 调用等待(最新的失败);它之后的一个值取代它,作为一次 `[["r", value]]` 调用。

`retired` 表示自上一个值调用以来,watch 跟随的 document 被退役了。它不结束 watch:这个调用携带地址在退役后显示的内容(由源决定;Durable 的 document 留住 watch 拿到的最后一个值,不带操作),之后在那里创建的 document 以 `[["r", value]]` 到达、与待处理的一起折叠,所以一个调用可以既报告退役又带上新值。

watch 只被彻底结束。`stop()` 幂等,丢掉待处理的帧,既不中止也不等待正在跑的调用;它和 `closed` 给出 `WatchEnd`,以 `kind` 标记:

- `stopped`:调用了 `stop()`;
- `aborted`:取得 watch 用的 context 被中止;
- `ended`:源关闭了(它的拥有者结束或关闭);
- 带 `error` 的 `listener_error`:监听器抛出或拒绝;
- 带 `error` 的 `failed`:源彻底失败。

结束的 watch 丢掉进它源里的每个引用,所以一个已停止但仍被引用的 watch 只让它最后一个值保持存活。

源用 `Watch<T>` 实现句柄,经 `advance(call, context)`(一个 `WatchCall`:退役时带 `retired` 的值,或一次失败)、`fail(error, context)`(源可能恢复的一次失败)、`end(end)`(一个 `WatchEnd`,立即生效,丢掉待处理的内容)、`endAfterDelivery()`(不再取帧、递送待处理的内容,然后在最后一个调用返回后以 `ended` 结束;源的 `end()` 仍然先行结束它)和 `observeAbort(signal)` 喂数据。`NativeWatch<T>` 实现 `NativeWatchHandle<T>`,进程内值用同样的生命周期:监听器拿到一个 `NativeWatchCall<T>`(不带操作的 `{ kind: "value", value }`,或 `{ kind: "failed", error }`),每个值按序一次调用;超过 100 个待处理值时它们折叠成一个,取可选 `replace()` 的值或最新的。失败丢掉待处理的值;其后的值按序递送。
