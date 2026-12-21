# 会话格式

会话以 JSONL(JSON Lines)文件存储。每行是一个带 `type` 字段的 JSON 对象。会话条目通过 `id`/`parentId` 字段构成树结构,因此可以就地分叉而不必创建新文件。

编程式的创建、持久化和树导航见 [`SessionManager` API](sdk.md)。

## 文件位置

```
~/.pi/agent/sessions/--<path>--/<timestamp>_<session-id>.jsonl
```

默认情况下 `<session-id>` 是一个 UUID。调用方可以通过 SDK 或 `--session-id` 提供自定义 ID。对于 `<path>`,Pi 移除开头的路径分隔符,并把 `/`、`\\` 和 `:` 替换为 `-`。

## 删除会话

删除 `~/.pi/agent/sessions/` 下的 `.jsonl` 文件即可移除会话。

Pi 也支持在 `/resume` 中交互式删除(选中一个会话按 `Ctrl+D`,然后确认)。可用时,pi 使用 `trash` 命令行工具避免永久删除。

## 会话版本

会话在头部有一个版本字段:

- **版本 1**:线性条目序列(旧式,加载时自动迁移)
- **版本 2**:`id`/`parentId` 链接的树结构
- **版本 3**:`hookMessage` 角色改名为 `custom`(扩展统一)

已存在的会话在加载时自动迁移到当前版本(v3)。

## 源文件

