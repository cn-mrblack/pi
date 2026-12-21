# 键绑定参考

Pi 暴露了可以分配键绑定的具名动作,如 `app.session.new`。你可以在 Pi 的[用户配置](configuration.md)中修改默认分配,或为未分配的动作绑定按键。

运行 `/hotkeys` 查看主编辑器和应用当前生效的快捷键。

## 分配键绑定

创建 `<agent-dir>/keybindings.json`。agent 目录默认为 `~/.pi/agent`,见 [Agent 目录](configuration.md)。

把每个动作标识符映射到一个键或一组键:

```json
{
  "$schema": "https://pi.dev/schemas/keybindings.schema.json",
  "app.session.new": "ctrl+shift+n",
  "app.session.tree": ["ctrl+shift+t", "alt+shift+t"]
}
```

配置的值会替换该动作的默认值。用空列表禁用某个动作的键绑定:

```json
{
  "tui.altScreen.pageUp": []
}
```

编辑文件后,运行 `/reload` 把更改应用到当前会话。

## 按键语法

按键写成 `修饰键+键`。修饰键是 `ctrl`、`shift`、`alt` 和 `super`,可以组合使用。有效的键有:

- **字母:** `a-z`
- **数字:** `0-9`
- **特殊键:** `escape`, `esc`, `enter`, `return`, `tab`, `space`, `backspace`, `delete`, `insert`, `clear`, `home`, `end`, `pageUp`, `pageDown`, `up`, `down`, `left`, `right`
- **功能键:** `f1`-`f12`
- **符号:** `` ` ``, `-`, `=`, `[`, `]`, `\`, `;`, `'`, `,`, `.`, `/`, `!`, `@`, `#`, `$`, `%`, `^`, `&`, `*`, `(`, `)`, `_`, `+`, `|`, `~`, `{`, `}`, `:`, `<`, `>`, `?`

示例:`ctrl+shift+x`、`alt+ctrl+x`、`ctrl+shift+alt+x`、`super+k`、`ctrl+super+k` 和 `ctrl+1`。

`super` 绑定需要单独上报修饰键的终端,通常是支持 Kitty 键盘协议的终端。不支持的终端里可能无法使用。

## 动作

### 终端界面

#### 光标移动

| 键绑定 ID | 默认值 | 说明 |
|---|---|---|
| `tui.editor.cursorUp` | `up` | 光标上移;位于顶部时翻看更早的历史 |
| `tui.editor.cursorDown` | `down` | 光标下移;位于底部时翻看更新的历史 |
| `tui.editor.historyPrevious` | 无 | 选择上一条输入历史条目 |
| `tui.editor.historyNext` | 无 | 选择下一条输入历史条目 |
| `tui.editor.cursorLeft` | `left`, `ctrl+b` | 光标左移 |
| `tui.editor.cursorRight` | `right`, `ctrl+f` | 光标右移 |
| `tui.editor.cursorWordLeft` | `alt+left`, `ctrl+left`, `alt+b` | 光标向左移动一个单词 |
| `tui.editor.cursorWordRight` | `alt+right`, `ctrl+right`, `alt+f` | 光标向右移动一个单词 |
| `tui.editor.cursorLineStart` | `home`, `ctrl+a` | 移到行首 |
| `tui.editor.cursorLineEnd` | `end`, `ctrl+e` | 移到行尾 |
| `tui.editor.jumpForward` | `ctrl+]` | 向前跳转一个字符 |
| `tui.editor.jumpBackward` | `ctrl+alt+]` | 向后跳转一个字符 |
| `tui.editor.pageUp` | `pageUp`, `ctrl+pageUp` | 向上翻页滚动 |
| `tui.editor.pageDown` | `pageDown`, `ctrl+pageDown` | 向下翻页滚动 |

专用的历史动作不受光标位置影响地浏览输入历史,并且优先于使用相同按键的应用动作。

#### 文本编辑

| 键绑定 ID | 默认值 | 说明 |
|---|---|---|
| `tui.editor.deleteCharBackward` | `backspace`, `shift+backspace` | 删除前一个字符 |
| `tui.editor.deleteCharForward` | `delete`, `shift+delete`, `ctrl+d` | 删除后一个字符 |
| `tui.editor.deleteWordBackward` | `ctrl+w`, `alt+backspace` | 删除前一个单词 |
| `tui.editor.deleteWordForward` | `alt+d`, `alt+delete` | 删除后一个单词 |
| `tui.editor.deleteToLineStart` | `ctrl+u` | 删除到行首 |
| `tui.editor.deleteToLineEnd` | `ctrl+k` | 删除到行尾 |
| `tui.editor.yank` | `ctrl+y` | 粘贴最近删除的文本 |
| `tui.editor.yankPop` | `alt+y` | 粘贴后循环切换已删除的文本 |
| `tui.editor.undo` | `ctrl+-`(Windows 上为 `ctrl+z`;WSL 上为 `alt+z`) | 撤销上一次编辑 |

