# 用主题自定义 Pi

主题控制 Pi 在交互模式和 HTML 导出中使用的颜色。Pi 内置 `system`、`dark` 和 `light` 主题。你可以选定一个主题、跟随终端的浅色或深色外观,或创建自己的配色。

## 使用终端的颜色

`system` 主题是默认值。它从你的终端主题构建 Pi 的颜色,Pi 因此与终端保持一致,而不是自带一套配色:

- Pi 查询终端的默认前景色和背景色,以及它的 16 种 ANSI 颜色。
- 每个 Pi 颜色的色相取自一种 ANSI 颜色,例如错误用红色、链接用蓝色。
- Pi 设定每个颜色的亮度,使其与背景保持最低对比度。正文文字在背景和所有面板上都至少保持 4.5:1 的 WCAG 对比度。
- 终端在浅色和深色之间切换时,Pi 重新查询颜色并重建主题。

主题按终端上报的内容适配:

| 终端上报 | 结果 |
|---|---|
| 背景和 ANSI 颜色 | 取自终端配色,并针对实际背景调整。 |
| 只有背景 | Pi 自己的色相,针对实际背景调整。 |
| 什么都没有 | 使用 ANSI 颜色索引和终端默认颜色,由终端自行渲染。次要文字偏暗,面板没有背景色。 |

Pi 启动时向终端询问它的颜色。终端通常几毫秒内就会回答,Pi 在显示启动头之前最多等 100 ms。终端没有及时回答时,Pi 使用 ANSI 颜色兜底;颜色稍后到达(例如慢速 SSH 连接)时仍会应用。`system` 是保留名:同名的自定义主题会被忽略。

<a id="selecting-a-theme"></a>

## 选择主题

打开 `/settings`,选择**主题**。可以让所有终端外观用同一个主题,也可以为浅色和深色终端分别选择主题。

这个选择保存为 `theme` [设置](settings.md):

```json
{
  "theme": "dark"
}
```

没有 `theme` 设置时,Pi 使用 `system`。

自动模式先存浅色主题,后存深色主题:

```json
{
  "theme": "light/dark"
}
```

Pi 根据终端上报的前景和背景颜色判断它是浅色还是深色。终端不上报背景时,Pi 依次使用终端的浅色/深色通知、`COLORFGBG` 环境变量,最后是深色。同一个判断也用于选定浅色/深色对中的主题以及 `system` 的外观。自动模式生效时,终端上报外观变化,Pi 随之切换主题。主题名不能包含 `/`,Pi 为这种设置格式保留了它。

用 `--use-theme` 为单次调用选择初始主题,不改保存的设置:

```bash
pi --use-theme light
pi --use-theme light/dark
```

命令行选项见 [CLI 资源](cli.md)。

## 创建自定义主题

