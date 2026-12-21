# RPC 命令

本参考列出 [RPC 模式](rpc.md)中 stdin 接受的命令。每条命令和响应都是一个 JSON 对象。共享的消息值使用[消息类型](message-types.md)。

## 提示词

### prompt

向代理发送一条用户提示词。命令响应在提示词被接受、排队或处理之后输出。事件在接受之后继续异步流式输出。

```json
{"id": "req-1", "type": "prompt", "message": "Hello, world!"}
```

带图像:

```json
{"type": "prompt", "message": "What's in this image?", "images": [{"type": "image", "data": "base64-encoded-data", "mimeType": "image/png"}]}
```

**流式输出期间**:代理已在流式输出时,必须指定 `streamingBehavior` 才能把消息排队:

```json
{"type": "prompt", "message": "New instruction", "streamingBehavior": "steer"}
```

- `"steer"`:在代理运行时把消息排队。它在当前助手轮次执行完工具调用之后、下一次 LLM 调用之前送达。
- `"followUp"`:等到代理结束。只在代理停止时送达该消息。

代理正在流式输出且没有指定 `streamingBehavior` 时,命令返回错误。

**扩展命令**:消息是扩展命令(如 `/mycommand`)时,即使在流式输出期间也立即执行。扩展命令通过 `pi.sendMessage()` 管理自己的 LLM 交互。

**输入展开**:技能命令(`/skill:name`)和提示模板(`/template`)在发送/排队前展开。

响应:

```json
{"id": "req-1", "type": "response", "command": "prompt", "success": true, "data": {"disposition": "started"}}
```

`data.disposition` 在被扩展命令或输入处理器消费时为 `"handled"`,Pi 在运行期间把它排队时为 `"queued"`,Pi 接受它并启动运行时为 `"started"`。这描述的是提交的提示词,不是扩展发起的独立工作,也不保证完成。

`success: true` 表示提示词被立即接受、排队或处理。`success: false` 表示提示词在接受之前就被拒绝。接受之后的失败通过正常的事件和消息流报告,不作为同一请求 id 的第二个 `response`。

`images` 字段可选。每张图像使用 `ImageContent` 格式:`{"type": "image", "data": "base64-encoded-data", "mimeType": "image/png"}`。

### steer

在代理运行时排队一条引导消息。它在当前助手轮次执行完工具调用之后、下一次 LLM 调用之前送达。技能命令和提示模板会展开。不允许扩展命令(改用 `prompt`)。

```json
{"type": "steer", "message": "Stop and do this instead"}
```

带图像:

```json
{"type": "steer", "message": "Look at this instead", "images": [{"type": "image", "data": "base64-encoded-data", "mimeType": "image/png"}]}
```

`images` 字段可选。每张图像使用 `ImageContent` 格式(与 `prompt` 相同)。

响应:

```json
{"type": "response", "command": "steer", "success": true, "data": {"disposition": "queued"}}
```

`data.disposition` 在输入处理器消费了这次 steer 时为 `"handled"`,Pi 把它排队时(包括处理器转换它之后)为 `"queued"`。它不保证这条消息保持在队列中。