#### 输入与选择

| 键绑定 ID | 默认值 | 说明 |
|---|---|---|
| `tui.input.newLine` | `shift+enter`, `ctrl+j` | 插入新行 |
| `tui.input.submit` | `enter` | 提交输入 |
| `tui.input.tab` | `tab` | Tab 或自动补全 |
| `tui.input.copy` | `ctrl+c` | 复制选中内容 |
| `tui.select.up` | `up` | 选择上移 |
| `tui.select.down` | `down` | 选择下移 |
| `tui.select.pageUp` | `pageUp` | 列表中向上翻页 |
| `tui.select.pageDown` | `pageDown` | 列表中向下翻页 |
| `tui.select.confirm` | `enter` | 确认选择 |
| `tui.select.cancel` | `escape`, `ctrl+c` | 取消选择 |

#### 全屏

全屏模式下,这些动作控制对话记录,并且优先于使用相同按键的编辑器动作。当浮层或可滚动列表(如补全、`/settings` 或模型选择器)获得焦点时,滚动和消息跳转动作作用于它而不是对话记录,因此 `tui.select.pageUp` 和 `tui.select.pageDown` 移动的是列表选择。对话记录搜索动作仍然有效。

| 键绑定 ID | 默认值 | 说明 |
|---|---|---|
| `tui.altScreen.pageUp` | `pageUp` | 对话记录向上滚动一页 |
| `tui.altScreen.pageDown` | `pageDown` | 对话记录向下滚动一页 |
| `tui.altScreen.halfPageUp` | 无 | 对话记录向上滚动半页 |
| `tui.altScreen.halfPageDown` | 无 | 对话记录向下滚动半页 |
| `tui.altScreen.lineUp` | 无 | 对话记录向上滚动一行 |
| `tui.altScreen.lineDown` | 无 | 对话记录向下滚动一行 |
| `tui.altScreen.previousPrompt` | `ctrl+shift+up`, `ctrl+up`(Windows 和 WSL 上仅 `ctrl+up`) | 跳转到上一条标记消息 |
| `tui.altScreen.nextPrompt` | `ctrl+shift+down`, `ctrl+down`(Windows 和 WSL 上仅 `ctrl+down`) | 跳转到下一条标记消息 |
| `tui.altScreen.search` | `ctrl+shift+f`(Windows 和 WSL 上为 `ctrl+f`) | 搜索已渲染的对话记录 |
| `tui.altScreen.searchNext` | `enter`, `ctrl+g` | 搜索时选中下一个匹配项 |
| `tui.altScreen.searchPrevious` | `shift+enter`, `ctrl+shift+g` | 搜索时选中原上一个匹配项 |
| `tui.altScreen.searchClose` | `escape` | 关闭对话记录搜索 |
| `tui.altScreen.top` | `ctrl+home` | 滚动到对话记录开头 |
| `tui.altScreen.bottom` | `ctrl+end` | 滚动到对话记录末尾并跟随新输出 |

### 应用

| 键绑定 ID | 默认值 | 说明 |
|--------|---------|-------------|
| `app.interrupt` | `escape` | 取消/中止 |
| `app.clear` | `ctrl+c` | 清空编辑器(第一次)/退出(第二次) |
| `app.exit` | `ctrl+d` | 退出(编辑器为空时) |
| `app.suspend` | `ctrl+z`(Windows 上无) | 挂起到后台 |
| `app.editor.external` | `ctrl+g` | 在外部编辑器中打开(`externalEditor`、`$VISUAL`、`$EDITOR`、Windows 上的记事本,或其他平台上的 `nano`) |
| `app.clipboard.pasteImage` | `ctrl+v`(Windows 和 WSL 上为 `alt+v`, `ctrl+v`) | 从剪贴板粘贴文件(macOS)、图片或文本 |

在原生 Windows 上,`app.suspend` 没有默认键,因为 Windows 终端不支持 Unix 作业控制。手动分配后,Pi 会显示状态消息而不是挂起。WSL 使用正常的 `ctrl+z` 和 `fg` 行为。

