# @earendil-works/pi-telemetry

[English](README.en.md) | [简体中文](README.md)

面向 pi 各包的、厂商中立的遥测契约和类型化模式工具。

这个包提供:

- 显式的、基于回调的 `TelemetryContext` / `TelemetrySpan` 契约;
- 一个共享的 `NOOP_TELEMETRY_CONTEXT`;
- 不透明的跨进程传播和 Span 链接;
- 计数器、增减计数器、直方图和类型化指标模式;
- 一个参考的 `InMemoryTelemetryContext` 实现;
- 可序列化的模式定义,带推断出的 TypeScript 类型;
- 不带 exporter、全局当前 span 状态或对某个遥测后端的依赖。

应用可以用内存参考实现,或为 OpenTelemetry、Sentry、日志或其他后端提供适配器。Pi 各包显式传递遥测上下文,并单独定义自己的领域模式。

## 目录

- [安装](#installation)
- [遥测概念](#telemetry-concepts)
- [核心上下文 API](#core-context-api)
- [适配器契约](#adapter-contract)
- [传播与 Span 链接](#propagation-and-span-links)
- [指标](#metrics)
- [空操作上下文](#no-op-context)
- [内存参考适配器](#in-memory-reference-adapter)
- [已存储的遥测](#stored-telemetry)
- [适配器一致性](#adapter-conformance)
- [类型化模式](#typed-schemas)
  - [开始与完成属性](#start-and-completion-attributes)
- [模式元数据](#schema-metadata)
- [Pi 包集成](#pi-package-integration)
- [安全与可移植性](#security-and-portability)
- [API 参考](#api-reference)
- [开发](#development)
- [许可](#license)

<a id="installation"></a>

## 安装

```bash
npm install @earendil-works/pi-telemetry
```

<a id="telemetry-concepts"></a>

## 遥测概念

遥测描述一个程序在运行期间做了什么。这个包用 span、属性、事件、状态和显式上下文来建模这些工作:

| 概念 | 通俗含义 |
|---|---|
| **Span** | 一次操作的计时记录,比如加载一个账户或发起一次 AI 请求。它在工作之前开始,工作完成时结束。 |
| **父 Span 与子 Span** | 操作可以包含更小的操作。一个请求 span 可能含一次缓存查找和一次数据库查询。它们合起来构成一棵展示时间花在哪的树。 |
| **属性(Attribute)** | 附在 span 上的有名字的事实,比如 `provider: "openai"`、`cache.hit: true` 或 `item_count: 12`。属性描述操作及其结果。 |
| **事件(Event)** | span 期间某一刻发生的一次有名事件,比如 `retry.scheduled` 或 `cache.lookup`。事件没有时长,可以带自己的属性。 |
| **状态(Status)** | 操作的结局:`ok` 或 `error`。错误状态可含错误名和消息。 |
| **上下文(Context)** | 标识新工作在 span 树中归属何处的句柄。从一个上下文开始一个 span 使它成为该上下文的子级。 |

例如,加载一个账户可能产生这样的遥测:

```text
example.account.load                         span
├─ attributes: account.id=123, found=true   facts about the span
├─ event: example.cache.lookup              occurrence during the span
│  └─ attribute: cache.hit=false            fact about the event
└─ status: ok                               final outcome
```

span 是诊断数据,不是业务状态。适配器把这些通用概念翻译成 OpenTelemetry、Sentry、日志或其他后端使用的对应概念。

<a id="core-context-api"></a>

## 核心上下文 API

`TelemetryContext` 围绕一个回调开始一个 span。回调收到一个 `TelemetrySpan`,它也是子 span 的显式父上下文。上下文可选地暴露其适配器的 `metrics?: TelemetryMetrics` 和 `propagation?: TelemetryPropagation` 能力;子 span 和提取出的父级带同样的能力。`TelemetryContext` 适配器开始根 span;宿主保留这个适配器。调用上下文和 pi-ai 请求选项携带 `TelemetrySpan`,绝不携带适配器。只实现 `startSpan()` 的追踪适配器仍然有效。

```typescript
import {
  NOOP_TELEMETRY_CONTEXT,
  type TelemetryContext,
} from '@earendil-works/pi-telemetry';

async function loadAccount(
  accountId: string,
  telemetryContext: TelemetryContext = NOOP_TELEMETRY_CONTEXT,
) {
  return telemetryContext.startSpan(
    {
      name: 'example.account.load',
      attributes: { 'example.account.id': accountId },
    },
    async (span) => {
      const account = await readAccount(accountId);
      span.setAttributes({ 'example.account.found': account !== undefined });
      return account;
    },
  );
}
```

把回调的 span 传给更底层的工作,制造显式的嵌套:

```typescript
return telemetryContext.startSpan({ name: 'example.parent' }, async (parentSpan) => {
  return parentSpan.startSpan({ name: 'example.child' }, async (childSpan) => {
    childSpan.addEvent('example.cache.lookup', { 'example.cache.hit': true });
    return performWork();
  });
});
```

没有公开的 `end()` 方法。`startSpan()` 掌管落定,并保持 span 打开直到回调的值或 promise 落定。对以正常返回值表示的预期失败,显式设置状态:

```typescript
return telemetryContext.startSpan({ name: 'example.save' }, async (span) => {
  const result = await save();
  if (!result.ok) {
    span.setStatus({
      status: 'error',
      error: { name: 'SaveError', message: result.reason },
    });
  }
  return result;
});
```

<a id="adapter-contract"></a>

## 适配器契约

适配器实现 `TelemetryContext`,把通用 API 桥接到它的后端。类型化的输入是可信的;格式不良的输入行为未定。适配器不必校验输入,也不必压制适配器/后端的失败。

回调和记录契约是:

- 创建一个子 span 并同步调用回调,恰好一次;
- 在其上下文、子 span 和提取出的父级上暴露可选的指标与传播能力,包括惰性的兜底 span;
- 保留回调的返回值和拒绝值,同步抛出后返回以相同值拒绝的 promise;
- 保持原生 span 打开直到返回的 promise 落定;
- 除非设置了显式状态,正常完成视为 `ok`,抛出/拒绝视为错误;
- 重复的 `setStatus()` 调用以最后写入为准;
- 合并 `setAttributes()` 调用,较晚的定义值替换较早的值,`undefined` 忽略;
- 记录方法是同步的;
- 忽略落定之后的调用。

适配器可以在内部激活后端原生的环境上下文以做自动埋点,但 pi 代码总是通过 `TelemetryContext` 参数传递父级。exporter 缓冲、刷写、采样、后端 ID 和后端特定的上下文对象属于适配器的事。用[适配器一致性套件](#adapter-conformance)检查这些可观察的语义。

<a id="propagation-and-span-links"></a>

## 传播与 Span 链接

适配器也可以实现 `TelemetryPropagation`。通过 `context.propagation` 暴露它,代码就能用它已有的上下文注入或提取。根、span 和提取出的父级共享适配器的能力对象:

```typescript
interface TelemetryPropagation {
  inject(context: TelemetryContext): TelemetryCarrier | undefined;
  extract(carrier: TelemetryCarrier | undefined): TelemetryContext;
}
type TelemetryCarrier = Record<string, string>;
```

载体是一个不透明的、JSON 安全的字符串映射。格式归适配器所有;W3C 的 `traceparent` 和 `tracestate` 装得进去但不强制。传输代码只发载体,从不发上下文或 span:

```typescript
const caller = new InMemoryTelemetryContext();
const provider = new InMemoryTelemetryContext();
await caller.startSpan({ name: 'rpc.client' }, async (span) => {
  const wire = JSON.stringify(caller.inject(span));
  await provider.extract(JSON.parse(wire)).startSpan(
    { name: 'rpc.server' },
    (serverSpan) => handleRequest(serverSpan),
  );
});
```

注入返回一个脱离的载体;对根、空操作上下文和不支持的上下文返回 `undefined`。提取返回接收方拥有的父级。缺失或未知的载体退回到适配器的根。提取只检查必需的载体键含字符串;标识符是不透明的,不需要格式校验。两个方法都是同步的。追踪元数据是诊断,绝不是授权。载体大小限制归传输边界所有。

链接在不调换父级的情况下关联工作。创建时目标已知就用 `SpanOptions.links`,span 开始后用 `span.addLink()`:

```typescript
await telemetry.startSpan(
  { name: 'activation', links: [{ context: firstGetter, attributes: { reason: 'trigger' } }] },
  async (activation) => {
    laterGetter.addLink({ context: activation });
    await activate();
  },
);
```

链接目标是 `TelemetryContext` 句柄,包括 span 和提取出的远程父级。远程链接先调用 `adapter.extract(carrier)`。已落定的目标仍可被链接和注入;已落定的源忽略 `addLink()`。链接按顺序追加、复制属性,并忽略根、空操作或不支持的上下文。类型化 span 启动器的回调也支持 `addLink()`;初始链接用底层 `startSpan()` API。

`NOOP_TELEMETRY_PROPAGATION` 忽略它的参数:注入返回 `undefined`,提取返回 `NOOP_TELEMETRY_CONTEXT`。

<a id="metrics"></a>

## 指标

适配器可以在 `TelemetryContext` 和 `TelemetryPropagation` 之外实现 `TelemetryMetrics`。应用配置一个适配器,而不是每种能力一个后端。通过 `context.metrics` 暴露共享的能力;子 span 保留它,所以嵌套的模型调用无需单独的配置选项就能记录指标。内存适配器也直接实现这些工厂方法:

```typescript
const bytes = telemetry.counter('network.bytes', {
  description: 'Encoded WebSocket bytes', unit: 'By',
});
bytes.add(encodedSize, { direction: 'out' });

const active = telemetry.upDownCounter('calls.active');
active.add(1);
active.add(-1);

const duration = telemetry.histogram('call.duration', {
  unit: 'ms', boundaries: [1, 10, 100, 1000],
});
duration.record(elapsedMs, { method: 'read' }, currentSpan);
```

工厂接受一个仪器名和可选的 `InstrumentOptions`(`description`、`unit`)。直方图还接受 `HistogramOptions.boundaries`:调用方提供有限、严格递增的桶边界提示。聚合归后端所有,后端可以翻译这些提示。调用方负责有限的测量值和非负的计数器增量;增减计数器和直方图可以用带符号的值。直方图的 `record(value, attributes?, context?)` 可选地把一次测量与一个 span 关联起来,称为样例(exemplar)。计数器的 `add(value, attributes?)` 没有上下文参数。

工厂和记录方法是同步的,并信任类型化的输入。适配器不必校验测量值、元数据、属性或边界;格式不良的输入行为未定。`NOOP_TELEMETRY_METRICS` 返回共享的冻结仪器,丢弃测量值。只记录业务代码已经拿到的值;不要为遥测序列化或测量额外的数据。

只用低基数属性:有界的值,比如方向或方法,而不是请求 ID、用户 ID、提示词或任意路径。底层属性袋保持开放;这个政策归埋点所有,不归后端特定的启发式。

### 类型化指标模式

`TelemetrySchemaDefinition.metrics` 可选地声明仪器名、种类、元数据和必需/可选属性。`createTypedMetrics()` 组合一个或多个模式,并在编译时拒绝重复的指标名、错误的仪器种类、未知属性和缺失的必需属性:

```typescript
const schema = defineTelemetrySchema({
  version: 1,
  spans: {},
  metrics: {
    'network.bytes': {
      kind: 'counter', description: 'Encoded bytes', unit: 'By',
      attributes: {
        direction: {
          type: 'string', required: true, values: ['in', 'out'],
          description: 'Direction', cardinality: 'low',
        },
      },
    },
  },
} as const);

const metrics = createTypedMetrics(telemetry, [schema]);
metrics.counter('network.bytes').add(encodedSize, { direction: 'out' });
```

指标定义用 `kind: 'counter' | 'upDownCounter' | 'histogram'`;只有直方图可以声明 `boundaries`。指标属性用与 span 相同的标量/数组定义,但拒绝 `cardinality: 'high'`。省略基数注解不豁免低基数政策。与类型化 span 启动器不同,指标助手在运行时读取并保留模式的仪器元数据。它不做运行时的属性校验。

`InMemoryTelemetryContext.getMetrics()` 返回有序、脱离的 `RecordedTelemetryMeasurement` 快照:`kind`、`name`、可选的 `description`/`unit`/`boundaries`、`value`、复制的 `attributes`,以及载体形状的样例 `context` 或 `null`。这是一份测量日志,不是聚合后的计数器或桶;存储无上界。测量时间在内部保留供存储查询用,不出现在这些快照里。

<a id="no-op-context"></a>

## 空操作上下文

遥测是可选的时候用 `NOOP_TELEMETRY_CONTEXT`:

```typescript
import { NOOP_TELEMETRY_CONTEXT } from '@earendil-works/pi-telemetry';

const result = await NOOP_TELEMETRY_CONTEXT.startSpan(
  { name: 'example.operation' },
  () => runOperation(),
);
```

空操作上下文:

- 同步调用回调;
- 保留返回值和异步拒绝,并把同步抛出转成以相同值拒绝的 promise;
- 使用一个共享的冻结惰性 span,嵌套 span 也一样;
- 在其根和 span 上暴露 `NOOP_TELEMETRY_METRICS` 和 `NOOP_TELEMETRY_PROPAGATION`;
- 不检查也不保留名字、属性、事件或状态。

<a id="in-memory-reference-adapter"></a>

## 内存参考适配器

`InMemoryTelemetryContext` 是后端中立的参考实现。它适合测试、本地诊断,以及有意要进程内本地捕获而不要 exporter 的应用:

```typescript
import { InMemoryTelemetryContext } from '@earendil-works/pi-telemetry';

const telemetry = new InMemoryTelemetryContext();

await telemetry.startSpan(
  { name: 'example.operation', attributes: { input: 'demo' } },
  async (span) => {
    span.addEvent('example.started');
    span.setAttributes({ output_count: 3 });
  },
);

console.log(telemetry.getSpans());
```

`getSpans()` 按 span 开始顺序返回脱离的快照。每个 `RecordedTelemetrySpan` 含一个确定性的数字 ID、本地父 ID、载体形状的 `context` 和 `parentContext` 快照、有序的 `links`、合并后的属性、有序的事件、最终状态、落定状态和确定性结束序号。这些规范化快照不暴露时间戳。远程父级有 `parentId: null` 但 `parentContext` 非空;根两者都为 null。`RecordedTelemetryLink` 含一个目标载体和复制的属性。

适配器用自己的小型载体编解码器实现 `TelemetryPropagation`:一个唯一的记录器作用域、一个确定性的数字 span ID 和一个继承的 trace ID。载体熬过 JSON 往返,并能在没有共享注册表的情况下跨独立进程工作。它的键是实现细节,不是给其他适配器的公共 wire 格式。

适配器可以安全地当作普通 `TelemetryContext` 使用,但存储无上界且限于进程内。新建实例来隔离测试或记录作用域,除非调用方的数据政策允许,不要捕获敏感属性。

<a id="stored-telemetry"></a>

## 已存储的遥测

`TelemetryStore` 把查询和记录分开。`InMemoryTelemetryContext` 和 `@earendil-works/chord/telemetry-sqlite` 都实现它:

- `findTraces(query?)` 返回本地存储的完整调用链,最新开始的在前。过滤器包括最早已存 span 的 `name`、含端点的 `startMin`/`startMax`、`errors: true` 和标量 `attributes`。所有请求的属性必须匹配调用链中任意位置的一个 span。页默认 20 条调用链;把返回的不透明 `cursor` 连同相同的过滤器传入即可继续。开始时间相同时按 trace ID 排序。
- `getTrace(traceId)` 返回一条调用链或 `undefined`。
- `findMetrics({ name, startMin?, startMax?, attributes? })` 返回指标行,带计数、总和、最小值和最大值。时间界是含端点的区间开始时间。内存适配器把每条原始测量映射为其十秒区间内的一行计数一;SQLite 按序列和区间聚合测量。

只返回已落定的 span。trace ID 是根的全局唯一 span ID(`<recorder UUID>:<counter>`),随父级身份传播。存储返回本地可用的 span:远程或过期的父级可能缺席,子级可能在父级落定前出现。分页不是跨请求的快照;迟到的落定和保留期可能改变一条调用链最早的已存 span。SQLite 读已提交的行,不隐式刷写。

`StoredSpan` 含 epoch 毫秒的 `startedMs`/`endedMs`、以 `timeMs` 计的事件偏移,以及同时带目标 `traceId` 和 `spanId` 的链接。时长用单调时钟;跨进程的挂钟可能不一致。按 trace ID 合并来自多个存储的 span;定义树的是父级关系,不是时间戳包含关系。

渲染是单独的子路径,不在根入口图里:

```typescript
import { renderTrace } from '@earendil-works/pi-telemetry/render';

const page = await telemetry.findTraces({ errors: true, limit: 10 });
for (const trace of page.traces) console.log(renderTrace(trace.spans));
```

`renderTrace()` 接受已存储的 span、对 ID 去重、把缺席的父级当作根,并打印属性、时长、状态、事件偏移和跨调用链的链接。它从不跟随链接或查询存储。

<a id="adapter-conformance"></a>

## 适配器一致性

`@earendil-works/pi-telemetry/testing` 导出一个不依赖运行器的一致性套件,建模为分组的用例。夹具提供一个新上下文,并把其后端已完成的 span 转换成规范化的 `RecordedTelemetrySpan` 快照:

```typescript
import {
  createTelemetryAdapterConformance,
  type TelemetryAdapterFixture,
} from '@earendil-works/pi-telemetry/testing';
import { describe, it } from 'vitest';

const conformance = createTelemetryAdapterConformance(async () => {
  const adapter = createMyTelemetryAdapter();
  return {
    context: adapter.context,
    getSpans: async () => adapter.normalizedSpans(),
    async [Symbol.asyncDispose]() {
      await adapter.close();
    },
  } satisfies TelemetryAdapterFixture;
});

for (const group of new Set(conformance.map((testCase) => testCase.group))) {
  describe(group, () => {
    for (const testCase of conformance.filter((candidate) => candidate.group === group)) {
      it(testCase.name, () => testCase.run());
    }
  });
}
```

套件检查根、子 span、提取出的父级和惰性 span 上的能力同一性、同步的单次接纳、结果与拒绝的同一性、自动和显式状态、属性合并、事件顺序、落定后的惰性调用、嵌套与并发的父子关系,以及链接。夹具可以提供 `propagation` 来额外检查 JSON 往返、多跳适配器,以及缺失或未知载体时的根兜底。夹具还可以提供 `metrics` 和 `getMetrics()` 来检查有序的测量、直方图样例和输入复制。它不测试格式不良的输入,也不要求压制适配器/后端的失败。`getSpans()` 返回前可能刷写异步 exporter。testing 子路径用 Node 的断言 API;根遥测包保持运行时中立。

<a id="typed-schemas"></a>

## 类型化模式

底层 span API 有意接受开放的名字和属性袋,让适配器保持通用。领域包可以定义封闭的、可序列化的模式,并从中推断出精确的 TypeScript 类型。

```typescript
import {
  createTypedSpanStarter,
  defineTelemetrySchema,
} from '@earendil-works/pi-telemetry';

export const EXAMPLE_TELEMETRY_SCHEMA = defineTelemetrySchema({
  version: 1,
  spans: {
    'example.read': {
      description: 'Read one resource',
      parents: { kind: 'any' },
      startAttributes: {
        'example.resource': {
          type: 'string',
          required: true,
          values: ['account', 'project'],
          description: 'Resource kind',
        },
      },
      endAttributes: {
        'example.item_count': {
          type: 'number',
          description: 'Number of returned items',
        },
      },
      events: {
        'example.cache': {
          description: 'Cache lookup result',
          attributes: {
            'example.cache.hit': {
              type: 'boolean',
              required: true,
              description: 'Whether the cache contained the resource',
            },
          },
        },
      },
      status: {
        default: 'ok',
        errorWhen: 'The read throws or returns an error result',
      },
    },
  },
} as const);

const startSpan = createTypedSpanStarter(
  telemetryContext,
  [EXAMPLE_TELEMETRY_SCHEMA],
);
```

启动器为每个 span 暴露一个重载,并在编译时检查名字和属性。取并集值的名字必须在调用前收窄,保留每个运行时名字与其属性模式的关系。它的回调收到一个基于相同模式的子启动器,已绑定到回调的 span:

```typescript
await startSpan(
  'example.read',
  { 'example.resource': 'account' },
  async (span, startChildSpan) => {
    span.addEvent('example.cache', { 'example.cache.hit': true });
    const accounts = await readAccounts();
    span.setAttributes({ 'example.item_count': accounts.length });

    await startChildSpan(
      'example.read',
      { 'example.resource': 'project' },
      async (childSpan) => {
        const projects = await readProjects();
        childSpan.setAttributes({ 'example.item_count': projects.length });
      },
    );

    return accounts;
  },
);
```

<a id="start-and-completion-attributes"></a>

### 开始与完成属性

`startAttributes` 和 `endAttributes` 描述一个属性通常在何时已知,不是分开的运行时存储:

| 模式字段 | 值如何记录 | 必需性 |
|---|---|---|
| `startAttributes` | 在创建 span 时经类型化启动器的 `attributes` 参数传入 | 每个定义显式设 `required: true` 或 `false` |
| `endAttributes` | 之后经模式作用域 span 的 `setAttributes()` 方法添加 | 总是可选 |

两组都成为同一后端 span 上的普通属性。没有单独的结束属性载荷或结束回调。在上一个例子里,`example.resource` 在 `example.read` 开始时已知,而 `example.item_count` 只在 `readAccounts()` 返回后已知:

```typescript
await startSpan(
  'example.read',
  { 'example.resource': 'account' }, // required start attribute
  async (span) => {
    const accounts = await readAccounts();
    span.setAttributes({
      'example.item_count': accounts.length, // optional completion attribute
    });
    return accounts;
  },
); // resolving the callback settles the span
```

“结束”指完成时的增补:结束属性可以在回调活跃期间的任何点设置,拿不到时可以省略。`setAttributes()` 调用零次也有效。这对早期失败、取消和可能不在每条路径上都存在的提供商特定数据很重要。

重复的 `setAttributes()` 调用合并进同一个属性袋。同一键上较晚的定义值替换较早的值,`undefined` 忽略。模式作用域的方法只接受当前 span 声明的结束属性。

属性不结束 span。回调的返回、落定、抛出或拒绝控制落定;`startSpan()` 执行实际的结束操作。落定之后的适配器调用是惰性的。

启动器可以组合多个独立版本的模式:

```typescript
import { AGENT_TELEMETRY_SCHEMAS } from '@earendil-works/pi-agent-core';

const startAgentSpan = createTypedSpanStarter(
  telemetryContext,
  AGENT_TELEMETRY_SCHEMAS,
);
```

内联的模式数组自动保留其元组类型。单独声明的数组应该用 `as const`。数组里字面重复的 span 名在编译时被拒绝;模式不在运行时合并、检查或保留。

模式推导出的类型拒绝缺失的必需属性、未知键、无效的封闭集值、未声明的事件,以及空模式上的属性。结束属性总是可选的增补;类型系统不要求调用 `setAttributes()`。

`defineTelemetrySchema()` 是一个类型化的恒等函数。它返回普通的可 JSON 序列化数据,不做运行时校验或父级规则强制。

<a id="schema-metadata"></a>

## 模式元数据

支持的属性类型有:

- `string`、`number` 和 `boolean`;
- `string[]`、`number[]` 和 `boolean[]`。

属性定义支持:

- `values`:标量值的封闭集;
- `elementValues`:数组元素的封闭集;
- `examples`:文档示例;
- `sensitive`:标记需要特殊处理的数据;
- `cardinality`:记录预期的 `low` 或 `high` 基数。

开始属性和事件属性声明 `required`。结束属性不声明;见[开始与完成属性](#start-and-completion-attributes)。

父级元数据是描述性的模式数据:

- `{ kind: 'any' }`:根或任何调用方 span;
- `{ kind: 'root_or_external' }`:根,或模式之外由调用方拥有的 span;
- `{ kind: 'spans', spans: [...] }`:仅限列出的模式 span。

适配器不需要理解模式对象。埋点助手和测试用它们保持发出的名字和属性一致。

<a id="pi-package-integration"></a>

## Pi 包集成

包的归属有意分开:

- `@earendil-works/pi-telemetry` 拥有厂商中立的契约、空操作和内存参考上下文、模式工具和适配器一致性套件;
- `@earendil-works/pi-ai` 经提供商请求选项里的 `telemetry` 接受父级 `TelemetrySpan`,并从其根和 `./models` 入口点导出 `AI_TELEMETRY_SCHEMA`;
- `@earendil-works/pi-durable` 导出 `DURABLE_TELEMETRY_SCHEMA`,用于短小的任务处理器和递交 span、事件和指标;
- `@earendil-works/pi-agent-core` 保留它现有的代理循环和会话埋点及模式。

```typescript
import { AI_TELEMETRY_SCHEMA } from '@earendil-works/pi-ai/models';
import { DURABLE_TELEMETRY_SCHEMA } from '@earendil-works/pi-durable';
```

AI 和 Durable 的模式用 pi 自己的 `pi.ai.*` 和 `pi.durable.*` 名字。适配器可以把它们翻译成后端约定,而不改变发出的 pi 词汇。

<a id="security-and-portability"></a>

## 安全与可移植性

遥测是诊断,不是持久的应用状态。不要把 `TelemetryContext`、`TelemetrySpan` 或后端原生的 trace 对象持久化到记录、消息、快照或延迟句柄里。注入的 `TelemetryCarrier` 可以跨越传输层,或作为可选的诊断关联数据存下。更换适配器可能丢掉关联;载体不是应用状态。

属性值有意限制为基本标量和数组。领域埋点应避免提示词、补全、工具参数或输出、文件内容、提供商载荷、请求头、凭据和自由形式的错误详情,除非其模式和数据政策明确允许。

这个包不用 `AsyncLocalStorage` 或其他运行时特定的环境上下文 API。它适合 Node.js、Bun、浏览器和 worker;后端适配器仍对自己的运行时兼容性负责。

<a id="api-reference"></a>

## API 参考

### 核心类型与值

| 导出 | 用途 |
|---|---|
| `TelemetryContext` | 开始回调管理的子 span,可选地暴露适配器的指标/传播能力 |
| `TelemetrySpan` | 记录属性、事件和状态;也充当子上下文 |
| `SpanOptions` | span 名字、可选的开始属性和链接 |
| `SpanLink` | 上下文目标和可选的链接属性 |
| `TelemetryCarrier` | 不透明的 JSON 安全字符串映射 |
| `TelemetryPropagation` | 可选的适配器注入与提取能力 |
| `NOOP_TELEMETRY_PROPAGATION` | 遥测禁用时的共享被动传播 |
| `TelemetryMetrics` | 可选的适配器仪器工厂 |
| `TelemetryCounter` / `TelemetryUpDownCounter` | 带 `add()` 的仪器 |
| `TelemetryHistogram` | 带 `record()` 和可选样例上下文的仪器 |
| `InstrumentOptions` / `HistogramOptions` | 描述、单位和直方图边界提示 |
| `NOOP_TELEMETRY_METRICS` | 共享的被动指标仪器 |
| `RecordedTelemetryMeasurement` | 捕获的测量和可选样例 |
| `SpanAttributes` / `AttributeValue` | 开放的适配器级属性袋和支持的值 |
| `SpanStatus` | 显式的 `ok` 或 `error` 状态 |
| `NOOP_TELEMETRY_CONTEXT` | 遥测禁用时的共享被动上下文 |
| `InMemoryTelemetryContext` | 带确定性进程内记录的参考适配器 |
| `RecordedTelemetrySpan` | 规范化的已捕获 span 快照 |
| `RecordedTelemetryEvent` | 规范化的已捕获事件快照 |
| `RecordedTelemetryLink` | 已捕获的目标载体和链接属性 |
| `TelemetryStore` | 已落定 trace 的发现、trace 取回和指标查询 |
| `StoredSpan` / `StoredTrace` | 后端无关的计时 span 和 trace 快照 |
| `TraceQuery` / `MetricQuery` | trace 过滤器、分页和指标过滤器 |
| `StoredMetric` | 带计数、总和、最小值和最大值的指标区间行 |

### 模式定义与推断

| 导出 | 用途 |
|---|---|
| `defineTelemetrySchema()` | 可序列化模式数据的类型化恒等助手 |
| `createTypedSpanStarter()` | 把一个父上下文绑定到一个或多个模式词汇表 |
| `createTypedMetrics()` / `TypedTelemetryMetrics` | 把指标名、种类、元数据和属性绑定到模式 |
| `TelemetryMetricDefinition` / `TelemetryMetricAttributeDefinition` | 可序列化的仪器元数据和低基数属性定义 |
| `SchemaTelemetryCounter` / `SchemaTelemetryHistogram` | 受模式约束的记录方法 |
| `TypedSpanStarter` | 带递归子级绑定回调的精确启动器类型 |
| `TelemetrySchemaDefinition` | 顶层模式形状 |
| `TelemetrySpanDefinition` | span 元数据、父级、属性、事件和状态规则 |
| `TelemetryAttributeType` | 支持的标量和数组类型名 |
| `TelemetryAttributeMetadata` | 描述、敏感度和基数元数据 |
| `TelemetryAttributeDefinition` | 属性类型、允许值、示例和元数据 |
| `TelemetryStartAttributeDefinition` | 带必需性的开始属性定义 |
| `TelemetryEventAttributeDefinition` | 带必需性的事件属性定义 |
| `TelemetryEventDefinition` | 事件描述和属性定义 |
| `TelemetryParentDefinition` | 开放、外部根或有限模式父级规则 |
| `TelemetrySchemaSpanName` | 已声明 span 名的并集 |
| `TelemetrySchemaSpanStartAttributes` | 一个 span 精确推断的开始属性 |
| `TelemetrySchemaSpanEndAttributes` | 一个 span 可选推断的结束属性 |
| `TelemetrySchemaSpanEventName` | 一个 span 声明的事件的并集 |
| `TelemetrySchemaSpanEventAttributes` | 一个事件精确推断的属性 |
| `SchemaTelemetrySpan` | 限定到一个模式 span 的 span 视图 |
| `TelemetrySchemaSpanUnion` | 模式中所有 span 的可辨识联合 |
| `InferStartAttributes` | 从开始定义推断的必需和可选值 |
| `InferOptionalAttributes` | 从结束定义推断的可选值 |
| `InferEventAttributes` | 从事件定义推断的必需和可选值 |
| `InferRequiredAndOptionalAttributes` | 带必需性的定义的共享推断工具 |
| `ExactTelemetryAttributes` | 拒绝预期属性集之外的键 |

### Testing 子路径

| 导出 | 用途 |
|---|---|
| `createTelemetryAdapterConformance()` | 创建不依赖运行器的适配器一致性用例 |
| `TelemetryAdapterFixture` | 一个用例的新上下文和规范化快照读取器 |
| `TelemetryAdapterFixtureFactory` | 创建隔离的夹具 |
| `TelemetryAdapterConformanceCase` | 测试运行器执行的分组用例 |

<a id="development"></a>

## 开发

从本包目录:

```bash
npm test
npm run build
```

全仓库的类型检查、格式化、lint 和冒烟检查这样运行:

```bash
npm run check
```

<a id="license"></a>

## 许可

MIT