控制引导消息如何处理,见 [set_steering_mode](#set_steering_mode)。

### follow_up

排队一条跟进消息,在代理结束后处理。只在代理没有更多工具调用或引导消息时送达。技能命令和提示模板会展开。不允许扩展命令(改用 `prompt`)。

```json
{"type": "follow_up", "message": "After you're done, also do this"}
```

带图像:

```json
{"type": "follow_up", "message": "Also check this image", "images": [{"type": "image", "data": "base64-encoded-data", "mimeType": "image/png"}]}
```

`images` 字段可选。每张图像使用 `ImageContent` 格式(与 `prompt` 相同)。

响应:

```json
{"type": "response", "command": "follow_up", "success": true, "data": {"disposition": "queued"}}
```

`data.disposition` 的 `"handled"` 和 `"queued"` 含义与 `steer` 相同,应用于这条跟进消息。

控制跟进消息如何处理,见 [set_follow_up_mode](#set_follow_up_mode)。

### abort

中止当前操作,并等会话空闲后再响应。

```json
{"type": "abort"}
```

响应:

```json
{"type": "response", "command": "abort", "success": true}
```

### clear_queue

移除排队的引导和跟进消息,并返回它们的文本。

```json
{"type": "clear_queue"}
```

响应:

```json
{
  "type": "response",
  "command": "clear_queue",
  "success": true,
  "data": {
    "steering": ["Change direction"],
    "followUp": ["Summarize when finished"]
  }
}
```

要实现交互式 Esc 行为,在 `abort` 之前发送 `clear_queue`,然后把返回的文本恢复到客户端编辑器。消息仍留在会话中时,`abort` 会让它们继续。

### new_session

开始一个新会话。可以被 `session_before_switch` 扩展事件处理器取消。

```json
{"type": "new_session"}
```

带可选的父会话跟踪:

```json
{"type": "new_session", "parentSession": "/path/to/parent-session.jsonl"}
```

响应:

```json
{"type": "response", "command": "new_session", "success": true, "data": {"cancelled": false}}
```

扩展取消了时:

```json
{"type": "response", "command": "new_session", "success": true, "data": {"cancelled": true}}
```

## 状态

### get_state

获取当前会话状态。

```json
{"type": "get_state"}
```

响应:

```json
{
  "type": "response",
  "command": "get_state",
  "success": true,
  "data": {
    "model": {...},
    "thinkingLevel": "medium",
    "isStreaming": false,
    "isCompacting": false,
    "steeringMode": "all",
    "followUpMode": "one-at-a-time",
    "sessionFile": "/path/to/session.jsonl",
    "sessionId": "abc123",
    "sessionName": "my-feature-work",
    "autoCompactionEnabled": true,
    "messageCount": 5,
    "pendingMessageCount": 0
  }
}
```

`model` 字段是一个完整的 [Model](#model-object) 对象;没有选择模型时省略。`sessionName` 字段是通过 `set_session_name` 设置的显示名;未设置时省略。

### get_messages

获取对话中的所有消息。

```json
{"type": "get_messages"}
```

响应:

```json
{
  "type": "response",
  "command": "get_messages",
  "success": true,
  "data": {"messages": [...]}
}
```

消息是 `AgentMessage` 对象(见[消息类型](message-types.md))。

## 模型

### set_model

切换到指定模型。

```json
{"type": "set_model", "provider": "anthropic", "modelId": "claude-sonnet-4-20250514"}
```

响应包含完整的 [Model](#model-object) 对象:

```json
{
  "type": "response",
  "command": "set_model",
  "success": true,
  "data": {...}
}
```

### cycle_model

轮到下一个可用模型。只有一个可用模型时返回 `null` data。

```json
{"type": "cycle_model"}
```

响应:

```json
{
  "type": "response",
  "command": "cycle_model",
  "success": true,
  "data": {
    "model": {...},
    "thinkingLevel": "medium",
    "isScoped": false
  }
}
```

`model` 字段是一个完整的 [Model](#model-object) 对象。

### get_available_models

列出所有已配置的模型。

```json
{"type": "get_available_models"}
```

响应包含完整 [Model](#model-object) 对象的数组:

```json
{
  "type": "response",
  "command": "get_available_models",
  "success": true,
  "data": {
    "models": [...]
  }
}
```

## 思考等级

### set_thinking_level

为支持它的模型设置推理/思考等级。

```json
{"type": "set_thinking_level", "level": "high"}
```

等级:`"off"`、`"minimal"`、`"low"`、`"medium"`、`"high"`、`"xhigh"`、`"max"`

`"xhigh"` 和 `"max"` 只在所选模型支持时暴露。某些模型(包括 GPT-5.6)两者都暴露。

响应:

```json
{"type": "response", "command": "set_thinking_level", "success": true}
```

### cycle_thinking_level

轮流切换可用的思考等级。模型不支持思考时返回 `null` data。

```json
{"type": "cycle_thinking_level"}
```

响应:

```json
{
  "type": "response",
  "command": "cycle_thinking_level",
  "success": true,
  "data": {"level": "high"}
}
```

### get_available_thinking_levels

列出当前模型支持的思考等级。没有推理支持的模型返回 `["off"]`。

```json
{"type": "get_available_thinking_levels"}
```

响应:

```json
{
  "type": "response",
  "command": "get_available_thinking_levels",
  "success": true,
  "data": {
    "levels": ["off", "minimal", "low", "medium", "high"]
  }
}
```

## 队列模式

<a id="set_steering_mode"></a>

### set_steering_mode

控制引导消息(来自 `steer`)如何送达。

```json
{"type": "set_steering_mode", "mode": "one-at-a-time"}
```

模式:

- `"all"`:当前助手轮次执行完工具调用后,送达所有引导消息
- `"one-at-a-time"`:每个完成的助手轮次送达一条引导消息(默认)

响应:

```json
{"type": "response", "command": "set_steering_mode", "success": true}
```

<a id="set_follow_up_mode"></a>

### set_follow_up_mode

控制跟进消息(来自 `follow_up`)如何送达。

```json
{"type": "set_follow_up_mode", "mode": "one-at-a-time"}
```

模式:

- `"all"`:代理结束时送达所有跟进消息
- `"one-at-a-time"`:每次代理完成送达一条跟进消息(默认)

响应:

```json
{"type": "response", "command": "set_follow_up_mode", "success": true}
```

## 压缩

### compact

手动压缩对话上下文以减少 token 用量。

```json
{"type": "compact"}
```

带自定义指令:

```json
{"type": "compact", "customInstructions": "Focus on code changes"}
```

响应:

```json
{
  "type": "response",
  "command": "compact",
  "success": true,
  "data": {
    "summary": "Summary of conversation...",
    "firstKeptEntryId": "abc123",
    "tokensBefore": 150000,
    "estimatedTokensAfter": 32000,
    "usage": {
      "input": 32000,
      "output": 1200,
      "cacheRead": 0,
      "cacheWrite": 0,
      "totalTokens": 33200,
      "cost": {"input": 0.01, "output": 0.02, "cacheRead": 0, "cacheWrite": 0, "total": 0.03}
    },
    "details": {}
  }
}
```

`estimatedTokensAfter` 是对压缩后紧接着重建的消息上下文的启发式估计,不是提供商精确的 token 数。`usage` 报告生成总结的那次或那几次 LLM 调用,自定义压缩处理器可能省略它。

### set_auto_compaction

在上下文接近满时启用或禁用自动压缩。

```json
{"type": "set_auto_compaction", "enabled": true}
```

响应:

```json
{"type": "response", "command": "set_auto_compaction", "success": true}
```

## 重试

### set_auto_retry

启用或禁用在暂时错误(过载、速率限制、5xx)上的自动重试。

```json
{"type": "set_auto_retry", "enabled": true}
```

响应:

```json
{"type": "response", "command": "set_auto_retry", "success": true}
```

### abort_retry

中止进行中的重试(取消延迟并停止重试)。

```json
{"type": "abort_retry"}
```

响应:

```json
{"type": "response", "command": "abort_retry", "success": true}
```

## Bash

### bash

执行一条 shell 命令,并把输出加入对话上下文。命令运行时,输出以 `bash_execution_update` 事件流式输出;响应包含最终结果。

```json
{"id": "req-1", "type": "bash", "command": "ls -la"}
```

命令输出应存入会话、但在下一个提示词时从模型上下文中省略,就把 `excludeFromContext` 设为 `true`。

带一个 `id` 可以把流式的 `bash_execution_update` 事件与这条命令关联起来。

响应:

```json
{
  "id": "req-1",
  "type": "response",
  "command": "bash",
  "success": true,
  "data": {
    "output": "total 48\ndrwxr-xr-x ...",
    "exitCode": 0,
    "cancelled": false,
    "truncated": false
  }
}
```

输出被截断时包含 `fullOutputPath`;完整输出无法保存时(例如临时目录已满)还有说明原因的 `fullOutputError`:

```json
{
  "type": "response",
  "command": "bash",
  "success": true,
  "data": {
    "output": "truncated output...",
    "exitCode": 0,
    "cancelled": false,
    "truncated": true,
    "fullOutputPath": "/tmp/pi-bash-abc123.log"
  }
}
```

**bash 结果如何到达 LLM:**

`bash` 命令立即执行并返回一个 `BashResult`。内部创建一个 `BashExecutionMessage` 并存入代理的消息状态。

发送下一个 `prompt` 命令时,Pi 在发给模型之前转换上下文消息。除非 `excludeFromContext` 为 true,该 `BashExecutionMessage` 变成如下格式的 `UserMessage`:

````
Ran `ls -la`
```
total 48
drwxr-xr-x ...
```
````

这意味着:

1. 被包含的 bash 输出在**下一个提示词**时到达模型,不是立即到达。
2. 一个提示词之前可以运行多条 bash 命令;Pi 包含每条没有设置 `excludeFromContext` 的输出。

### abort_bash

中止正在运行的 bash 命令。

```json
{"type": "abort_bash"}
```

响应:

```json
{"type": "response", "command": "abort_bash", "success": true}
```

## 会话

### get_session_stats

获取 token 用量、成本统计和当前上下文窗口用量。

```json
{"type": "get_session_stats"}
```

响应:

```json
{
  "type": "response",
  "command": "get_session_stats",
  "success": true,
  "data": {
    "sessionFile": "/path/to/session.jsonl",
    "sessionId": "abc123",
    "userMessages": 5,
    "assistantMessages": 5,
    "toolCalls": 12,
    "toolResults": 12,
    "totalMessages": 22,
    "tokens": {
      "input": 50000,
      "output": 10000,
      "cacheRead": 40000,
      "cacheWrite": 5000,
      "total": 105000
    },
    "cost": 0.45,
    "contextUsage": {
      "tokens": 60000,
      "contextWindow": 200000,
      "percent": 30
    }
  }
}
```

`tokens` 和 `cost` 覆盖整个会话,包含助手消息、工具报告的用量,以及压缩/分支总结的生成。`contextUsage` 包含用于压缩和底栏显示的实际当前上下文窗口估计值。

没有可用的模型或上下文窗口时省略 `contextUsage`。压缩之后紧接的时段里,`contextUsage.tokens` 和 `contextUsage.percent` 为 `null`,直到一条新的、压缩后的助手回复提供有效的用量数据。

### export_html

把会话导出为 HTML 文件。

```json
{"type": "export_html"}
```

带自定义路径:

```json
{"type": "export_html", "outputPath": "/tmp/session.html"}
```

响应:

```json
{
  "type": "response",
  "command": "export_html",
  "success": true,
  "data": {"path": "/tmp/session.html"}
}
```

### switch_session

加载另一个会话文件。可以被 `session_before_switch` 扩展事件处理器取消。

```json
{"type": "switch_session", "sessionPath": "/path/to/session.jsonl"}
```

响应:

```json
{"type": "response", "command": "switch_session", "success": true, "data": {"cancelled": false}}
```

扩展取消了切换时:

```json
{"type": "response", "command": "switch_session", "success": true, "data": {"cancelled": true}}
```

### fork

从活动分支上先前的一条用户消息创建新的分叉。可以被 `session_before_fork` 扩展事件处理器取消。返回被分叉那条消息的文本。

```json
{"type": "fork", "entryId": "abc123"}
```

响应:

```json
{
  "type": "response",
  "command": "fork",
  "success": true,
  "data": {"text": "The original prompt text...", "cancelled": false}
}
```

扩展取消了分叉时:

```json
{
  "type": "response",
  "command": "fork",
  "success": true,
  "data": {"cancelled": true}
}
```

### clone

在当前位置把当前活动分支复制到一个新会话。可以被 `session_before_fork` 扩展事件处理器取消。

```json
{"type": "clone"}
```

响应:

```json
{
  "type": "response",
  "command": "clone",
  "success": true,
  "data": {"cancelled": false}
}
```

扩展取消了克隆时:

```json
{
  "type": "response",
  "command": "clone",
  "success": true,
  "data": {"cancelled": true}
}
```

### get_fork_messages

获取可用于分叉的用户消息。

```json
{"type": "get_fork_messages"}
```

响应:

```json
{
  "type": "response",
  "command": "get_fork_messages",
  "success": true,
  "data": {
    "messages": [
      {"entryId": "abc123", "text": "First prompt..."},
      {"entryId": "def456", "text": "Second prompt..."}
    ]
  }
}
```

### get_entries

按追加顺序获取所有会话条目(不含会话头)。会话是一棵仅追加、id 稳定的条目树,因此条目 id 可以当作持久游标:把最后见过的条目 id 作为 `since` 传入,只得到严格在它之后的条目,跨客户端重启也成立。与 `get_messages` 不同,它包含压缩前的历史和被放弃的分支。

```json
{"type": "get_entries"}
```

带游标:

```json
{"type": "get_entries", "since": "abc123"}
```

响应:

```json
{
  "type": "response",
  "command": "get_entries",
  "success": true,
  "data": {
    "entries": [
      {"type": "message", "id": "def456", "parentId": "abc123", "timestamp": "...", "message": {"role": "user", "...": "..."}}
    ],
    "leafId": "def456"
  }
}
```

`leafId` 是当前叶子条目的 id(空会话为 `null`),因此客户端一次往返就能判断活动分支是否移动。`since` 匹配不到任何条目 id 时,响应为 `success: false`。

### get_tree

把会话作为条目树获取。每个节点是 `{entry, children, label?, labelTimestamp?}`。结果是数组,因为导航 API 可以创建多个根;父链断裂的孤立条目也作为根出现。

```json
{"type": "get_tree"}
```

响应:

```json
{
  "type": "response",
  "command": "get_tree",
  "success": true,
  "data": {
    "tree": [
      {
        "entry": {"type": "message", "id": "abc123", "parentId": null, "...": "..."},
        "children": [
          {"entry": {"type": "message", "id": "def456", "parentId": "abc123", "...": "..."}, "children": []}
        ]
      }
    ],
    "leafId": "def456"
  }
}
```

### get_last_assistant_text

获取最后一条助手消息的文本内容。被中止或失败的轮次中没有文本的消息、以及只调用工具的消息会被跳过。

```json
{"type": "get_last_assistant_text"}
```

响应:

```json
{
  "type": "response",
  "command": "get_last_assistant_text",
  "success": true,
  "data": {"text": "The assistant's response..."}
}
```

没有助手文本时,`text` 值为 `null`。

### set_session_name

为当前会话设置显示名。该名称出现在会话列表中,帮助识别会话。

```json
{"type": "set_session_name", "name": "my-feature-work"}
```

响应:

```json
{
  "type": "response",
  "command": "set_session_name",
  "success": true
}
```

当前会话名可通过 `get_state` 的 `sessionName` 字段获得。要在启动 RPC 模式时设置初始名称,给 `pi --mode rpc` 进程传 `--name <name>` 或 `-n <name>`。

## 可发现的命令

### get_commands

获取可用的命令(扩展命令、提示模板和技能)。在名字前加 `/`,通过 `prompt` 命令运行其中一个。

```json
{"type": "get_commands"}
```

响应:

```json
{
  "type": "response",
  "command": "get_commands",
  "success": true,
  "data": {
    "commands": [
      {
        "name": "fix-tests",
        "description": "Fix failing tests",
        "source": "prompt",
        "sourceInfo": {
          "path": "/home/user/myproject/.pi/agent/prompts/fix-tests.md",
          "source": "local",
          "scope": "project",
          "origin": "top-level"
        }
      }
    ]
  }
}
```

每个命令有:

- `name`:命令名(用 `/name`)
- `description`:人类可读的描述(扩展命令可选)
- `source`:命令的种类:
  - `"extension"`:在扩展中通过 `pi.registerCommand()` 注册
  - `"prompt"`:从提示模板 `.md` 文件加载
  - `"skill"`:从技能目录加载(名字带 `skill:` 前缀)
- `sourceInfo`:注册该命令的资源元数据:
  - `path`:资源的绝对路径
  - `source`:Pi 发现它的方式,如 `"local"`、`"auto"` 或 `"cli"`
  - `scope`:`"user"`、`"project"` 或 `"temporary"`
  - `origin`:直接加载的资源为 `"top-level"`,包资源为 `"package"`
  - `baseDir`:包的基目录(适用时)

**注意**:内置 TUI 命令(`/settings`、`/hotkeys` 等)不包含在内。它们只在交互模式处理,通过 `prompt` 发送不会执行。

<a id="model-object"></a>

## Model 对象

模型命令返回完整的已配置模型定义。成本单位为美元/百万 token。

```json
{
  "id": "claude-sonnet-4-20250514",
  "name": "Claude Sonnet 4",
  "api": "anthropic-messages",
  "provider": "anthropic",
  "baseUrl": "https://api.anthropic.com",
  "reasoning": true,
  "input": ["text", "image"],
  "contextWindow": 200000,
  "maxTokens": 16384,
  "cost": {
    "input": 3.0,
    "output": 15.0,
    "cacheRead": 0.3,
    "cacheWrite": 3.75
  }
}
```

模型配置见[配置兼容端点](models.md)。TypeScript 用 `@earendil-works/pi-ai` 导出的 `Model` 类型。