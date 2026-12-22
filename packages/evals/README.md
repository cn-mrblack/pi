# Pi evals

[English](README.en.md) | [简体中文](README.md)

Pi 编码代理的行为评测(behavioral eval),用 `vitest-evals` 构建。

## 文件约定

评测定义平铺在 `evals/` 下:

- `*.docs.eval.ts` 是文档增益(documentation-lift)评测。`eval:docs` 在互相隔离的 `without_docs` 和 `with_docs` 容器里各运行一个用例,并报告增益。
- 其他 `*.eval.ts` 文件是宿主评测(host eval)。`eval:host` 运行冒烟套件;`eval:audit` 运行文档审计。它们是普通的 vitest-evals 套件,不是成对比较。

运行器代码在 `src/`:

- `cli.ts` 统筹一次比较
- `docker.ts` 构建两个镜像、发现用例,并运行一个隔离的臂(arm)
- `plan.ts` 把用例展开成 `(case, variant, repetition)` 任务
- `report.ts` 读取 Vitest JSON,给臂配对,并计算增益
- `harness.ts` 是 vitest-evals 适配器

评测套件及其 fixture 在 `evals/` 下。镜像构建文件在 `docker/`。

## 运行评测

宿主冒烟评测、按需的文档审计和文档增益评测需要 `PI_PROVIDER` 和 `PI_MODEL`。

```bash
PI_PROVIDER=openai-codex PI_MODEL=gpt-5.6-sol npm run eval -w packages/evals
```

这会先运行宿主冒烟评测,再运行文档比较。文档审计保持显式触发,因为它会扫描每一个文档页面。`--` 之后的额外 CLI 参数只传给 `eval:docs`。

只跑宿主冒烟:

```bash
PI_PROVIDER=openai-codex PI_MODEL=gpt-5.6-sol npm run eval:host -w packages/evals
```

文档审计:

```bash
PI_PROVIDER=openai-codex PI_MODEL=gpt-5.6-sol \
  npm run eval:audit -w packages/evals
```

## 比较工具配置

`evals/codemode-tools.eval.ts` 用两种工具组合(loadout)运行同一个任务:带 `api()` 的 codemode,和 `tool_search`。这个任务需要的信息超出每个工具第一句话给出的内容(发票是分页的,账号用 slug 寻址,金额是整数美分),十一个命名空间的工具与任务无关。两种组合拿到相同的工具和一份命名空间列表。第三种变体把分页和 slug 约定写进参数的描述,而不是工具的描述。每次运行报告正确性和会话用量;从 Vitest 的 JSON 报告中读取:

```bash
PI_PROVIDER=anthropic PI_MODEL=claude-opus-5-5 npx vitest run --config vitest.evals.config.ts --project host \
  evals/codemode-tools.eval.ts --reporter=json --outputFile=/tmp/loadouts.json
```

## 运行文档比较

从仓库根目录:

```bash
npm run eval:docs -w packages/evals -- \
  --provider openai-codex \
  --model gpt-5.6-sol
```

`PI_PROVIDER` 和 `PI_MODEL` 提供相同的默认值。两个值都必填。

默认每个变体运行一次。测量稳定性时显式增加重复次数:

```bash
npm run eval:docs -w packages/evals -- \
  evals/extensions.docs.eval.ts \
  --runs-per-variant 5
```

`PI_EVAL_RUNS_PER_VARIANT=5` 等价。Vitest 过滤器在发现阶段应用:

```bash
npm run eval:docs -w packages/evals -- -t "adds the model"
```

运行器:

1. 为 Docker 构建临时挂载仓库,用仓库的消费者安装机制打包当前 workspace 包,然后从暂存的运行时分别创建 `without_docs` 和 `with_docs` 镜像。
2. 在两个镜像里发现选中的用例,并要求两边的队列一致。
3. 在执行前为每个 `(case, variant, model, runNumber)` 臂做好计划。
4. 每个臂在全新容器里运行。失败或缺失的臂会被记录,计划的队列继续。
5. 报告存在时,通过 `@vitest-evals/core/node` 读取原生 Vitest JSON。
6. 把精确对应的臂配对并写出比较报告。被阻塞的配对不给出总体增益;进程以非零码退出。

重复顺序按运行号交替,以减少顺序偏差。

## 文档变体

`without_docs` 去掉编码代理的 `README.md`、`CHANGELOG.md`、`docs/` 和 `examples/`,再从默认系统提示词中删去 Pi 的文档路由段落。

`with_docs` 包含这些文件,使用未改动的默认提示词。

两种变体安装相同的本地 workspace tarball。已有的 npm overrides 确保编码代理内部的 Pi 依赖也来自当前仓库而不是 registry。内部依赖包里的文档和源文件对称地移除,使它们不能充当替代指令。启动时校验镜像允许列表,并验证已安装的编码代理包从 `dist/` 解析。评测定义、评测器辅助代码、fixture 和 Vitest 配置归 root 所有,在 harness 永久降权到非特权 UID 之后不可读。每次运行得到新的 home、agent 目录、workspace、会话目录和容器文件系统。

文档评测默认只允许 `read`、`write`、`edit`、`grep`、`find` 和 `ls`。它们不暴露 shell 或网页搜索工具。提供商流量仍需要容器网络访问,所以单靠 Docker 不能证明 agent 写出的任意代码从不使用网络。

## 结果

每次调用创建一个被忽略的 `.eval/<timestamp>_<id>/` 目录,包含:

- `protocol.json`:模型、镜像 ID、用例、任务和协议摘要。
- `expected-runs.json`:完整的计划队列。
- `observations.jsonl`:规范化的结果和遥测。
- `tasks/*/vitest.json`:每个隔离臂的原生 JSON。
- `<variant>/sessions/*/session.jsonl`:原生 Pi 会话。
- `report.json` 和 `report.txt`:成对比较。

只有两臂各产出恰好一个分数时,配对才计入通过率增益。缺失、重复、跳过、待定、未评分或出错的臂会阻塞该配对。评测集中任何一对被阻塞,总体通过率就不给出。缺失的遥测保持不可用,而不是当作零。

报告会标出无增益、负差值、饱和的对照组或实验组,以及观察到的不稳定性。一次重复不能确立稳定性。

产物可能包含提示词、响应、生成的代码和工具输出。

## 写一个评测

用一个普通的 `describeEval(...)` 套件,每个用例一次显式 `run(...)` 调用:

```ts
import { describeEval, StructuredOutputJudge } from "vitest-evals";
import { createPiDocumentationEvalHarness } from "../src/harness.ts";

const harness = createPiDocumentationEvalHarness();
const judge = StructuredOutputJudge({ expected: { ok: true }, match: "strict", allowExtras: false });

describeEval("Target workflow", { harness, judges: [judge], judgeThreshold: null }, (it) => {
  it("completes the task", async ({ run }) => {
    await run("Complete the target task.");
  });
});
```

外层运行器负责变体、重复、隔离、身份、持久化和报告。评测文件只应包含场景设置、模型任务和确定性评分。

比较性评分用 `judgeThreshold: null`。低分是数据,不是基础设施故障。Vitest 断言留给套件不变量被破坏的情况。