### 会话

| 键绑定 ID | 默认值 | 说明 |
|--------|---------|-------------|
| `app.session.new` | 无 | 开始新会话(`/new`) |
| `app.session.tree` | 无 | 打开会话树导航器(`/tree`) |
| `app.session.fork` | 无 | 分叉当前会话(`/fork`) |
| `app.session.resume` | 无 | 打开会话恢复选择器(`/resume`) |
| `app.session.togglePath` | `ctrl+p` | 切换路径显示 |
| `app.session.toggleSort` | `ctrl+s` | 切换排序方式 |
| `app.session.toggleNamedFilter` | `ctrl+n` | 切换只显示有名字会话的过滤器 |
| `app.session.rename` | `ctrl+r` | 重命名会话 |
| `app.session.delete` | `ctrl+d` | 删除会话 |
| `app.session.deleteNoninvasive` | `ctrl+backspace` | 查询为空时删除会话 |

### 模型与思考

| 键绑定 ID | 默认值 | 说明 |
|--------|---------|-------------|
| `app.model.select` | `ctrl+l` | 打开模型选择器 |
| `app.model.cycleForward` | `ctrl+p` | 循环到下一个模型 |
| `app.model.cycleBackward` | `shift+ctrl+p`(Windows 和 WSL 上为 `alt+p`) | 循环到上一个模型 |
| `app.models.save` | `ctrl+s` | 把选中的默认模型或限定模型配置保存到设置 |
| `app.thinking.cycle` | `shift+tab` | 循环切换思考等级 |
| `app.thinking.save` | `ctrl+s` | 把当前思考等级保存到设置 |
| `app.thinking.toggle` | `ctrl+t` | 折叠或展开思考块 |

### 显示与消息队列

| 键绑定 ID | 默认值 | 说明 |
|--------|---------|-------------|
| `app.tools.expand` | `ctrl+o` | 折叠或展开工具输出 |
| `app.message.copy` | `ctrl+x` | 在 `/tree` 中复制选中的消息;全屏模式下,当 `fullscreenCopyOnSelect` 为 `false` 时复制当前选择;否则复制最后一条助手消息。在 OAuth 登录界面,复制登录 URL |
| `app.message.followUp` | `alt+enter`(Windows 和 WSL 上为 `ctrl+q`) | 排队跟进消息 |
| `app.message.dequeue` | `alt+up`(Windows 和 WSL 上为 `alt+q`) | 把排队消息退回编辑器 |

### 树导航

| 键绑定 ID | 默认值 | 说明 |
|--------|---------|-------------|
| `app.tree.foldOrUp` | `ctrl+left`, `alt+left` | 折叠当前分支的段,或跳到上一段的开头 |
| `app.tree.unfoldOrDown` | `ctrl+right`, `alt+right` | 展开当前分支的段,或跳到下一段的开头或分支末尾 |
| `app.tree.editLabel` | `shift+l` | 编辑选中树节点的标签 |
| `app.tree.toggleLabelTimestamp` | `shift+t` | 切换树中标签的时间戳显示 |
| `app.tree.filter.default` | `ctrl+d` | 把树过滤器设为默认视图 |
| `app.tree.filter.noTools` | `ctrl+t` | 切换隐藏工具结果的过滤器 |
| `app.tree.filter.userOnly` | `ctrl+u` | 切换只显示用户消息的过滤器 |
| `app.tree.filter.labeledOnly` | `ctrl+l` | 切换只显示带标签条目的过滤器 |
| `app.tree.filter.all` | `ctrl+a` | 切换显示全部条目的过滤器 |
| `app.tree.filter.cycleForward` | `ctrl+o` | 向后循环切换树过滤器 |
| `app.tree.filter.cycleBackward` | `shift+ctrl+o` | 向前循环切换树过滤器 |

### 限定模型选择器

在限定模型选择器内使用(通过 `/scoped-models` 打开)。

| 键绑定 ID | 默认值 | 说明 |
|--------|---------|-------------|
| `app.models.enableAll` | `ctrl+a` | 启用全部模型(或匹配当前搜索的全部) |
| `app.models.clearAll` | `ctrl+x` | 清除全部模型(或匹配当前搜索的全部) |
| `app.models.toggleProvider` | `ctrl+p` | 切换当前提供商的所有模型 |
| `app.models.reorderUp` | `alt+up` | 把选中的模型在循环顺序中上移 |
| `app.models.reorderDown` | `alt+down` | 把选中的模型在循环顺序中下移 |