复制一个[内置主题](https://github.com/earendil-works/pi/tree/main/packages/coding-agent/src/modes/interactive/theme),或新建符合 [schema](https://pi.dev/schemas/theme.schema.json)的 JSON 文件。内置主题使用 OKHSL 颜色,并为多个角色共用的颜色定义了变量,因此可以直接调整色相、饱和度或亮度。

1. 把文件保存为 `<agent-dir>/themes/my-theme.json`。agent 目录默认为 `~/.pi/agent`。
2. 把它的 `name` 设为 `my-theme`。
3. 修改 `vars` 和 `colors` 中的值。
4. 通过 `/settings` 选择 `my-theme`。

用主题名作文件名。Pi 只从 `<agent-dir>/themes/<name>.json` 热重载当前用户主题。从其他来源添加或更改主题后运行 `/reload`。

## 了解主题文件

| 属性 | 必需 | 作用 |
|---|---|---|
| `$schema` | 否 | 按 Pi 发布的 schema 启用编辑器校验和补全。 |
| `name` | 是 | 在选择器和设置中标识主题。必须唯一,不能包含 `/`,也不能是 `system`。 |
| `appearance` | 否 | `"dark"` 或 `"light"`:主题为其设计的背景。省略时,Pi 从主题颜色检测。 |
| `vars` | 否 | 定义可复用的颜色值。变量可以引用其他变量。 |
| `colors` | 是 | 为终端界面角色分配颜色。schema 标明了必需和可选的角色。 |
| `export` | 否 | 覆盖 HTML 导出中的页面和面板背景。 |

主题对象是严格的:只接受有文档的顶层字段和颜色 token。可复用的自定义颜色定义在 `vars` 下;`colors` 或 `export` 下的自定义键和额外的顶层元数据会被拒绝。

一种颜色可以写成六种形式:

| 形式 | 示例 | 含义 |
|---|---|---|
| RGB 十六进制 | `"#0af"` 或 `"#00aaff"` | 三位或六位的 sRGB 颜色。 |
| OKLCH | `"oklch(62% 0.1 200)"` | 感知亮度、彩度和色相。 |
| OKHSL | `"okhsl(250 60% 55%)"` | 色相、饱和度和亮度。饱和度相对于该色相和亮度下 sRGB 色域允许的最大值,因此每个值都在色域内,相同饱和度看起来同样鲜艳。 |
| 256 色索引 | `39` | `0` 到 `255` 的 ANSI 配色索引。 |
| 变量引用 | `"primary"` | `vars` 中某个条目的值。 |
| 终端默认值 | `""` | 终端的默认前景或背景色。 |

终端默认颜色按终端自身的颜色渲染。Pi 需要具体值时(如 HTML 导出或扩展的颜色计算),使用终端上报的默认颜色,或根据主题外观猜测的黑/白。

Pi 会解析链式的变量引用。缺失的变量或循环引用会让主题无效。可用时 Pi 使用真彩色,把 OKLCH 映射到 sRGB 色域,并为 256 色终端近似颜色。HTML 导出把 OKHSL 值转换为十六进制,因为 CSS 不支持它们。颜色与源值不符时,检查终端的真彩色检测和对比度设置。见[终端配置](terminal-setup.md)。

确切的属性、必需的颜色和接受的值类型见[主题 JSON schema](https://pi.dev/schemas/theme.schema.json)。

启动和 `/reload` 期间,Pi 会报告无效的主题文件。

## 找到要修改的颜色

主题颜色描述的是界面角色,而不是单个组件。用这些分组找到 schema 的相关部分:

| 区域 | 颜色名 |
|---|---|
| 通用界面 | `accent`, `border*`, `text`, `muted`, `dim`, `success`, `error`, `warning` |
| 选择与全屏 | `selectedBg`, `searchMatch*`, `scrollbar*` |
| 消息 | `userMessage*`, `customMessage*`, `thinkingText` |
| 工具执行 | `toolPendingBg`, `toolSuccessBg`, `toolErrorBg`, `toolTitle`, `toolOutput` |
| Markdown | `md*` |
| 工具 diff | `toolDiff*` |
| 语法高亮 | `syntax*` |
| 编辑器模式 | `thinking*`, `bashMode` |
| HTML 导出 | `export.pageBg`, `export.cardBg`, `export.infoBg` |

schema 是格式参考。内置主题提供完整的值,可以复制后调整。

五种颜色是可选的,省略时继承另一种颜色:

| 可选颜色 | 回退到 |
|---|---|
| `scrollbarTrack` | `muted` |
| `scrollbarThumb` | `text` |
| `searchMatchBg` | `selectedBg` |
| `searchMatchText` | `text` |
| `thinkingMax` | `thinkingXhigh` |

省略 `export` 颜色时,Pi 从 `userMessageBg` 推导 HTML 页面和面板背景。

## 从项目或包加载主题

把项目主题放在 `.pi/themes/`。项目主题只在授予[项目信任](security.md)后加载。

也可以通过 `themes` 设置加载主题文件和目录,或用 Pi 包分发。见[配置](configuration.md)、[设置](settings.md)和 [Pi 包](packages.md)。

每个加载的主题必须有唯一的名称。重复的名称会被 Pi 报告为资源冲突。