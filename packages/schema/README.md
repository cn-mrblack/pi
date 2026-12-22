# @earendil-works/pi-schema

[English](README.en.md) | [简体中文](README.md)

不用 `eval` 的 JSON Schema 构建器和校验。一个 schema 一次性编译成普通闭包,所以它检查值的速度接近生成代码的校验器,在严格的 Content Security Policy 下也一样,并且不需要依赖。

- 2020-12 和 7 两个草案。通过官方 [JSON-Schema-Test-Suite](https://github.com/json-schema-org/JSON-Schema-Test-Suite) 2,223 个核心测试中的 2,222 个。
- 构建器返回普通 JSON Schema,带着它接受的值的类型;编译出的 check 收窄到那个类型。
- 错误以 JSON Pointer 路径给出。缺失或未知的字段在字段处报告。
- 从不修改 schema;冻结的 schema 也能用。
- 压缩并 gzip 后 8.5 KB。格式检查是可选导入。

## 安装

```bash
npm install @earendil-works/pi-schema
```

## 用法

```typescript
import { compile, int, obj, oneOf, opt, type Static, str } from "@earendil-works/pi-schema";

const Read = obj({
	path: str({ description: "Path to the file", minLength: 1 }),
	offset: opt(int({ minimum: 1 })),
	mode: oneOf(["text", "binary"]),
});
type Read = Static<typeof Read>; // { path: string; mode: "text" | "binary"; offset?: number }

const read = compile(Read);
if (read.check(value)) value.path; // value: Read

read.errors({ offset: 0, extra: true });
// [
//   { path: "/path", keyword: "required", message: "missing" },
//   { path: "/mode", keyword: "required", message: "missing" },
//   { path: "/offset", keyword: "minimum", message: "expected >= 1" },
//   { path: "/extra", keyword: "additionalProperties", message: "unknown field" },
// ]
```

`Read` 是普通 JSON Schema(`{ type: "object", properties: {...}, required: ["path", "mode"], additionalProperties: false }`),可直接用于工具定义或 `JSON.stringify`。`compile` 接受任何 JSON Schema,不管是不是用构建器写的。

`check(value)` 是快速路径:一个布尔值,多数 schema 不分配内存,是可以到处传递的普通函数。`errors(value)` 解释一次失败,对有效的值返回 `[]`。它在第一次失败时构建并保留,所以值总是通过的 schema 从不为它付费。`validate(value)` 把两者合起来且不改变值:`{ ok: true, value }` 或 `{ ok: false, errors }`。

### 构建器

| 构建器 | schema | 类型 |
|---|---|---|
| `str({ minLength, maxLength, pattern, format })` | `{ type: "string", ... }` | `string` |
| `num({ minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf })`,`int(...)` | `{ type: "number" }`、`{ type: "integer" }` | `number` |
| `bool()`、`nul()`、`unknown()` | `{ type: "boolean" }`、`{ type: "null" }`、`{}` | `boolean`、`null`、`unknown` |
| `lit(value)` | `{ const: value }` | 该字面量 |
| `oneOf(["a", "b"])` | `{ enum: [...] }` | `"a" \| "b"` |
| `obj({ a: str(), b: opt(num()) }, { open })` | 封闭对象;`open: true` 允许其他属性 | `{ a: string; b?: number }` |
| `arr(items, { minItems, maxItems, uniqueItems })` | `{ type: "array", items }` | `T[]` |
| `tuple([str(), num()])` | `prefixItems`,不再有其他项 | `[string, number]` |
| `map(value)` | `{ type: "object", additionalProperties: value }` | `Record<string, T>` |
| `union([...])` | `{ anyOf: [...] }` | 该联合 |
| `nullable(schema)` | `{ anyOf: [schema, { type: "null" }] }` | `T \| null` |
| `bytes({ minLength, maxLength })` | `{ type: "bytes", ... }` | `Uint8Array` |
| `bigint({ minimum, maximum, exclusiveMinimum, exclusiveMaximum, multipleOf })` | `{ type: "bigint", ... }`、bigint 界限 | `bigint` |
| `unsafe<T>(schema)` | 原样给出的 `schema`(默认 `{}`) | `T`,不检查 |
| `recursive<T>(id, (self) => schema)` | 带 `$id: id` 的 `schema`;`self` 是 `{ $ref: id }` | `T` |

每个构建器还接受 `title`、`description`、`examples`、`deprecated` 和 `default`。`default` 是一个注解;校验从不插入它。

由 `lit()` 属性打标签的对象联合按标签检查和报告:只有标签选中的那个分支运行。

```typescript
const Block = union([obj({ kind: lit("text"), text: str() }), obj({ kind: lit("image"), width: int({ minimum: 0 }) })]);
compile(Block).errors({ kind: "video" });
// [{ path: "/kind", keyword: "anyOf", message: 'expected one of ["text","image"]' }]
```

递归 schema 需要写明它的类型,因为 TypeScript 无法从构建器推断出来。它的 `id` 在一个 schema 内的各递归 schema 中必须唯一:

```typescript
type Tree = { name: string; children: Tree[] };
const Tree = recursive<Tree>("Tree", (self) => obj({ name: str(), children: arr(self) }));
```

`Static` 也给用 TypeBox 1.x 构建的 schema 定型,从 TypeBox 的类型形状读取(pi-schema 不导入 TypeBox):`String`、`Number`、`Integer`、`Boolean`、`Null`、`Literal`、`Array`、`Object`(带 `Type.Optional` 和 `Type.Readonly` 属性)、`Union`、`Record`、`Enum`、`Tuple`、`BigInt`、`Undefined`、`Unsafe`、`Unknown` 和 `Any` 给出 TypeBox 自己的静态类型,所以 `Static<typeof Type.Object({ path: Type.String() })>` 是 `{ path: string }`。其他 TypeBox 种类(`Intersect`、`Cyclic`、`Ref` 等)在原地给出 `unknown`。其他 JSON Schema 对象给出 `unknown`。

### 选项

```typescript
import { formats } from "@earendil-works/pi-schema/formats";

const validator = compile(schema, {
	draft: "7", // "2020-12" (default) or "7"
	formats, // check `format`; without it `format` is an annotation, as 2020-12 specifies
	schemas: { "https://example.com/point.json": point }, // documents for $refs to other documents, by URI
	unresolvedRefs: "reject", // a $ref that names nothing rejects values at its place; default "throw"
	coerce: true, // adds coerce() and parse(), see Coercion
});
```

`formats` 含有 2020-12 定义的每种格式(`date-time`、`email`、`uri`、`uuid`、`ipv6` 等),外加 TypeBox 和 ajv-formats 也检查的 `url` 和 `json-pointer-uri-fragment`。传入你自己的映射来只检查更少的格式,或检查自定义格式。

指名不到东西的 `$ref`(缺失的定义、不在 `schemas` 里的文档)在 schema 编译时抛出。带 `unresolvedRefs: "reject"` 时它改为编译成 `false`:只有那个位置的值失败,错误是 `unresolved reference <ref>`,schema 的其余部分照常工作。用它处理来自其他系统(比如 MCP 服务器)的、引用可能悬空的 schema。

### TypeBox schema

TypeBox 1.x 的 schema 就是 JSON Schema,所以原样编译:

```typescript
import Type from "typebox";

const user = compile(Type.Object({ name: Type.String(), tags: Type.Array(Type.String()) }));
```

TypeBox 的 `BigInt` 和 `Undefined` 受支持(见"值"一节)。它其他仅 JavaScript 的类型(`Function`、`Symbol` 等)、refinement 和 codec 不是 JSON Schema,不受支持。

### 强制转换

`compile(schema, { coerce: true })` 加上 `coerce()` 和 `parse()`,供松散类型的输入(比如模型的工具调用参数)使用。不带该选项时校验器两者都没有,它的 `check` 也不为它们付费:强制转换规则在第一次 `coerce()` 或 `parse()` 时构建。

```typescript
const read = compile(Read, { coerce: true });

read.coerce({ path: "a.txt", offset: "10", mode: "text" }); // { path: "a.txt", offset: 10, mode: "text" }

const result = read.parse({ path: "a.txt", offset: "ten", mode: "text" });
if (result.ok) result.value.offset; // number
else result.errors; // [{ path: "/offset", keyword: "type", message: "expected integer, got string" }]
```

`coerce(value)` 返回强制转换后的值。它只复制改过的路径,什么都没改时返回 `value` 本身,且从不修改 `value`。没有规则适用的值原样保留。`parse(value)` 先强制转换再检查:带强制转换后值的 `{ ok: true, value }`,或带强制转换后值的错误的 `{ ok: false, errors }`。

三遍按顺序运行:

1. **可选的 null。**可选属性里的 `null`,若其 schema 拒绝 `null`,被丢掉,如同省略。
2. **转换**,移植自 TypeBox 1.3.27 的 `Value.Convert`,按 JSON Schema 关键字分派(取适用于一个 schema 的第一个):`$ref` 跟随引用;`const` 和 `enum` 取值能转换成的成员;`anyOf`/`oneOf` 保留某个分支接受的值,否则取整个 schema 接受的第一个分支的转换;`allOf` 依次用每个成员转换;然后按 `type`:
   - `string`:数字和布尔值到它们的文本,`null` 到 `"null"`。
   - `number`:数字字符串(`""` 是 0)、`"true"`/`"false"`、布尔值到 1/0,`null` 到 0。
   - `integer`:同 `number`,然后截断(`"3.5"` 和 `3.5` 变成 3)。
   - `boolean`:`"true"`/`"false"`(任意大小写)、`"1"`/`"0"`、1/0,`null` 到 `false`。
   - `null`:`"null"`、`"undefined"`、`""`、`"0"`、0 和 `false`。
   - `bigint`:整数字符串(`"12"`、`"12n"`;`"12.9"` 截断)、数字截断,`"true"`/`"false"` 和布尔值到 1n/0n,`null` 到 0n。
   - `undefined`:`"undefined"`、`"null"`、`""`、`"0"`、0、0n、`false` 和 `null`。
   - `array`:单个值变成一项的数组,然后每项转换;元组(`prefixItems` 或 `items` 数组)转换它的项,从不包装。
   - `object`:每个属性按 `properties`、`patternProperties` 或 `additionalProperties` 转换。
3. **按类型的基本值强制转换**,同 Ajv 的 `coerceTypes`,处理第 2 遍留下的(类型数组如 `["integer", "null"]`):数字来自数字字符串和布尔值,布尔值来自 `"true"`/`"false"` 和 1/0,字符串来自数字和布尔值,`null` 来自 `""`、0 和 `false`,以及 `null` 到 `""`、0 或 `false`。已经具有类型数组中某一类型的值保持不变。

第 2、3 遍不一致时,第 2 遍赢:必填字符串处的 `null` 变成 `"null"`,不是 `""`。联合的分支按顺序转换,直到有一个被接受为止;同时声明属性的联合节点在检查每个分支前,先把属性转换成它的候选值。遇到无法转换的值的递归 schema(经 `$ref` 的树)把值原样留下,由 `check` 报告;经 `$ref` 的结果在一次调用内复用,所以递归联合不会按分支各把同一个子节点转换(或解释)一遍。

第 1 遍对 `properties`、`patternProperties` 和 `additionalProperties` 值里的可选 null 一视同仁地丢弃;模式键或 additional 键本身从不被丢。超出 draft-7 `items` 数组的项(`additionalItems`)不被任何一遍强制转换。

### 值

- 值为 `undefined` 的可选属性算作缺席,同 TypeBox。设为 `undefined` 的必填属性是存在的:其 schema 接受 `undefined`(其中有 `Type.Undefined()`、`Type.Unknown()`、`Type.Any()`)时有效,否则缺失。
- `{ type: "bytes", minLength, maxLength }` 匹配该长度的 `Uint8Array`,是给从不经过 JSON 的值的扩展。
- `{ type: "bigint" }`(TypeBox 的 `Type.BigInt`)匹配 `bigint`。数字关键字(`minimum`、`maximum`、`exclusiveMinimum`、`exclusiveMaximum`、`multipleOf`)对数字和 bigint 一视同仁,界限两种皆可,同 TypeBox。
- `{ type: "undefined" }`(TypeBox 的 `Type.Undefined`)匹配 `undefined`。
- `equal(a, b)` 是 JSON 相等比较,如 `const`、`enum` 和 `uniqueItems` 所用的(TypeBox 的 `Value.Equal`)。

## 支持的关键字

- 2020-12 和 7 草案的每个校验关键字,包括 draft 7 的 `dependencies` 和带 `additionalItems` 的 `items` 数组。
- `$id`、`$anchor`、`$ref`(本地、按锚点、相对和远程)、`$dynamicRef` 和 `$dynamicAnchor`。
- `unevaluatedProperties` 和 `unevaluatedItems`。
- `pattern` 和 `patternProperties` 是带 `u` 标志的 ECMAScript 正则表达式。
- 不支持:开关词汇表的元 schema(`$vocabulary`)、`contentMediaType` 和 `contentEncoding` 断言(规范里可选),以及 draft 2019-09 的 `$recursiveRef`。

## 基准测试

i9-13900 一个核心上的 Node 24.4.1。其他库:

- ata-validator 1.61.3:它的生成代码,以及用 `engine: "interpreter"` 选定的免 eval 解释器;
- Ajv 8.20.0,格式测试配 ajv-formats 3.0.1;
- Zod 4.6.7:速度、搭建和内存用原生 Zod schema,测试套件用 `z.fromJSONSchema`;
- TypeBox 1.3.27;
- @cfworker/json-schema 4.1.1;
- @oh-my-pi/omptype 18.13.3,经 `fromJsonSchema`。

| 测试套件(通过数) | pi-schema | ata | ata interpreter | Ajv | Zod | TypeBox | cfworker | omptype |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| draft 2020-12 核心(1,298) | 1,297 | 1,298 | 1,298 | 1,236 | 693 | 1,276 | 1,249 | 863 |
| draft 7 核心(925) | 925 | 925 | 925 | 917 | 632 | 924 | 918 | 659 |
| draft 2020-12 格式(895),带格式检查 | 895 | 814 | 814 | 750 | 412 | 895 | 740 | 412 |

| 检查,有效值 | pi-schema | ata | ata interpreter | Ajv | Zod | TypeBox | cfworker | omptype |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 带标签联合的嵌套对象 | 410 ns | 180 ns | 836 ns | 627 ns | 1.3 µs | 475 ns | 43 µs | 730 ns |
| 5 条消息的联合 | 86 ns | 37 ns | 212 ns | 70 ns | 297 ns | 95 ns | 11 µs | 96 ns |
| 工具 schema(read) | 31 ns | 10 ns | 41 ns | 13 ns | 41 ns | 9 ns | 2.0 µs | 9 ns |
| 带 `$ref` 的 MCP 工具 schema | 161 ns | 64 ns | 314 ns | 136 ns | 927 ns | 87 ns | 15 µs | 1.9 µs |
| 递归 `$ref` schema | 755 ns | 307 ns | 1.9 µs | 378 ns | 2.7 µs | 1.2 µs | 41 µs | 7.5 µs |

| 同上,免 eval(严格 CSP) | pi-schema | ata | ata interpreter | Ajv | Zod | TypeBox | cfworker | omptype |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 带标签联合的嵌套对象 | 411 ns | 1.6 µs | 844 ns | 失败 | 3.4 µs | 44 µs | 44 µs | 2.7 µs |
| 5 条消息的联合 | 87 ns | 396 ns | 209 ns | 失败 | 652 ns | 10 µs | 11 µs | 501 ns |
| 带 `$ref` 的 MCP 工具 schema | 164 ns | 484 ns | 326 ns | 失败 | 2.0 µs | 39 µs | 13 µs | 2.2 µs |
| 递归 `$ref` schema | 746 ns | 2.8 µs | 1.9 µs | 失败 | 7.3 µs | 130 µs | 42 µs | 9.0 µs |

| 开销 | pi-schema | ata | ata interpreter | Ajv | Zod | TypeBox | cfworker | omptype |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 编译一个新 schema | 20 µs | 4.9 µs | 1.3 µs | 1.4 ms | 151 µs | 210 µs | 22 µs | 28 µs |
| 它的第一次检查 | 0.8 µs | 335 µs | 87 µs | 195 µs | 466 µs | 41 µs | 7.1 µs | 109 µs |
| 内存,3,200 个不同的 schema | 7.1 MB | 36.0 MB | 51.3 MB | 59.7 MB | 170.8 MB | 54.7 MB | 7.6 MB | 19.9 MB |
| 打包体积,压缩 + gzip | 8.5 KB | 134.0 KB | 134.0 KB | 39.7 KB | 24.4 KB | 35.2 KB | 5.8 KB | 38.8 KB |

代码生成不可用时:

- **ata** 不用被告知就走它的解释引擎作答。这个自动兜底测得比用 `engine: "interpreter"` 选定的引擎更慢。
- **Ajv** 根本无法编译:`compile()` 抛出 `EvalError`。
- **Zod** 会察觉,并在没有生成代码的情况下解析对象。
- **TypeBox** 退到它的解释器。
- **omptype** 每个 schema 抛出一次 `EvalError`,然后经它的解释器校验。

ata、Zod 和 omptype 在 schema 的第一次检查时才编译,所以它们的编译开销出现在那里。ata 的打包是不分块的浏览器版本;分块时,它的首次加载约 53 KB,外加一个稍后加载的 76 KB 生成器块。

Zod 不是 JSON Schema 校验器:

- **速度、搭建和内存:**Zod 拿到的是写成原生 Zod schema 的同样内容(`z.strictObject`、`z.discriminatedUnion`、`z.lazy`),语料描述用 `.describe()`,检查用 `safeParse`。它的内存包含构建这些 schema,而其他库收到的是 JSON。不带描述时是 131 MB。
- **测试套件:**经半实验性的 `z.fromJSONSchema`。它拒绝 `unevaluatedProperties`、`unevaluatedItems`、`dependentSchemas`、`dependentRequired`、`if`/`then`/`else`、`not`,以及每个非本地的 `$ref`。被拒的 schema 的全部测试都算失败:1,298 个 draft 2020-12 核心测试中的 405 个,925 个 draft 7 核心测试中的 107 个。
- **打包体积:**按 Zod 文档的 `import * as z from "zod"` 测量。具名的 `import { z }` 会保留每种语言环境(约 90 KB gzip),而 `z.fromJSONSchema` 把它带到 40.0 KB;`zod/mini` 约 6 KB。

简单类型的扁平对象检查用 13–80 ns,TypeBox 是 7–15 ns。没有代码生成时,读取名字来自列表的属性要多花几纳秒。

### 复现

`packages/schema` 里的 `npm run bench` 约需 12 分钟。它让每个库走自己最快的布尔路径(ata 的 `isValidObject()`)并保留各自返回的对象。ata 带 `ATA_NO_NATIVE=1` 运行:它的可选原生插件只服务其 buffer API。脚本在 `test/bench/`。

- **一致性:**每个库跑随仓库附带的测试套件,带测试引用的远程文档和元 schema(Zod 经不接收远程文档的 `z.fromJSONSchema`)。ata 只从 `$schema` 读草案,所以没有 `$schema` 的 draft 7 schema 会补上声明。ata 的默认值(`useDefaults`、`assertFormat`)关掉以与其他库一致;格式只在格式测试里由各库自己的检查校验。
- **速度:**真实世界的 schema,预热后每次检查的纳秒数。每个结果是 15 轮的中位数,每轮轮换库的顺序。
- **免 eval 的速度:**相同内容,带 `--disallow-code-generation-from-strings` 运行。
- **搭建:**编译一个库没见过的 1,000 个 schema,以及它们的第一次检查。
- **内存:**3,200 个不同的类工具 schema,编译后各检查 3 次,每个库在自己的进程里。
- **体积:**校验器所需内容的 esbuild 浏览器打包,压缩并 gzip。

### 构建时生成的代码

Ajv(`ajv/dist/standalone`)和 ata(`ata build`、`ata compile`、`toStandaloneModule()`)也能在应用构建时生成它们的校验代码。应用随后导入普通模块,运行时不求值任何东西,所以这些检查在严格 CSP 下以代码生成的速度运行。这不在基准测试里,因为是另一回事:

- **每个 schema 一个构建步骤。**应用构建时必须知道每个 schema。运行时才到的 schema(MCP 服务器、扩展、用户输入)没法这样校验。
- **每个 schema 一份代码。**对同样 3,200 个 schema 的另一项测量:
  - Ajv:每个 schema 构建 1.8 ms、8.9 KB JavaScript;
  - ata:每个 schema 1.1 ms、13 KB,只打包它的 `isValid` 导出时 gzip 后 0.3–0.8 KB;
  - 导入全部 3,200 个生成的校验器用了 40 MB 堆(Ajv,一个模块)和 68 MB(ata,每个 schema 一个模块)。

pi-schema 在运行时编译,每个 schema 25 µs,不生成代码,构建时已知的 schema 和后来才到的 schema 都覆盖。

## 开发

`npm test` 运行官方测试套件(draft 2020-12 和 7,含可选测试和格式测试,随仓库附带在 `test/fixtures/`)以及本包自己的测试。

格式检查改编自 TypeBox 1.3.27(MIT);它的许可证在 `THIRD_PARTY_NOTICES/`。
