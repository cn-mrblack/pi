# 压缩参考

本参考描述自动压缩、分支总结、持久化条目和扩展钩子。用户工作流程见[会话与上下文](sessions.md)。

**源文件**([pi](https://github.com/earendil-works/pi)):

- [`packages/coding-agent/src/core/compaction/compaction.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts) - 自动压缩逻辑
- [`packages/coding-agent/src/core/compaction/branch-summarization.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/branch-summarization.ts) - 分支总结
- [`packages/coding-agent/src/core/compaction/utils.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/utils.ts) - 共享工具(文件跟踪、序列化)
- [`packages/coding-agent/src/core/session-manager.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts) - 条目类型(`CompactionEntry`、`BranchSummaryEntry`)
- [`packages/coding-agent/src/core/extensions/types.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/extensions/types.ts) - 扩展事件类型

你项目中的 TypeScript 定义,查看 `node_modules/@earendil-works/pi-coding-agent/dist/`。

## 概览

Pi 有两种总结机制:

| 机制 | 触发 | 用途 |
|-----------|---------|---------|
| 压缩 | 上下文超过阈值,或 `/compact` | 总结旧消息以释放上下文 |
| 分支总结 | `/tree` 导航 | 切换分支时保留上下文 |

两者使用密切相关的结构化格式,并累计跟踪文件操作。总结请求禁用提示词缓存写入,因为这些一次性提示词不太可能被复用。

## 压缩

### 何时触发

自动压缩在满足以下条件时触发:

```
contextTokens > contextWindow - reserveTokens
```

默认 `reserveTokens` 是 16384 token(可在 `~/.pi/agent/settings.json` 或 `<project-dir>/.pi/settings.json` 中配置)。它只决定压缩何时开始。总结请求使用模型的输出上限,必要时缩减,使输入和输出放进上下文窗口。

多轮代理运行期间,Pi 在工具结束、结果被追加之后,下一个助手回复开始之前检查规范的投影上下文。超过阈值时,Pi 在 `prepareNextTurn` 中压缩,然后在 `turn_start` 之前执行既有的引导消息补齐轮询。完成的工具批次终止了该次运行、且没有排队消息需要再一次回复时,跳过这个轮次之间的检查。Pi 在新的用户提示词之前也检查一次,并在底层运行结束后进行最后一次溢出恢复尝试。

提供商的上下文溢出错误,或过早出现的最终 `stopReason: "length"`,可以选择一次压缩并重试的恢复尝试。带工具调用的 length 回复保留其合成的失败工具结果,遵循普通的工具/队列调度器,而不是强制结束运行。

也可以用 `/compact [instructions]` 手动触发,可选的指令让总结聚焦。

### 工作方式

1. **找切点**:从最终确定的会话投影往回走,累计 token 估计值,直到达到 `keepRecentTokens`(默认 20k,可在 `~/.pi/agent/settings.json` 或 `<project-dir>/.pi/settings.json` 中配置)
2. **提取消息**:收集从上一个保留边界(或会话开始)到切点的投影消息
3. **生成总结**:调用 LLM 用结构化格式总结;存在上一次总结时,把它作为迭代上下文传入
4. **追加条目**:保存带总结和 `firstKeptEntryId` 的 `CompactionEntry`
5. **重建上下文**:会话为下一个请求重建上下文,使用总结加上从 `firstKeptEntryId` 起的消息

```
Before compaction:

  entry:  0     1     2     3      4     5     6      7      8     9
        ┌─────┬─────┬─────┬──────┬─────┬─────┬──────┬──────┬─────┬─────┐
        │ hdr │ usr │ ass │ tool │ usr │ ass │ tool │ tool │ ass │ tool│
        └─────┴─────┴─────┴──────┴─────┴─────┴──────┴──────┴─────┴─────┘
                └────────┬───────┘ └──────────────┬──────────────┘
               messagesToSummarize            kept messages
                                   ↑
                          firstKeptEntryId (entry 4)

After compaction (new entry appended):

  entry:  0     1     2     3      4     5     6      7      8     9     10
        ┌─────┬─────┬─────┬──────┬─────┬─────┬──────┬──────┬─────┬─────┬─────┐
        │ hdr │ usr │ ass │ tool │ usr │ ass │ tool │ tool │ ass │ tool│ cmp │
        └─────┴─────┴─────┴──────┴─────┴─────┴──────┴──────┴─────┴─────┴─────┘
               └──────────┬──────┘ └──────────────────────┬───────────────────┘
                 not sent to LLM                    sent to LLM
                                                         ↑
                                              starts from firstKeptEntryId

What the LLM sees:

  ┌────────┬─────────┬─────┬─────┬──────┬──────┬─────┬──────┐
  │ system │ summary │ usr │ ass │ tool │ tool │ ass │ tool │
  └────────┴─────────┴─────┴─────┴──────┴──────┴─────┴──────┘
       ↑         ↑      └─────────────────┬────────────────┘
    prompt   from cmp          messages from firstKeptEntryId
```

重复压缩时,被总结的区间从上一次压缩的保留边界(`firstKeptEntryId`)开始,而不是从压缩条目本身开始;该保留条目在路径上找不到时,回退到上一次压缩之后的那个条目。不保留任何条目的压缩把自己的 ID 记为 `firstKeptEntryId`,再次压缩从那之后开始。这样也把先前压缩中存活下来的消息纳入下一次总结。Pi 还在写入新的 `CompactionEntry` 之前,从重建并经过 context_edit 的会话投影重新计算 `tokensBefore`,因此 token 数反映被替换的实际压缩前上下文。被省略的原始条目仍然存着,但不影响切点选择、总结、检查点或 token 估计。

### 溢出和 length 恢复的顺序

恢复保留既有的生命周期和队列顺序。已完成的尝试仍对 `turn_end` 和 `agent_end` 可见;运行后的恢复在开始新的重试之前修复持久化的模型上下文:

```text
persist final assistant response
→ extension/public turn_end
→ extension/public agent_end
→ append context_edit omissions for the selected attempt
→ for overflow/length: run session_before_compact and append compaction on success
→ start the retry as a fresh run
```

恢复用的压缩失败或被取消时,Pi 保留省略编辑,不追加压缩,也不调度内部重试。已排队的工作仍由普通的引导消息和跟进规则决定。`agent_before_settle` 看到恢复处理之后已修复的投影。原始对话记录历史、导出、计费总量和历史搜索扩展仍能检查被省略的尝试。

### 拆分 user-message 区间

一个 user-message 区间以一条用户消息开始,包含直到下一条用户消息的所有轮次。通常压缩在 user-message 边界处切分。

一个 user-message 区间超过 `keepRecentTokens` 时,切点落在该区间内的某条助手消息上。这就是拆分的 user-message 区间:

```
Split user-message span (one span exceeds budget):

  entry:  0     1     2      3     4      5      6     7      8
        ┌─────┬─────┬─────┬──────┬─────┬─────┬──────┬──────┬─────┬──────┐
        │ hdr │ usr │ ass │ tool │ ass │ tool │ tool │ ass │ tool │
        └─────┴─────┴─────┴──────┴─────┴─────┴──────┴──────┴─────┴──────┘
                ↑                                     ↑
         turnStartIndex = 1                  firstKeptEntryId = 7
                │                                     │
                └──── turnPrefixMessages (1-6) ───────┘
                                                      └── kept (7-8)

  isSplitTurn = true
  messagesToSummarize = []  (no earlier user-message spans)
  turnPrefixMessages = [usr, ass, tool, ass, tool, tool]
```

对拆分的 user-message 区间,Pi 生成两个总结并合并它们:

1. **历史总结**:之前的上下文(如有)
2. **user-message 区间前缀总结**:被拆分 user-message 区间的较早部分

### 切点规则

有效的切点是:

- 用户消息
- 助手消息
- BashExecution 消息
- 自定义消息(custom_message、branch_summary)

绝不在工具结果处切分(它们必须与其工具调用在一起)。

准备阶段只在下列情况下把保留边界推进到上下文不可见的后缀:该后缀包含一个被省略的助手尝试,且没有未被省略的产生上下文的条目。恢复用的 `context_edit` 省略满足这条规则;本质上上下文不可见的元数据可以与它们共存。仅有元数据、以及新追加的自定义消息都不移动切点。影响候选输入或被总结前缀的替换编辑同样阻止推进,因为被省略的助手回答的是编辑前的输入;最终会被省略的后缀条目的替换仍然安全。这样超预算的恢复输入可以被总结,同时保留让被放弃尝试保持省略的编辑,而记账不会改变新的模型输入是否原样保留。

### CompactionEntry 结构

定义在 [`session-manager.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts) 中:

```typescript
interface CompactionEntry<T = unknown> {
  type: "compaction";
  id: string;
  parentId: string | null;
  timestamp: string;
  summary: string;
  firstKeptEntryId: string;
  tokensBefore: number;
  usage?: Usage;       // LLM usage that generated the summary
  fromHook?: boolean;  // true if provided by extension (legacy field name)
  details?: T;         // implementation-specific data
}

// Default compaction uses this for details (from compaction.ts):
interface CompactionDetails {
  readFiles: string[];
  modifiedFiles: string[];
}
```

扩展可以在 `details` 中存任何可 JSON 序列化的数据。默认压缩跟踪文件操作,但自定义的扩展实现可以用自己的结构。生成的和扩展提供的总结在可用时存它们的 LLM `usage`,因此会话总量包含总结工作。

实现见 [`prepareCompaction()`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts) 和 [`compact()`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/compaction.ts)。需要直接的编程式总结时,`generateSummary()` 返回总结文本,`generateSummaryWithUsage()` 返回 `{ text, usage }`。

## 分支总结

### 何时触发

用 `/tree` 导航到不同分支时,Pi 提议总结你要离开的工作。这会把左侧分支的上下文注入新分支。

### 工作方式

1. **找共同祖先**:旧位置和新位置共享的最深节点
2. **收集条目**:从旧叶子走回共同祖先
3. **按预算准备**:包含直到 token 预算的消息(最新的优先)
4. **生成总结**:用结构化格式调用 LLM
5. **追加条目**:在导航点保存 `BranchSummaryEntry`

```
Tree before navigation:

         ┌─ B ─ C ─ D (old leaf, being abandoned)
    A ───┤
         └─ E ─ F (target)

Common ancestor: A
Entries to summarize: B, C, D

After navigation with summary:

         ┌─ B ─ C ─ D
    A ───┤
         └─ E ─ F ─ [summary of B,C,D] (new leaf)
```

### 累计文件跟踪

默认压缩和分支总结累计跟踪文件。两者都从被总结消息中的工具调用提取文件操作。压缩还带上上一次 Pi 生成的压缩的文件列表;分支总结带上它所总结的条目中,Pi 生成分支总结的文件列表。

因此文件跟踪在多次默认压缩和嵌套的默认分支总结之间累积。Pi 不会自动带上来 `fromHook` 字段为 `true` 的、扩展生成的总结中的文件列表;扩展自己管理它们的 `details` 格式。

### BranchSummaryEntry 结构

定义在 [`session-manager.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts) 中:

```typescript
interface BranchSummaryEntry<T = unknown> {
  type: "branch_summary";
  id: string;
  parentId: string | null;
  timestamp: string;
  summary: string;
  fromId: string;      // Entry we navigated from
  usage?: Usage;       // LLM usage that generated the summary
  fromHook?: boolean;  // true if provided by extension (legacy field name)
  details?: T;         // implementation-specific data
}

// Default branch summarization uses this for details (from branch-summarization.ts):
interface BranchSummaryDetails {
  readFiles: string[];
  modifiedFiles: string[];
}
```

与压缩相同,扩展可以在 `details` 中存自定义数据。

实现见 [`collectEntriesForBranchSummary()`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/branch-summarization.ts)、[`prepareBranchEntries()`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/branch-summarization.ts) 和 [`generateBranchSummary()`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/branch-summarization.ts)。

## 总结格式

两种格式都包含 Goal、Constraints & Preferences、Progress、Key Decisions 和 Next Steps。压缩总结还包含 Critical Context。分支总结在 Next Steps 之后结束。相关时,Pi 把文件列表追加到任一格式上。

压缩总结使用这个格式:

```markdown
## Goal
[What the user is trying to accomplish]

## Constraints & Preferences
- [Requirements mentioned by user]

## Progress
### Done
- [x] [Completed tasks]

### In Progress
- [ ] [Current work]

### Blocked
- [Issues, if any]

## Key Decisions
- **[Decision]**: [Rationale]

## Next Steps
1. [What should happen next]

## Critical Context
- [Data needed to continue]

<read-files>
path/to/file1.ts
path/to/file2.ts
</read-files>

<modified-files>
path/to/changed.ts
</modified-files>
```

### 消息序列化

总结之前,消息通过 [`serializeConversation()`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/compaction/utils.ts) 序列化为文本:

```
[User]: What they said
[Assistant]: Response text
[Assistant tool calls]: read(path="foo.ts"); edit(path="bar.ts", ...)
[Tool result]: Output from tool
```

这防止模型把它当作要继续的对话。

思考块被省略。提供商返回的是对真实推理的总结,而重放的思考往往不属于模型的实时上下文,因此包含它可能让总结请求比它所总结的上下文还大。

工具结果在序列化时被截断到 2000 个字符。超过该上限的内容替换为一个说明截断了多少字符的标记。这让总结请求保持在合理的 token 预算内,因为工具结果(尤其是 `read` 和 `bash` 的)通常是上下文大小的最大来源。

## 通过扩展自定义总结

扩展可以拦截并自定义压缩和分支总结。事件类型定义见 [`extensions/types.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/extensions/types.ts)。

### session_before_compact

在自动压缩或 `/compact` 之前触发。可以取消,或提供自定义总结。见类型文件中的 `SessionBeforeCompactEvent` 和 `CompactionPreparation`。

```typescript
pi.on("session_before_compact", async (event, ctx) => {
  const { preparation, branchEntries, customInstructions, reason, willRetry, signal } = event;

  // preparation.messagesToSummarize - messages to summarize
  // preparation.turnPrefixMessages - user-message-span prefix (if isSplitTurn)
  // preparation.previousSummary - previous compaction summary
  // preparation.fileOps - extracted file operations
  // preparation.tokensBefore - context tokens before compaction
  // preparation.firstKeptEntryId - where kept messages start
  // preparation.settings - effective settings after applying model overrides

  // branchEntries - all entries on current branch (for custom state)
  // reason - "manual" (/compact), "threshold", or "overflow"
  // willRetry - whether the aborted turn is retried after compaction (overflow recovery)
  // signal - AbortSignal (pass to LLM calls)

  // Cancel:
  return { cancel: true };

  // Custom summary:
  return {
    compaction: {
      summary: "Your summary...",
      firstKeptEntryId: preparation.firstKeptEntryId,
      tokensBefore: preparation.tokensBefore,
      // usage: summaryResponse.usage, // Optional; included in session totals
      details: { /* custom data */ },
    }
  };
});
```

#### 把消息转换为文本

要用自己的模型生成总结,用 `serializeConversation` 把消息转换为文本:

```typescript
import { convertToLlm, serializeConversation } from "@earendil-works/pi-coding-agent";

pi.on("session_before_compact", async (event, ctx) => {
  const { preparation } = event;
  
  // Convert AgentMessage[] to Message[], then serialize to text
  const conversationText = serializeConversation(
    convertToLlm(preparation.messagesToSummarize)
  );
  // Returns:
  // [User]: message text
  // [Assistant]: response text
  // [Assistant tool calls]: read(path="..."); bash(command="...")
  // [Tool result]: output text

  // Now send to your model for summarization
  const { summary, usage } = await myModel.summarize(conversationText);
  
  return {
    compaction: {
      summary,
      firstKeptEntryId: preparation.firstKeptEntryId,
      tokensBefore: preparation.tokensBefore,
      usage,
    }
  };
});
```

使用不同模型的完整示例见 [custom-compaction.ts](../../examples/extensions/custom-compaction.ts)。

### session_compact_failed

手动或自动压缩失败或被中止时触发。对需要把 `session_before_compact` 的尝试与最终结果配对的遥测扩展很有用。

```typescript
pi.on("session_compact_failed", async (event, ctx) => {
  const { reason, errorMessage, aborted, willRetry, fromExtension } = event;
  // reason - "manual" (/compact), "threshold", or "overflow"
  // errorMessage - present for non-abort failures
  // aborted - true for canceled/aborted compactions
  // willRetry - whether the aborted turn would have retried after compaction
  // fromExtension - whether extension-provided compaction content was being used
});
```

### session_before_tree

在 `/tree` 导航之前触发。无论用户是否选择总结都会触发。可以取消导航,或提供自定义总结。

```typescript
pi.on("session_before_tree", async (event, ctx) => {
  const { preparation, signal } = event;

  // preparation.targetId - where we're navigating to
  // preparation.oldLeafId - current position (being abandoned)
  // preparation.commonAncestorId - shared ancestor
  // preparation.entriesToSummarize - entries that would be summarized
  // preparation.userWantsSummary - whether user chose to summarize

  // Cancel navigation entirely:
  return { cancel: true };

  // Provide custom summary (only used if userWantsSummary is true):
  if (preparation.userWantsSummary) {
    return {
      summary: {
        summary: "Your summary...",
        // usage: summaryResponse.usage, // Optional; included in session totals
        details: { /* custom data */ },
      }
    };
  }
});
```

见类型文件中的 `SessionBeforeTreeEvent` 和 `TreePreparation`。

## 设置

在 `~/.pi/agent/settings.json` 或 `<project-dir>/.pi/settings.json` 中配置压缩:

```json
{
  "compaction": {
    "enabled": true,
    "reserveTokens": 16384,
    "keepRecentTokens": 20000
  }
}
```

| 设置 | 默认值 | 说明 |
|---------|---------|-------------|
| `enabled` | `true` | 启用自动压缩 |
| `reserveTokens` | `16384` | 自动压缩开始前的空闲上下文 token 数 |
| `keepRecentTokens` | `20000` | 保留的近期 token 数(不被总结) |

用 `"enabled": false` 关闭自动压缩。仍可以用 `/compact` 手动压缩。

### 按模型覆盖

用 `compaction.modelOverrides` 为不同模型调整 token 预算:

```json
{
  "compaction": {
    "reserveTokens": 16384,
    "keepRecentTokens": 20000,
    "modelOverrides": {
      "some-provider/big-model": {
        "reserveTokens": 400000
      }
    }
  }
}
```

对 1M 上下文窗口的模型,这个覆盖在超过 600K token 时触发压缩,并保留普通的 20000 近期 token。其他模型沿用普通的 16384 token 预留。

key 是精确的、大小写敏感的 `provider/modelId` 值,包括模型 ID 中的斜杠。每个 `reserveTokens` 和 `keepRecentTokens` 值独立回退:模型覆盖 → 普通设置 → 内置默认值。值必须是非负的安全整数。匹配的模型覆盖中的无效值在读取时产生错误;只有省略的字段才回退到普通设置。模型覆盖条目必须是对象。无效的普通 token 设置在读取时产生错误,即使活动模型的覆盖有效。只有省略的普通值使用内置默认值。`enabled` 仍是全局的,不按模型区分。

这些解析后的值用于手动压缩、所有自动阈值检查、溢出恢复,以及扩展可见的 `preparation.settings`。切换模型影响之后的检查和压缩,而不改变普通设置。已在进行中的压缩使用该次操作捕获的模型和设置。分支总结的设置不受影响。

覆盖在全局和项目设置中都有效。文件在查找前递归合并,因此全局的按模型值胜过项目级回退;项目要改动它必须覆盖该模型的条目。细节见[设置](settings.md)。