GitHub 上的源码([pi](https://github.com/earendil-works/pi)):

- [`packages/coding-agent/src/core/session-manager.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts) - 会话条目类型和 SessionManager
- [消息类型](message-types.md) - 共享的消息和内容块参考
- [`packages/coding-agent/src/core/messages.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/messages.ts) - 扩展的消息类型
- [`packages/ai/src/types.ts`](https://github.com/earendil-works/pi/blob/main/packages/ai/src/types.ts) - 基础消息和内容块类型
- [`packages/agent/src/types.ts`](https://github.com/earendil-works/pi/blob/main/packages/agent/src/types.ts) - 可扩展的 `AgentMessage` 联合

你项目中的 TypeScript 定义,查看 `node_modules/@earendil-works/pi-coding-agent/dist/` 和 `node_modules/@earendil-works/pi-ai/dist/`。

## 消息

一个 `message` 条目存储一个 [`AgentMessage`](message-types.md)。消息内容块、角色、用量和消息时间戳在[消息类型](message-types.md)中定义。

会话条目时间戳是 ISO 8601 字符串。嵌套的消息时间戳是以毫秒为单位的 Unix 时间戳。

## 条目基础

除 `SessionHeader` 外的所有条目都扩展 `SessionEntryBase`:

```typescript
interface SessionEntryBase {
  type: string;
  id: string;           // Usually an 8-char hex ID; may fall back to a full UUID
  parentId: string | null;  // Parent entry ID (null for a root entry)
  timestamp: string;    // ISO timestamp
}
```

## 条目类型

### SessionHeader

文件的第一行。只有元数据,不属于树(没有 `id`/`parentId`)。

```json
{"type":"session","version":3,"id":"uuid","timestamp":"2024-12-03T14:00:00.000Z","cwd":"/path/to/project"}
```

有父会话的会话(通过 `/fork`、`/clone` 或 `newSession({ parentSession })` 创建):

```json
{"type":"session","version":3,"id":"uuid","timestamp":"2024-12-03T14:00:00.000Z","cwd":"/path/to/project","parentSession":"/path/to/original/session.jsonl"}
```

### SessionMessageEntry

对话中的一条消息。`message` 字段包含一个 `AgentMessage`。系统消息承载提示词和工具装载:会话的第一个请求持久化一条带每个提示段落和工具声明的系统消息,之后的变化以系统消息持久化,按名修补 `sections`(值为 `null` 表示移除一个),并列出 `toolsAdded`/`toolsRemoved`。按顺序重放它们得到当前的提示词和工具;没有单独的提示状态条目。

```json
{"type":"message","id":"a0b1c2d3","parentId":null,"timestamp":"2024-12-03T14:00:00.000Z","message":{"role":"system","content":"","sections":{"preamble":"You are an expert coding assistant...","tools":"<tools>\n- read: ...\n</tools>","cwd":"/project"},"toolsAdded":[{"name":"read","description":"...","parameters":{}}],"timestamp":1733234400000}}
{"type":"message","id":"d4e5f6g7","parentId":"c3d4e5f6","timestamp":"2024-12-03T14:04:00.000Z","message":{"role":"system","content":"","sections":{"skills":"<skills>...</skills>"},"toolsRemoved":[{"name":"write"}],"timestamp":1733234640000}}
```

在系统消息出现之前创建的会话没有开头的系统消息;第一个请求把当前提示词声明为后面的系统消息,重放方式相同。

```json
{"type":"message","id":"a1b2c3d4","parentId":"prev1234","timestamp":"2024-12-03T14:00:01.000Z","message":{"role":"user","content":"Hello","timestamp":1733234401000}}
{"type":"message","id":"b2c3d4e5","parentId":"a1b2c3d4","timestamp":"2024-12-03T14:00:02.000Z","message":{"role":"assistant","content":[{"type":"text","text":"Hi!"}],"api":"anthropic-messages","provider":"anthropic","model":"claude-sonnet-4-5","usage":{...},"stopReason":"stop","timestamp":1733234402000}}
{"type":"message","id":"c3d4e5f6","parentId":"b2c3d4e5","timestamp":"2024-12-03T14:00:03.000Z","message":{"role":"toolResult","toolCallId":"call_123","toolName":"bash","content":[{"type":"text","text":"output"}],"isError":false,"timestamp":1733234403000}}
```

助手消息记录产生它们的模型。较新的消息还记录 `thinkingLevel`,即该次回复请求的 Pi 思考等级。

### ModelChangeEntry

用户在会话中途切换模型时输出。最新的条目就是选中的模型,它可能是[虚拟模型](virtual-models.md);此时助手消息记录作答的物理模型。

```json
{"type":"model_change","id":"d4e5f6g7","parentId":"c3d4e5f6","timestamp":"2024-12-03T14:05:00.000Z","provider":"openai","modelId":"gpt-4o"}
```

### ThinkingLevelChangeEntry

用户更改思考/推理等级时输出。

```json
{"type":"thinking_level_change","id":"e5f6g7h8","parentId":"d4e5f6g7","timestamp":"2024-12-03T14:06:00.000Z","thinkingLevel":"high"}
```

### UsageEntry

记录归属于模型、但不属于助手消息也不参与 LLM 上下文的用量。`kind` 是标识该操作的任意字符串;例如缓存预热用 `"cache_warm"`。扩展用 [`pi.appendUsage()`](extensions.md) 写用量条目。

```json
{"type":"usage","id":"f6g7h8i9","parentId":"e5f6g7h8","timestamp":"2024-12-03T14:08:00.000Z","kind":"cache_warm","provider":"anthropic","model":"claude-sonnet-4-5","usage":{"input":0,"output":0,"cacheRead":50000,"cacheWrite":0,"totalTokens":50000,"cost":{"input":0,"output":0,"cacheRead":0.015,"cacheWrite":0,"total":0.015}}}
```

用量条目计入会话的 token 和成本总量。Pi 在对话树中隐藏它们。消费方应把未知的 `kind` 值当作正常用量,而不是拒绝它们。

### CompactionEntry

上下文被压缩时创建。存储更早消息的摘要,以及一个完整的系统提示词/工具检查点。

```json
{"type":"compaction","id":"f6g7h8i9","parentId":"e5f6g7h8","timestamp":"2024-12-03T14:10:00.000Z","summary":"User discussed X, Y, Z...","firstKeptEntryId":"c3d4e5f6","tokensBefore":50000,"systemMessage":{"role":"system","content":"You are a coding assistant.","toolsAdded":[],"timestamp":1733235000000}}
```

`firstKeptEntryId` 是必需的。它标识压缩条目之前保留的第一个条目。重建上下文时,Pi 用压缩总结替换更早的已总结条目,并保留从该条目开始的范围。不保留任何条目的压缩把自己的 ID 存在这个字段中,因此没有前置条目被保留。

可选字段:

- `systemMessage`:压缩边界处重放的提示段落和工具声明;它成为压缩后上下文的开头系统消息,保留条目中的系统消息为它让位而被丢弃。较旧的会话条目上缺席。
- `usage`:生成总结的 LLM 用量;计入会话 token 和成本总量
- `details`:实现专属的数据(例如默认实现的 `{ readFiles: string[], modifiedFiles: string[] }`,或扩展的自定义数据)
- `fromHook`:`true` 表示由扩展生成,`false`/`undefined` 表示由 pi 生成(旧式字段名)

### ContextEditEntry

对某个更早的产生上下文的条目的仅追加式编辑。它只改变之后的模型上下文;目标条目及其元数据在原始历史、UI、导出和会话统计中保持不变。

```json
{"type":"context_edit","id":"g6h7i8j9","parentId":"f6g7h8i9","timestamp":"2024-12-03T14:11:00.000Z","targetId":"c3d4e5f6","replacement":null}
```

目标可以是 user、assistant、tool-result 或 custom-message 条目。`replacement: null` 把目标从模型上下文中省略。非空的 `replacement` 只替换目标消息的内容。assistant 和 tool-result 条目的字符串替换会被归一化为一个文本块,因为这些角色要求内容数组。多次编辑指向同一条目时,活动分支上最新的编辑胜出。编辑是相对分支的:导航到该编辑之前的位置会重新显示目标的原始贡献。

### BranchSummaryEntry

通过 `/tree` 切换分支时创建,带 LLM 生成的、对左侧分支到共同祖先为止的摘要。捕获被放弃路径上的上下文。

```json
{"type":"branch_summary","id":"g7h8i9j0","parentId":"a1b2c3d4","timestamp":"2024-12-03T14:15:00.000Z","fromId":"f6g7h8i9","summary":"Branch explored approach A..."}
```

`parentId` 是新分支继续所在的条目。`fromId` 是其被放弃路径已被总结的前一个叶子。

可选字段:

- `usage`:生成总结的 LLM 用量;计入会话 token 和成本总量
- `details`:文件跟踪数据(默认实现的 `{ readFiles: string[], modifiedFiles: string[] }`),或扩展的自定义数据
- `fromHook`:`true` 表示由扩展生成,`false`/`undefined` 表示由 pi 生成(旧式字段名)

### CustomEntry

扩展状态持久化。**不**参与 LLM 上下文。

```json
{"type":"custom","id":"h8i9j0k1","parentId":"g7h8i9j0","timestamp":"2024-12-03T14:20:00.000Z","customType":"my-extension","data":{"count":42}}
```

用 `customType` 在重载后识别你的扩展的条目。交互模式可以通过 `pi.registerEntryRenderer(customType, renderer)` 渲染自定义条目,但它们仍不参与 LLM 上下文。

Pi 把[虚拟模型](virtual-models.md)的路由状态存为 `customType` 是 `pi.virtual-model-state`、`data` 是 `{ provider, modelId, state }` 的自定义条目。

### CustomMessageEntry

扩展注入的、**确实**参与 LLM 上下文的消息。

```json
{"type":"custom_message","id":"i9j0k1l2","parentId":"h8i9j0k1","timestamp":"2024-12-03T14:25:00.000Z","customType":"my-extension","content":"Injected context...","display":true}
```

字段:

- `content`:字符串或 `(TextContent | ImageContent)[]`(与 UserMessage 相同)
- `display`:`true` = 在 TUI 中以独特样式显示,`false` = 隐藏
- `details`:可选的扩展专属元数据(不发给 LLM)

### LabelEntry

用户在某个条目上定义的书签/标记。

```json
{"type":"label","id":"j0k1l2m3","parentId":"i9j0k1l2","timestamp":"2024-12-03T14:30:00.000Z","targetId":"a1b2c3d4","label":"checkpoint-1"}
```

把 `label` 设为 `undefined` 清除标签。

### SessionInfoEntry

会话元数据(例如用户定义的显示名)。通过 `/name`、`--name` / `-n`,或扩展中的 `pi.setSessionName()` 设置。

```json
{"type":"session_info","id":"k1l2m3n4","parentId":"j0k1l2m3","timestamp":"2024-12-03T14:35:00.000Z","name":"Refactor auth module"}
```

设置之后,会话选择器(`/resume`)显示会话名而不是第一条消息。

## 树结构

条目通常构成一棵树,但导航 API 可以创建多个根:

- 根条目的 `parentId` 为 `null`;第一个条目起初就是根
- 每个非根条目通过 `parentId` 指向它的父条目
- 分叉从更早的条目创建新的子条目
- "叶子"是树中的当前位置
- 调用 `resetLeaf()` 或 `branchWithSummary(null, ...)` 允许之后的条目成为另一个根

```
[user msg] ─── [assistant] ─── [user msg] ─── [assistant] ─┬─ [user msg] ← current leaf
                                                            │
                                                            └─ [branch_summary] ─── [user msg] ← alternate branch
```

## 构建上下文

`buildContextEntries()` 从当前叶子走到根,产生活动的条目列表,同时遵循压缩:

1. 收集路径上的所有条目
2. 路径上有一个或多个 `CompactionEntry` 时,使用最新的一个:
   - 先包含该压缩条目
   - 包含从 `firstKeptEntryId` 到(不含)压缩条目之间的非系统条目
   - 包含压缩条目之后的条目
3. 在选定范围内保留非消息条目,以便交互模式渲染它们

`buildSessionProjection()` 随后为每个选定的目标应用最新的 `context_edit`。它返回模型可见的消息及其源条目。被省略的目标不产生消息;替换只改变内容,保留源条目的角色和元数据。原始的选定条目不被修改。

`buildSessionContext()` 在该投影之上构建给 LLM 的消息列表:

1. 从完整路径提取当前的模型和思考等级设置
2. 把选定的条目转换为消息:
   - `message` -> 存储的 `AgentMessage`
   - `compaction` -> 完整的系统检查点,随后是 `compactionSummary`
   - `branch_summary` -> `branchSummary`
   - `custom_message` -> `CustomMessage`
   - `context_edit` -> 自身没有上下文消息
   - `usage` 和 `custom` -> 没有上下文消息

压缩总结替换 `firstKeptEntryId` 之前的条目。压缩前的系统消息被折叠进完整的检查点,而不是从保留的范围重放。保留的非系统条目以及压缩之后的所有条目仍对 LLM 可用。

## 解析示例

```typescript
import { readFileSync } from "fs";

const lines = readFileSync("session.jsonl", "utf8").trim().split("\n");

for (const line of lines) {
  const entry = JSON.parse(line);

  switch (entry.type) {
    case "session":
      console.log(`Session v${entry.version ?? 1}: ${entry.id}`);
      break;
    case "message":
      console.log(`[${entry.id}] ${entry.message.role}: ${JSON.stringify(entry.message.content)}`);
      break;
    case "compaction":
      console.log(`[${entry.id}] Compaction: ${entry.tokensBefore} tokens summarized`);
      break;
    case "branch_summary":
      console.log(`[${entry.id}] Branch from ${entry.fromId}`);
      break;
    case "usage":
      console.log(`[${entry.id}] Usage (${entry.kind}): ${entry.usage.totalTokens} tokens`);
      break;
    case "custom":
      console.log(`[${entry.id}] Custom (${entry.customType}): ${JSON.stringify(entry.data)}`);
      break;
    case "custom_message":
      console.log(`[${entry.id}] Extension message (${entry.customType}): ${entry.content}`);
      break;
    case "label":
      console.log(`[${entry.id}] Label "${entry.label}" on ${entry.targetId}`);
      break;
    case "model_change":
      console.log(`[${entry.id}] Model: ${entry.provider}/${entry.modelId}`);
      break;
    case "thinking_level_change":
      console.log(`[${entry.id}] Thinking: ${entry.thinkingLevel}`);
      break;
  }
}
```