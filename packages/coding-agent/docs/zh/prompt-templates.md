# 提示模板

提示模板把 Markdown 文件变成可复用的 `/` 命令。想复用同一段提示词、又不想添加可执行行为或更多配套指令时,用它。

模板可以接受参数,并出现在命令补全中。Pi 可以从个人配置、项目配置、显式路径或 Pi 包加载模板。项目配置只在授予项目信任后加载。

## 创建模板

创建 `~/.pi/agent/prompts/review.md`:

```markdown
---
description: Review staged git changes
argument-hint: "[focus]"
---
Review the staged changes. Focus on ${1:-correctness, security, and error handling}.
```

文件名成为命令名,所以这个模板以 `/review` 可用。`description` 显示在命令补全里;省略时,Pi 使用第一个非空行。

`argument-hint` 是可选的。必填参数用 `<尖括号>`,可选参数用 `[方括号]`。

在活动会话中添加或更改模板后运行 `/reload`。

<a id="invoke-a-template"></a>

## 使用模板

在编辑器中输入模板命令:

```text
/review
/review concurrency
```

Pi 在生成的文本进入代理之前展开模板。除非有同名的扩展命令处理,扩展会通过 `input` 事件先收到原始输入。

模板支持这些替换:

| 语法 | 结果 |
|---|---|
| `$1`、`$2`、… | 一个位置参数 |
| `$@` 或 `$ARGUMENTS` | 用空格连接的所有参数 |
| `${1:-default}` | 第一个参数,或默认值 |
| `${@:-default}` | 所有参数,或默认值 |
| `${@:N}` | 从位置 `N` 开始的参数 |
| `${@:N:L}` | 从位置 `N` 开始的 `L` 个参数 |

参数遵循类 shell 的引号规则,所以 `/review "API compatibility"` 提供一个含空格的参数。引号只在参数开头开始引用,因此 `doesn't` 这类词内的撇号保持为文本,没有闭合配对的引号也保持为文本。在带引号的参数内,同一引号字符前的反斜杠让它保持为文本,所以 `/review "the \"fast\" path"` 提供 `the "fast" path`;其他反斜杠按输入保留。

<a id="choose-where-it-loads"></a>

## 添加到 Pi

把模板放进用户或项目的 prompts 目录。惯例的提示词目录只加载直接的 `.md` 子文件。

设置和包可以选择嵌套的 Markdown 文件;包清单可以用显式路径和 glob 收窄发现范围。这些选项见[设置](settings.md)和 [Pi 包](packages.md)。

项目模板在授予信任后成为编辑器里的命令。信任不熟悉的项目之前,先审查它们的内容。见[安全](security.md)。