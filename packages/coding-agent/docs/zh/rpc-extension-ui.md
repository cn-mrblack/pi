# RPC 扩展 UI

扩展可以通过 `ctx.ui` 请求用户交互。RPC 模式下,受支持的调用成为与正常 [RPC 命令](rpc-commands.md)和[会话事件](json.md)并列的请求/响应子协议。

扩展 UI 方法有两类:

- **对话框方法**(`select`、`confirm`、`input`、`editor`):在 stdout 输出一个 `extension_ui_request`,并阻塞直到客户端在 stdin 回送带匹配 `id` 的 `extension_ui_response`。
- **发出即忘的方法**(`notify`、`setStatus`、`setWidget`、`setTitle`、`set_editor_text`):在 stdout 输出一个 `extension_ui_request`,但不期待响应。客户端可以显示这些信息或忽略它。

对话框方法带 `timeout` 字段时,超时后由代理侧用默认值自动结束。客户端不需要跟踪超时。

## 限制

某些 `ExtensionUIContext` 方法在 RPC 模式下不支持或降级,因为它们需要直接访问终端 UI:

- `custom()` 返回 `undefined`。
- `onTerminalInput()` 返回一个空操作的取消订阅函数。
- `setWorkingMessage()`、`setWorkingVisible()`、`setWorkingIndicator()`、`setHiddenThinkingLabel()`、`setFooter()`、`setHeader()`、`addAutocompleteProvider()`、`setEditorComponent()` 和 `setToolsExpanded()` 是空操作。
- `getEditorText()` 返回 `""`,`getEditorComponent()` 返回 `undefined`。
- `getToolsExpanded()` 返回 `false`。
- `pasteToEditor()` 委托给 `setEditorText()`,没有终端粘贴处理。
- `getAllThemes()` 返回 `[]`,`getTheme()` 返回 `undefined`。
- `setTheme()` 返回 `{ success: false, error: "Theme switching not supported in RPC mode" }`。

注意:RPC 模式下 `ctx.mode` 是 `"rpc"` 且 `ctx.hasUI` 为 `true`,因为对话框方法和发出即忘方法通过扩展 UI 子协议可用。用 `ctx.mode === "tui"` 挡住需要真实终端的 TUI 专属功能,如 `custom()`。

## Pi 发来的请求

所有请求都有 `type: "extension_ui_request"`、唯一的 `id` 和一个 `method` 字段。

### select

提示用户从列表中选择。带 `timeout` 字段的对话框方法给出以毫秒为单位的超时;客户端未及时响应时,代理用 `undefined` 自动结束。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-1",
  "method": "select",
  "title": "Allow dangerous command?",
  "options": ["Allow", "Block"],
  "timeout": 10000
}
```

期望的响应:`extension_ui_response`,带 `value`(选中的选项字符串)或 `cancelled: true`。

### confirm

提示用户做是/否确认。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-2",
  "method": "confirm",
  "title": "Clear session?",
  "message": "All messages will be lost.",
  "timeout": 5000
}
```

期望的响应:`extension_ui_response`,带 `confirmed: true/false` 或 `cancelled: true`。

### input

提示用户输入自由文本。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-3",
  "method": "input",
  "title": "Enter a value",
  "placeholder": "type something..."
}
```

期望的响应:`extension_ui_response`,带 `value`(输入的文本)或 `cancelled: true`。

### editor

打开多行文本编辑器,可选预填内容。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-4",
  "method": "editor",
  "title": "Edit some text",
  "prefill": "Line 1\nLine 2\nLine 3"
}
```

期望的响应:`extension_ui_response`,带 `value`(编辑后的文本)或 `cancelled: true`。

### notify

显示通知。发出即忘,不期待响应。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-5",
  "method": "notify",
  "message": "Command blocked by user",
  "notifyType": "warning"
}
```

`notifyType` 字段是 `"info"`、`"warning"` 或 `"error"`。省略时默认 `"info"`。

### setStatus

设置或清除底栏/状态条中的一个状态条目。发出即忘。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-6",
  "method": "setStatus",
  "statusKey": "my-ext",
  "statusText": "Turn 3 running..."
}
```

发送 `statusText: undefined`(或省略它)清除该 key 的状态条目。

### setWidget

设置或清除显示在编辑器上方或下方的部件(文本行块)。发出即忘。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-7",
  "method": "setWidget",
  "widgetKey": "my-ext",
  "widgetLines": ["--- My Widget ---", "Line 1", "Line 2"],
  "widgetPlacement": "aboveEditor"
}
```

发送 `widgetLines: undefined`(或省略它)清除该部件。`widgetPlacement` 字段是 `"aboveEditor"`(默认)或 `"belowEditor"`。RPC 模式只支持字符串数组;部件工厂被忽略。

### setTitle

设置终端窗口/标签标题。发出即忘。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-8",
  "method": "setTitle",
  "title": "pi - my project"
}
```

### set_editor_text

设置输入编辑器中的文本。发出即忘。

```json
{
  "type": "extension_ui_request",
  "id": "uuid-9",
  "method": "set_editor_text",
  "text": "prefilled text for the user"
}
```

## 对 Pi 的响应

只为对话框方法发送响应(`select`、`confirm`、`input`、`editor`)。`id` 必须与请求匹配。

### 值响应(select, input, editor)

```json
{"type": "extension_ui_response", "id": "uuid-1", "value": "Allow"}
```

### 确认响应(confirm)

```json
{"type": "extension_ui_response", "id": "uuid-2", "confirmed": true}
```

### 取消响应(任意对话框)

关闭任意对话框方法。扩展收到 `undefined`(select/input/editor)或 `false`(confirm)。

```json
{"type": "extension_ui_response", "id": "uuid-3", "cancelled": true}
```

## 示例

见纳入检查的 [RPC 扩展 UI 客户端](../../examples/rpc-extension-ui.ts)及其[演示扩展](../../examples/extensions/rpc-demo.ts)。

导出的请求和响应联合类型定义在 [`rpc-types.ts`](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/modes/rpc/rpc-types.ts)。与模式无关的扩展指导见[扩展](extensions.md)。