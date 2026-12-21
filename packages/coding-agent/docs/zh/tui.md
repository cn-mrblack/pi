# 终端 UI

`@earendil-works/pi-tui` 提供 Pi 使用的终端组件系统。内置对话框、通知、状态文本和部件不满足所需交互时,扩展使用它。

从[扩展](extensions.md)的 `ctx.ui` 方法开始入手。只有当 UI 需要自己的渲染、键盘或鼠标输入、焦点、布局或生命周期时,才构建自定义组件。

## 选择集成点

| 需求 | 使用 |
|---|---|
| 选择、确认、输入或多行编辑器 | `ctx.ui.select()`、`confirm()`、`input()` 或 `editor()` |
| 非阻塞反馈 | `ctx.ui.notify()` 或 `setStatus()` |
| 编辑器附近的持久内容 | `ctx.ui.setWidget()` |
| 替换头部、底栏或编辑器 | 对应的 `ctx.ui` 部件工厂 |
| 临时交互屏幕或覆盖层 | `ctx.ui.custom()` |
| 工具或会话条目的自定义渲染 | 扩展渲染器 |

这些 API 在需要时接收 Pi 的活动主题和键绑定。不要在扩展内创建第二个终端渲染器。

## 理解组件模型

一个组件为给定的可用宽度渲染一组终端行。它可以处理键盘和鼠标输入,并在状态或依赖主题的内容变化时让缓存输出失效。

把 `render()` 返回的行当作只读,子类中的 `super.render()` 也一样。`Container`、`Box`、`Text` 和 `Markdown` 等内置组件在没有变化时返回同一个缓存数组,原地修改它会破坏后续帧。先复制,例如 `const lines = [...super.render(width)]`,开销大时再缓存结果。输出变化时返回新数组:父级会复用未变化的数组而不再读它。

每条渲染出的行都必须放进给定的宽度内。按可见终端列数测量而不是字符串长度,因为 ANSI 转义、宽字符、emoji 和组合字符都会改变显示宽度。

用 `visibleWidth()`、`truncateToWidth()`、`sliceByColumn()` 和 `wrapTextWithAnsi()`,不要自己实现终端宽度处理。Pi 在每行之后重置样式和超链接,因此每条渲染出的行都要重新应用样式。

改变组件状态后,让受影响的组件失效,并调用注入的 `tui.requestRender()`。TUI 会合并渲染请求并更新终端。

## 组合内置组件

这个包为常见布局和控件提供组件:

- `Text`、`Markdown`、`Image` 和 `TruncatedText` 渲染内容。
- `Container`、`VStack`、`HStack`、`Box` 和 `Spacer` 组合布局。
- `Input` 和 `Editor` 接收文本。
- `SelectList` 和 `SettingsList` 实现可搜索选择和设置流程。
- `ScrollView` 提供有边界的滚动视口。
- `Loader` 和 `CancellableLoader` 报告进行中的工作。
- `MouseRegion` 在另一个部件周围添加指针行为。

优先使用这些组件,而不是重建选择、滚动、文本编辑或宽度处理。扩展示例展示了如何把它们与 Pi 的边框和主题结合。

## 处理键盘输入和焦点

终端键盘输入用 `matchesKey()` 和 `Key`。解析器考虑了支持的终端协议和按键修饰符。扩展部件应使用注入的 `KeybindingsManager` 实现可配置的应用操作。

显示文本光标的组件应实现 `Focusable`,并把 `CURSOR_MARKER` 放在其视觉光标紧前面。用 `renderFakeCursor()` 包裹光标单元格,TUI 就以反显绘制它,或在显示硬件光标时把它藏在 `CURSOR_MARKER` 之后。TUI 用该标记为输入法编辑器定位硬件光标。

包裹 `Input` 或 `Editor` 的容器必须把自身的 `focused` 状态传给该子项。不传递时,中文、日文、韩文等 IME 候选窗口可能出现在错误的屏幕位置。

替换主编辑器时,扩展 Pi 的 `CustomEditor`。它保留了应用快捷键和代理控制。

