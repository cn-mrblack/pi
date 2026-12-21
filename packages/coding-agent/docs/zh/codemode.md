# Codemode

`codemode` 工具让模型写一个 JavaScript 脚本,调用 pi 的其他工具并运行非 LLM 模型,如决策模型和图像模型。只有脚本的输出到达模型,因此脚本可以在模型看到之前并行发起调用并过滤大结果。开启方法见[启用 codemode](cli.md)。

<a id="scripts"></a>

## 脚本

工具输入是原始 JavaScript 源码,不是 JSON 也不是 markdown 代码围栏。它作为 async 函数的体运行在 QuickJS 沙箱里,因此顶层 `await` 和 `return` 可用。沙箱没有 Node API、文件系统、网络或定时器;脚本只能通过工具和 `models` 接触外部世界。

脚本可以以一行选项开头。它必须是第一行;选项行出现在别处会让调用在脚本运行前失败:

```js
// @options: {"max_output_tokens": 2000, "timeout_ms": 60000}
```

- `max_output_tokens`(默认 10000)限制输出。更长的输出保留开头和结尾,完整文本写入一个临时文件,其路径包含在结果中。脚本的输出超过 16777216 个字符的文本和 base64 图像数据,或 `text()`、`image()` 和 `console` 调用超过 100000 次时失败;大数据改用工具写入文件。
- `timeout_ms` 是整个脚本的硬截止时间,包括等待空闲 worker 的时间。默认未设置。图像生成可能需要几分钟,因此不要给生成图像的脚本设很短的截止时间。

结果以 `Script completed` 或 `Script failed` 开头,随后是实际耗时和输出。文本项和图像项按顺序出现,各占一行。输出有多个文本项时(来自 `text()` 或 `return`),每项以一个 `==> text N/M <==` 行开始。`console` 调用紧随其后,在一个 `<console_output>` 块中每次调用一行。失败的脚本保留部分输出,后接 `Script error:` 和错误。工具调用是真实的:失败前发起的调用不会被撤销。脚本结束时仍在运行的调用被取消,未 await 的 promise 被丢弃。

<a id="globals"></a>

## 全局变量