把编辑器未接管的按键转发给基类实现;清除自定义编辑器工厂即恢复默认值。

## 处理鼠标输入

全屏模式把归一化的鼠标事件路由到组件。处理器可以标记事件已处理、捕获拖拽序列、请求焦点或请求渲染。

未处理的滚轮事件滚动最近的 `ScrollView`。未处理的主键拖拽仍可用于选择对话记录。OSC 8 链接优先于外层的点击区域。

普通模式把鼠标输入留给终端,因为回滚历史归终端所有。即使全屏有鼠标输入,每个交互也要设计键盘路径。

## 使用自定义屏幕和覆盖层

`ctx.ui.custom()` 临时把一个组件交给它控制交互区域,并在该组件调用传入的完成回调时结束。

### 构建最小自定义屏幕

这个完整的扩展展示了自定义组件的生命周期:在给定的宽度内渲染、使用注入的键绑定、状态变化后让缓存输出失效、请求渲染,并通过 `done()` 结束。

```typescript
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";

export default function (pi: ExtensionAPI) {
  pi.registerCommand("pick-target", {
    description: "Pick a deployment target",
    handler: async (_args, ctx) => {
      if (ctx.mode !== "tui") {
        ctx.ui.notify("pick-target requires interactive mode", "error");
        return;
      }

      const choices = ["development", "staging", "production"];
      const selected = await ctx.ui.custom<string | undefined>((tui, theme, keybindings, done) => {
        let selectedIndex = 0;
        let cachedWidth: number | undefined;
        let cachedLines: string[] | undefined;

        const invalidate = () => {
          cachedWidth = undefined;
          cachedLines = undefined;
        };

        return {
          render(width: number): string[] {
            if (cachedLines && cachedWidth === width) return cachedLines;

            cachedWidth = width;
            cachedLines = [
              theme.fg("accent", "Choose a deployment target"),
              ...choices.map((choice, index) => `${index === selectedIndex ? "> " : "  "}${choice}`),
              theme.fg("dim", "up/down move, enter selects, escape cancels"),
            ].map((line) => truncateToWidth(line, width));
            return cachedLines;
          },
          handleInput(data: string): void {
            if (keybindings.matches(data, "tui.select.up")) {
              selectedIndex = (selectedIndex - 1 + choices.length) % choices.length;
            } else if (keybindings.matches(data, "tui.select.down")) {
              selectedIndex = (selectedIndex + 1) % choices.length;
            } else if (keybindings.matches(data, "tui.select.confirm")) {
              done(choices[selectedIndex]);
              return;
            } else if (keybindings.matches(data, "tui.select.cancel")) {
              done(undefined);
              return;
            } else {
              return;
            }

            invalidate();
            tui.requestRender();
          },
          invalidate,
        };
      });

      if (selected) ctx.ui.notify(`Selected ${selected}`, "info");
    },
  });
}
```

这个组件不显示文本光标,因此不需要 `Focusable`。包含 `Input` 或 `Editor` 的组件必须实现 `Focusable`,并把它的 `focused` 值传给该子项。

自定义组件不会把 pi 报告为在等用户,因为 `ctx.ui.custom()` 也承载加载器和其他非阻塞 UI。组件等待回答时,传入 `blocked: { kind: "question", message: "Pick a color" }`,让支持[程序状态](terminal-setup.md)的终端把 pi 显示为 blocked。`kind` 是 `"question"`、`"permission"` 或 `"auth"`。内联组件在可见期间报告 blocked:替换它显示的更新对话框或组件会报告自己的状态。覆盖层从显示起报告 blocked,直到它调用 `done()`,包括被 `setHidden()` 隐藏或被另一个覆盖层遮挡时。多个阻塞提示同时打开时,由最近显示的那个提供 `kind` 和 `message`。

传入 `overlay: true` 画在已有内容之上。覆盖层选项控制尺寸、锚点、偏移、边距和响应式可见性。交互保持活动期间,覆盖层句柄可以改变焦点,或用 `setHidden()` 临时隐藏和显示它。