| 全局量 | 用途 |
|---|---|
| `tools.<name>(args)` | 调用工具。见[调用工具](#call-tools)。 |
| `text(value)` | 向输出添加一个文本项。字符串按原样加入,其他值按 JSON 加入。 |
| `image(value)` | 向输出添加图像:base64 `data:` URL、`{ image_url }` 对象,或 MCP 工具和 `models.generateImages()` 返回的这类图像块 `{ type: "image", data, mimeType }`。不支持远程 URL。接受 PNG、JPEG、GIF 和 WebP。每张图像还会存到一个临时文件,结果在图像之前给出该路径。 |
| `console.log(...)` | 在其他输出之后向 `<console_output>` 块添加一行。参数用空格连接;`info`、`warn`、`error` 和 `debug` 相同。 |
| `return value` | 顶层 `return` 像 `text()` 一样加入该值。 |
| `exit()` | 成功结束脚本。 |
| `store(key, value)` / `load(key)` | 在多次 `codemode` 调用之间保留小的 JSON 值。见[存储值](#store-values)。 |
| `api(...args)` | 查找工具 API。见[查找工具](#find-tools)。 |
| `ALL_TOOLS` | 每个可调用的工具,形如 `{ name, description }`,包括提示词未列出的工具。 |
| `searchTools(query, { limit?, namespace? })` | 按相关性给可调用的工具排序(BM25,默认上限 8)。解析为 `{ name, description }[]`。 |
| `describeTool(name)` | 解析为某个工具的描述和 TypeScript 声明,或 `undefined`。 |
| `describeNamespace(name)` | 解析为某个命名空间(如一个 MCP 服务器)的 `{ name, description?, instructions?, tools }`,或 `undefined`。 |
| `models` | 列出并运行非 LLM 模型。见[模型](#models)。 |

<a id="call-tools"></a>

## 调用工具

会话可调用的每个工具都是 `tools` 的一个方法,以其标识符命名:JavaScript 标识符中无效的字符变成 `_`,因此 MCP 工具 `mcp__dev-radius__search` 是 `tools.mcp__dev_radius__search`。与某个工具只差大小写和标点的名字会调用那个工具(`tools.Bash` 就是 `tools.bash`),因为在其他框架上训练的模型会写出这样的名字。每个方法接收一个对象,内含该工具的参数。

一次调用解析成什么取决于工具:

- 有输出 schema 的工具解析为结构化值。`bash` 解析为 `{ output, truncated, full_output_path?, full_output_error?, exit_code, wall_time_seconds }`,退出码非零时也一样。它的 `output` 不限于模型看到的 2000 行或 50KB:最多容纳 1 MiB,更长的输出围绕一个省略标记保留首尾各 512 KiB,并设置 `truncated`,完整输出在 `full_output_path` 中。完整输出无法保存时(例如临时目录已满),`full_output_error` 说明原因,`output` 只含保留的尾部。
- MCP 工具解析为它们的 `CallToolResult`,包括 `isError` 和 `structuredContent`。
- `read` 解析为文件的文本;图像则解析为 `image()` 能显示的图像块 `{ type: "image", data, mimeType, note }`。`data` 是模型会看到的 base64 图像,`note` 是随它的文本,如缩放提示。
- 其他工具,如 `edit` 和 `write`,解析为它们的文本输出。

失败、被阻止或收到无效参数的调用,以携带该工具错误文本的 `Error` reject。用 `Promise.allSettled()` 保留成功调用的结果。

<a id="find-tools"></a>

## 查找工具

`codemode` 工具的描述保持不变。工具活动期间,系统提示词的 `codemode` 段落逐行列出脚本可调用的工具及其命名空间(例如一个 MCP 服务器)。暴露方式为 `deferred` 的工具(包括默认 `codemode` 暴露的 MCP 工具)不被点名,但它们的命名空间会被列出。工具还在到来中的命名空间,如仍在连接的 MCP 服务器,在它的工具都还没到位时列为 `connecting`:脚本可以用任意拼写按名调用它的工具(`tools.mcp__blender__render(...)`、`tools.MCP.Blender.Render(...)`),该调用会等待服务器,最多一分钟。点名这样命名空间的查找(`api("blender")`、`describeNamespace("blender")`)以同样方式等待;跨命名空间的搜索立即作答,并列出它还没能搜索的命名空间。Pi 在提示词开始时更新该段落,变化时把它追加到对话中。声明只在[设置](settings.md)里的 `codemode.inlineBudget`(估计 token 数,默认 0)范围内列出,`only` 模式对模型隐藏的工具除外。

脚本用 `await api(...)` 查找 API,它以紧凑的 TypeScript 作答。每个参数是以下之一:

- 一个命名空间,任意拼写(`mcp__github`、`github`、`GitHub`):它各工具的签名;若签名会超过约 6000 个字符,则给出它们的名字
- 按名的一个工具(`mcp__github__get_me`、`github.get_me`,同名至多五个工具时也可写 `get_me`):它完整的描述和签名
- `{ query, namespace?, limit? }`:最佳匹配(默认 6 个),前两个给签名,其余各一行;在小到可以完整显示的命名空间内,给出该命名空间
- `{ namespace }`:该命名空间
- 其他任何字符串:对它进行搜索

签名显示描述的第一句,还有更多内容时以 `…` 标记(搜索命中最多完整显示 600 个字符),以及最长 120 个字符的参数说明;列表中的输出显示到两层深。一次性问全部:`return await api("github", { query: "latest release" })`。`searchTools()`、`describeTool()`、`describeNamespace()` 和 `ALL_TOOLS` 照旧作答。

`codemode` 活动期间,[设置](settings.md)里的 `codemode.mode` 决定其他工具如何呈现。为 `on`(默认)时,已声明的工具保持声明,解析为值的工具的描述会说明脚本怎么调用它们、调用解析成什么;解析为其文本的工具不作说明,因为文本是默认的。为 `only` 时,它们对模型隐藏,改为列在 `codemode` 段落中,模型因此通过脚本调用它们。`codemode` 段落中的工具声明、`api()`、`describeTool()` 和 `ALL_TOOLS` 携带这些工具的提示词准则,因为系统提示词的规则只覆盖已声明的工具。

<a id="store-values"></a>

## 存储值

`store(key, value)` 在字符串 key 下保留一个 JSON 值,供之后的 `codemode` 调用使用;存 `undefined` 删除该 key。`load(key)` 返回该值或 `undefined`。只有脚本成功时写入才被保留:每个存储了值的成功脚本向会话追加一个 `codemode-store` 自定义条目,因此恢复的会话保留这些值,而每个分支只看到写在自己路径上的值。

这个存储用于小的状态,如 ID、游标或摘要。单个值的 JSON 最多 262144 个字符,所有值合计最多 1048576。不要存图像数据;用 `image()` 显示图像,它也会把它们存到临时文件。

<a id="models"></a>

## 模型

`models` 访问模型目录,并用会话的凭据运行非 LLM 模型:决策模型(类型 `"classifier"`)针对 JSON 状态、以及对部分模型来说还有图像,回答带类型的提问;图像模型生成图像。聊天模型会被列出,但不能从脚本运行。有哪些决策模型和图像模型,[决策模型](models.md)和[图像模型](models.md)有描述。

```ts
type ModelType = "chat" | "image" | "classifier";

/** A catalog entry. `provider` and `id` identify it; other fields depend on the type. */
interface ModelInfo {
  type?: ModelType;
  provider: string;
  id: string;
  name: string;
  api: string;
  input: ("text" | "image")[];
  contextWindow?: number;
  [key: string]: unknown;
}

declare const models: {
  /** Every known model of a type, optionally for one provider. */
  getModelsOfType(type: ModelType, provider?: string): Promise<ModelInfo[]>;
  /** Models of a type whose provider has working credentials. */
  getAvailableOfType(type: ModelType, provider?: string): Promise<ModelInfo[]>;
  /** One catalog entry, or undefined. */
  getModelOfType(type: ModelType, provider: string, id: string): Promise<ModelInfo | undefined>;
  /** Answer `context.questions` about `context.state`; answers are in `result.answers` by question ID. */
  classify(model: ModelInfo, context: ClassifierContext): Promise<ClassifierResult>;
  /** Generate images from `context.input` text and image blocks; show `result.output` blocks with image(). Can take minutes. */
  generateImages(model: ModelInfo, context: ImagesContext, options?: ImagesOptions): Promise<ImagesResult>;
};
```

`classify()` 和 `generateImages()` 只用 `model` 的 `provider` 和 `id`,因此 `{ provider, id }` 也可以。它们不因提供商错误抛出:检查 `stopReason` 和 `errorMessage`。每个脚本最多同时运行四个这类调用;更多调用等待空闲槽位,因此对大量项使用 `Promise.all()` 是可以的。它们的用量计入 `codemode` 工具结果,并算入会话成本。

模型 ID 在提供商之间不同,例如 `typesafe/jev-latest` 和 `openrouter/typesafe/jev-1.13`。用 `models.getAvailableOfType(type)` 找出当前凭据下可用的 ID。

### 分类

```ts
interface ClassifierContext {
  /** The data to classify. */
  state: Record<string, unknown>;
  /** Images judged together with `state`. Only models whose `input` includes "image" accept them. */
  images?: { type: "image"; data: string; mimeType: string }[];
  /** Questions by ID. One call answers all of them. */
  questions: Record<string, ClassifierQuestion>;
}

type ClassifierQuestion =
  /** Pick one label. `criteria` maps each label to what it means. */
  | { type: "choice"; instructions: string; criteria: Record<string, string> }
  /** Score on an ordered scale. `criteria` describes each level, lowest first. */
  | { type: "score"; instructions: string; criteria: string[] }
  /** Yes or no. */
  | { type: "bool"; instructions: string; criteria: { true: string; false: string } };

interface ClassifierResult {
  provider: string;
  model: string;
  /** Answers by question ID. */
  answers: Record<string, ClassifierAnswer>;
  usage?: ModelUsage;
  /** Provider-specific response ID when reported, such as OpenRouter's generation ID. */
  responseId?: string;
  stopReason: "stop" | "error" | "aborted";
  errorMessage?: string;
}

type ClassifierAnswer =
  | { type: "choice"; choice: string; probabilities: Record<string, number>; confidence: number }
  /** `score` is the expected level index, from 0 to `criteria.length - 1`. */
  | { type: "score"; score: number; confidence: number }
  /** Probability of `true`. */
  | { type: "bool"; probability: number };

/** Token counts and cost in USD, when the service reports them. */
type ModelUsage = { input: number; output: number; totalTokens: number; cost: { total: number } };
```

逐项各调用一次 `classify()`,给多个项分类。这个脚本对反馈消息排序,例如工具在脚本前面返回的消息:

```js
const jev = await models.getModelOfType("classifier", "typesafe", "jev-latest");
const results = await Promise.all(
  messages.map((message) =>
    models.classify(jev, {
      state: { message },
      questions: {
        sentiment: {
          type: "choice",
          instructions: "How does the user feel about the product?",
          criteria: { positive: "Satisfied or happy", negative: "Unhappy or frustrated", neutral: "Neither" },
        },
        urgency: {
          type: "score",
          instructions: "How urgently does this need a reply?",
          criteria: ["no reply needed", "reply this week", "reply today"],
        },
      },
    }),
  ),
);
return results.map((result, i) =>
  result.stopReason === "stop"
    ? { message: messages[i], sentiment: result.answers.sentiment.choice, urgency: result.answers.urgency.score }
    : { message: messages[i], error: result.errorMessage },
);
```

`input` 含 `"image"` 的决策模型也能判断图像。`tools.read()` 把图像文件返回为 `images` 能接受的图像块。其他决策模型在 `images` 非空时返回错误结果。

```js
const luna = await models.getModelOfType("classifier", "openai", "gpt-6-luna");
const photo = await tools.read({ path: "screenshot.png" });
const result = await models.classify(luna, {
  state: { task: "Settings page redesign" },
  images: [photo],
  questions: {
    broken: {
      type: "bool",
      instructions: "Does the screenshot show a broken layout?",
      criteria: { true: "Overlapping, cut-off, or misaligned elements", false: "Clean layout" },
    },
  },
});
```

### 生成图像

```ts
interface ImagesContext {
  /** The prompt as text blocks, plus image blocks to edit or use as references. */
  input: (TextBlock | ImageBlock)[];
}

interface ImagesOptions {
  /** Desired aspect ratio, e.g. `"1:1"`, `"16:9"`, `"4:3"`, `"9:16"`. */
  aspectRatio?: string;
  /** Desired resolution: `"1K"`, `"2K"` or `"4K"`. Pixel dimensions such as `"1024x1536"` are not supported. */
  size?: string;
}

interface ImagesResult {
  provider: string;
  model: string;
  /** Generated images, and text blocks for models that also return text. */
  output: (TextBlock | ImageBlock)[];
  usage?: ModelUsage;
  stopReason: "stop" | "error" | "aborted";
  errorMessage?: string;
}

type TextBlock = { type: "text"; text: string };
/** `data` is base64. */
type ImageBlock = { type: "image"; data: string; mimeType: string };
```

选项原样传给提供商。哪些值可用取决于模型;提供商可能用错误结果回答不支持的值。其他选项 key 会抛出。

用 `image(block)` 显示生成的图像。不要用 `text()`、`console` 或 `return` 打印 `data`:它很大,模型也无法当文本读。`image()` 还会把每张图像存到临时文件并把路径放进结果,因此后续轮次可以复制或移动该文件。

```js
// @options: {"timeout_ms": 300000}
const painter = await models.getModelOfType("image", "openrouter", "google/gemini-2.5-flash-image");
const result = await models.generateImages(painter, {
  input: [{ type: "text", text: "A red fox in the snow, watercolor" }],
});
if (result.stopReason !== "stop") return result.errorMessage;
for (const block of result.output) {
  if (block.type === "image") image(block);
  else text(block.text);
}
```

## 限制

- 脚本的 VM 有 256 MB 内存。用尽时抛出 `InternalError: out of memory`;改为过滤或聚合大数据,而不是一路累积。
- 在 Bun 上,停止脚本或到达截止时间会立即结束调用,但不轮询 QuickJS 中断处理器的内置项会在它的 worker 里继续计算直到返回。
- 一个 pi 进程在所有会话中最多同时存活两个 codemode worker;`PI_CODEMODE_MAX_WORKERS` 更改这个上限。被取消的 worker 在退出前占着槽位。达到容量时,新脚本按到达顺序等待空闲 worker。60 秒内或自身 `timeout_ms` 之前拿不到 worker 的脚本不运行就失败。
- 等待永远不会有结果的 promise(没有待处理的工具调用)的脚本立即失败,因为没有定时器。
- 脚本不能启动其他 `codemode` 脚本。