获得焦点的覆盖层在普通渲染之间保留输入所有权。需要在覆盖层仍可见时把输入交给别的组件,就通过句柄显式释放或重定向焦点。

把每个自定义组件实例看作属于一次交互。重新开始那次交互时创建新实例。

用传给部件工厂的完成回调结束交互。它结束 `ctx.ui.custom()` 的 promise 并销毁该组件。不要对 `ctx.ui.custom()` 创建的覆盖层调用 `OverlayHandle.hide()`。

定位、堆叠、焦点、响应式可见性和动画行为见 [`overlay-qa-tests.ts`](../../examples/extensions/overlay-qa-tests.ts)。

## 正确应用主题

使用传给扩展或组件回调的主题。主题辅助函数为 accent、弱化文本、成功、警告、错误、工具输出和 Markdown 等语义颜色生成带 ANSI 样式的字符串。

用 `theme.style()` 把前景色、背景色与文本属性组合:

```typescript
return new Text(
  theme.style("Done!", {
    fg: "success",
    bg: "toolSuccessBg",
    bold: true,
  }),
  0,
  0,
);
```

样式颜色可以是语义主题标记或具体的 `Color`。前景标记用作 `fg`,背景标记用作 `bg`;要把某个标记的颜色用在另一个位置,传入它的具体颜色,例如 `{ fg: theme.colors.userMessageBg }`。通过 `theme.colors` 访问具体颜色,需要颜色运算时使用 `@earendil-works/pi-tui` 的 `mixColors()` 等工具。主题设为终端默认值的标记按终端自己的颜色渲染;`theme.colors` 报告终端为它们宣布的颜色,终端没有宣布时给出一个猜测值。用 `theme.appearance`(`"dark"` 或 `"light"`)决定,例如该提亮还是压暗某个颜色。Pi 根据终端能力把结果转换为真彩或 256 色输出。主题标记每个主题只转换一次;尽量在渲染路径之外计算具体颜色。

现有的 `theme.fg()` 和 `theme.bg()` 辅助函数仍可用于应用单个语义颜色。

不要永久存储带主题颜色的字符串,除非 `invalidate()` 会重建它们。主题变化会清空渲染缓存,但无法移除嵌在应用状态里的旧 ANSI 颜色。

渲染期间求值的主题回调不需要特殊重建。无状态组件也可以在每次渲染时计算带主题的输出。

用[主题](themes.md)创建终端调色板。渲染需要匹配当前应用主题的 Markdown 时,用 Pi 的 `getMarkdownTheme()`。

## 保持渲染流畅

渲染运行在交互路径上。按宽度和内容缓存开销大的布局和高亮工作,然后在 `invalidate()` 中清空该缓存。

让默认视图紧凑,通过展开或专门的屏幕展示细节。自定义工具渲染时处理部分结果,能在安全更新时复用上一个组件。

排查渲染问题时用 `PI_TUI_WRITE_LOG` 捕获原始 ANSI 流。测试窄宽度、宽字符、尺寸变化事件、主题变化、焦点切换,以及普通和全屏两种模式。

## 示例与源码

纳入检查的扩展示例覆盖了主要模式:

- [`preset.ts`](../../examples/extensions/preset.ts) 和 [`tools.ts`](../../examples/extensions/tools.ts)使用选择和设置列表。
- [`qna.ts`](../../examples/extensions/qna.ts)使用可取消的异步 UI。
- [`modal-editor.ts`](../../examples/extensions/modal-editor.ts)替换编辑器。
- [`custom-footer.ts`](../../examples/extensions/custom-footer.ts)替换底栏。
- [`widget-placement.ts`](../../examples/extensions/widget-placement.ts)在编辑器周围放置持久内容。
- [`doom-overlay/`](../../examples/extensions/doom-overlay/)演示持续渲染的覆盖层。

公开导出定义在 [`packages/tui/src/index.ts`](https://github.com/earendil-works/pi/blob/main/packages/tui/src/index.ts)。扩展生命周期、状态、工具、事件和模式行为见[扩展](extensions.md)。