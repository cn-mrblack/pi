# @earendil-works/pi-tui

[English](README.en.md) | [简体中文](README.md)

极简的终端 UI 框架,通过差分渲染和同步输出实现无闪烁的交互式 CLI 应用。

## 特性

- **可互换的渲染器**:共享 `TUI` 接口,提供主屏幕与备用屏幕两种实现
- **差分渲染**:只更新变化的行或视口行
- **应用自有的滚动**:备用屏幕视口支持鼠标、触控板和键盘导航
- **同步输出**:使用 CSI 2026 做原子化屏幕更新(无闪烁)
- **括号粘贴模式**:用标记正确处理超过 10 行的大段粘贴
- **基于组件**:简单的 Component 接口,带 `render()` 方法
- **主题支持**:组件接受主题接口,方便自定义样式
- **内置组件**:Text、TruncatedText、Input、Editor、Markdown、Loader、SelectList、SettingsList、MouseRegion、Spacer、Image、Box、Container、VStack、HStack、ScrollView
- **内联图片**:在支持 Kitty 或 iTerm2 图形协议的终端里渲染图片
- **自动补全支持**:文件路径和斜杠命令

## 快速开始

```typescript
import { type TUI, Text, Editor, ProcessTerminal, TuiMainScreen, matchesKey } from "@earendil-works/pi-tui";

// Create terminal
const terminal = new ProcessTerminal();

// Create the default main-screen renderer through the shared TUI interface
const tui: TUI = new TuiMainScreen(terminal);

// Add components
tui.addChild(new Text("Welcome to my app!"));

import { defaultEditorTheme as editorTheme } from './test/test-themes.ts';
const editor = new Editor(tui, editorTheme);
editor.onSubmit = (text) => {
  console.log("Submitted:", text);
  tui.addChild(new Text(`You said: ${text}`));
};
tui.addChild(editor);

// Focus the editor so it receives keyboard input
tui.setFocus(editor);

// In raw mode Ctrl+C doesn't send SIGINT — intercept it here to allow exit
tui.addInputListener((data) => {
  if (matchesKey(data, 'ctrl+c')) {
    tui.stop();
    process.exit(0);
  }
});

// Start
tui.start();
```

## 核心 API

### `TUI` 接口与渲染器

`TUI` 是组件管理、焦点、覆盖层、输入、生命周期、终端查询和渲染的共享接口。只在构建应用时选定具体渲染器:

- `TuiMainScreen` 渲染进主终端缓冲区,保留终端回滚历史。
- `TuiAltScreen` 在备用终端缓冲区里渲染固定高度的视口,滚动由应用自己管理。停止时它恢复主缓冲区并打印完整的最终文档。

```typescript
import { type TUI, TuiAltScreen, TuiMainScreen } from "@earendil-works/pi-tui";

const tui: TUI = new TuiMainScreen(terminal);
// To use an application-owned viewport in the alternate terminal buffer instead:
// const tui: TUI = new TuiAltScreen(terminal);

tui.addChild(component);
tui.removeChild(component);
tui.start();
tui.stop();
tui.requestRender(); // Request a re-render

// Global debug key handler (Shift+Ctrl+D)
tui.onDebug = () => console.log("Debug triggered");
```

### 颜色与终端样式

颜色是可以在终端渲染前转换或混合的值:

```typescript
import {
  colorToRgb,
  foregroundAnsi,
  getTerminalColorMode,
  mixColors,
  parseColor,
  rgbColor,
  styleText,
} from "@earendil-works/pi-tui";

const accent = parseColor("oklch(70% 0.12 220)");
const background = parseColor("#20242a");
const foreground = mixColors(accent, background, 0.2);

const text = styleText(
  "Ready",
  { fg: foreground, bg: background, bold: true },
  getTerminalColorMode(),
);
```

`Color` 是索引 ANSI 颜色、sRGB 颜色或 OKLCH 颜色。每种颜色都能转成 sRGB,所以 `mixColors()` 这类颜色运算总能工作。索引 0-15 跟随用户的终端调色板,它们的 sRGB 值是近似值。`styleText()` 根据请求的终端模式把颜色转成 truecolor 或 256 色输出。

`parseColor()` 也接受 OKHSL,如 `okhsl(250 60% 55%)`;`okhslColor()` 在代码里构造它,`colorToOkhsl()` 读取任意颜色的 OKHSL 通道。OKHSL 的饱和度是相对于该色相和亮度下 sRGB 色域允许的最大值,所以每个值都在色域内,相同饱和度在不同色相下看起来一样鲜艳。OKHSL 颜色在创建时就转成 sRGB。

转换不做缓存。OKLCH 颜色(尤其是超出 sRGB 色域的)比 sRGB 或索引颜色的转换代价更高。对每次渲染都用的颜色,转换一次并复用结果:

```typescript
const { r, g, b } = colorToRgb(mixColors(accent, background, 0.2));
const foreground = rgbColor(r, g, b); // cheap to render repeatedly
const foregroundCode = foregroundAnsi(foreground, getTerminalColorMode());
```

### 备用屏幕视口布局

`TuiAltScreen` 可以渲染显式的终端高度布局。`VStack` 和 `HStack` 分配受约束的区域,`ScrollView` 为一个区域管理滚动。这些语义在 `TuiMainScreen` 上有意不可用,因为那里回滚历史归终端所有。

```typescript
import {
  Container,
  isViewportTUI,
  ScrollView,
  Text,
  VStack,
} from "@earendil-works/pi-tui";

const transcript = new Container();
transcript.addChild(new Text("History"));

const editorAndFooter = new VStack([
  editor,
  new Text("status"),
]);

if (isViewportTUI(tui)) {
  tui.setLayoutRoot(new VStack([
    {
      component: new ScrollView(transcript, {
        follow: "end",
        primary: true,
        overscroll: "chain",
      }),
      basis: 0,
      grow: 1,
      minSize: 1,
    },
    {
      component: editorAndFooter,
      basis: "auto",
      shrink: 1,
      minSize: 1,
    },
  ]));
}
```

Stack 条目支持 `basis`、`grow`、`shrink`、`minSize`、`maxSize` 和响应式 `visible` 回调。鼠标滚轮输入作用于指针下方的滚动视图,未用完的增量默认链式传给外层滚动视图。主滚动视图接收备用屏幕的键盘导航动作,以及覆盖在非可滚动区域上的滚轮输入。它还能在 OSC 133 语义提示符标记之间跳转,与常见终端提示符导航快捷键一致。按 `Ctrl+Shift+F` 打开或关闭它的带边框搜索面板。面板显示配置的上一个/下一个快捷键并提供可点击的箭头控件;默认情况下,`Enter`/`Ctrl+G` 和 `Shift+Enter`/`Ctrl+Shift+G` 在匹配项之间移动,`Escape` 也会关闭搜索。`TuiAltScreenOptions.searchMatchStyle` 和 `searchCurrentMatchStyle` 自定义匹配高亮,`searchNavigationButtonStyle` 给每个箭头按钮设置样式并接收其悬停状态。`TuiAltScreenOptions.scrollToEndIndicator` 在 `follow: "end"` 的主滚动视图滚离末尾时,在其最后一行渲染一个居中的可点击标签;点击它恢复跟随末尾。

布局几何在每次请求的帧时重建。有状态的组件被保留,它们已有的渲染行缓存仍然有效。直接对这些布局组件调用 `render(width)` 会产生一个无界文档;备用屏幕模式恢复主屏时也用到它。

### 覆盖层

覆盖层把组件渲染在现有内容之上而不替换它们。适合对话框、菜单和模态 UI。

```typescript
// Show overlay with default options (centered, max 80 cols)
const handle = tui.showOverlay(component);

// Show overlay with custom positioning and sizing
// Values can be numbers (absolute) or percentage strings (e.g., "50%")
const handle = tui.showOverlay(component, {
  // Sizing
  width: 60,              // Fixed width in columns
  width: "80%",           // Width as percentage of terminal
  minWidth: 40,           // Minimum width floor
  maxHeight: 20,          // Maximum height in rows
  maxHeight: "50%",       // Maximum height as percentage of terminal

  // Anchor-based positioning (default: 'center')
  anchor: 'bottom-right', // Position relative to anchor point
  offsetX: 2,             // Horizontal offset from anchor
  offsetY: -1,            // Vertical offset from anchor

  // Percentage-based positioning (alternative to anchor)
  row: "25%",             // Vertical position (0%=top, 100%=bottom)
  col: "50%",             // Horizontal position (0%=left, 100%=right)

  // Absolute positioning (overrides anchor/percent)
  row: 5,                 // Exact row position
  col: 10,                // Exact column position

  // Margin from terminal edges
  margin: 2,              // All sides
  margin: { top: 1, right: 2, bottom: 1, left: 2 },

  // Responsive visibility
  visible: (termWidth, termHeight) => termWidth >= 100  // Hide on narrow terminals

  // Focus behavior
  nonCapturing: true       // Don't auto-focus when shown
});

// OverlayHandle methods
handle.hide();              // Permanently remove the overlay
handle.setHidden(true);     // Temporarily hide (can show again)
handle.setHidden(false);    // Show again after hiding
handle.isHidden();          // Check if temporarily hidden
handle.focus();             // Focus and bring to visual front
handle.unfocus();           // Release focus to normal fallback
handle.unfocus({ target: baseComponent }); // Release this overlay to a specific component
handle.unfocus({ target: null });   // Release this overlay and leave focus empty
handle.isFocused();         // Check if overlay has focus
handle.getBounds();         // Get last rendered terminal-relative bounds

handle.unfocus();
// Overlay loses focus; TUI falls back to another visible capturing overlay or the previous focus target.

handle.unfocus({ target: null });
// Overlay loses focus; no component receives input until focus is set again.

// A focused visible overlay reclaims keyboard input after temporary replacement UI
// releases focus. If you want a specific component to receive input while overlays remain
// visible, call handle.unfocus({ target: component }).

// Hide topmost overlay
tui.hideOverlay();

// Check if any visible overlay is active
tui.hasOverlay();
```

**锚点取值**:`'center'`、`'top-left'`、`'top-right'`、`'bottom-left'`、`'bottom-right'`、`'top-center'`、`'bottom-center'`、`'left-center'`、`'right-center'`

**解析顺序**:
1. 宽度计算后把 `minWidth` 作为下限应用
2. 定位上:绝对 `row`/`col` > 百分比 `row`/`col` > `anchor`
3. `margin` 把最终位置钳制在终端边界内
4. `visible` 回调控制覆盖层是否渲染(每帧调用)

### Component 接口

所有组件都实现:

```typescript
interface Component {
  render(width: number): readonly string[];
  handleInput?(data: string): void;
  handleMouse?(event: TuiMouseEvent): TuiMouseEventResult | undefined;
  capturesViewportInput?: boolean;
  invalidate(): void;
}
```

| 方法 | 描述 |
|--------|-------------|
| `render(width)` | 返回字符串数组,每行一个。每一行**不得超过 `width`**,否则 TUI 会报错。用 `truncateToWidth()` 或手动换行来保证这一点。结果是只读的:`Container`、`Box`、`Text`、`Markdown` 等组件在没有变化时返回同一个缓存数组。修改前先复制,例如 `[...super.render(width)]`。 |
| `handleInput?(data)` | 组件获得焦点并收到键盘输入时调用。`data` 字符串包含原始终端输入(可能含 ANSI 转义序列)。 |
| `handleMouse?(event)` | `TuiAltScreen` 针对该组件的归一化指针输入时调用。 |
| `capturesViewportInput?` | 组件有焦点时为 true,`TuiAltScreen` 会把它的视口滚动和提示符跳转键(`tui.altScreen.*`,搜索除外)交给它,而不是像处理聚焦覆盖层那样滚动视口。自动补全打开时由 `SelectList`、`SettingsList` 和 `Editor` 设置,使 PageUp/PageDown 移动选中项。只检查获得焦点的组件:把输入转发给列表的包装组件必须自己暴露列表的值。用 `getSelectPageIndex(keybindings, data, selectedIndex, itemCount, pageSize)` 计算新选中项。 |
| `invalidate()` | 必需。清除所有缓存的渲染状态,让下一次 `render()` 从头开始。没有缓存渲染状态的组件可以用空实现。 |

TUI 在每条渲染出的行末尾追加完整的 SGR 重置和 OSC 8 重置。样式不跨行保留。如果输出带样式的多行文本,要逐行重新应用样式,或用 `wrapTextWithAnsi()` 让每个换行后的行都保留样式。

### 鼠标输入

`TuiAltScreen` 归一化 SGR 鼠标输入,并对组件和覆盖层做命中测试。事件包含组件局部的 `x`/`y`、绝对的 `screenX`/`screenY`、边界、按键、修饰键、点击次数和滚轮增量。`TuiMainScreen` 不捕获鼠标输入,因为终端拥有自己的回滚历史。

```typescript
import type { TuiMouseEvent, TuiMouseEventResult } from "@earendil-works/pi-tui";

handleMouse(event: TuiMouseEvent): TuiMouseEventResult | undefined {
  if (event.type === "click" && event.button === "left") {
    this.expanded = !this.expanded;
    return { handled: true };
  }
  if (event.type === "press" && event.button === "left") {
    return { handled: true, capture: true, focus: true };
  }
  if (event.type === "drag") {
    this.updateFromPointer(event.x, event.y);
    return { handled: true, render: true };
  }
  return undefined;
}
```

返回 `handled` 会抑制渲染器层面的回退行为。`capture` 让后续的拖动和释放事件继续路由到同一个组件。`focus` 请求键盘焦点。可选的 `render` 标志控制是否重绘:press、click、drag 和滚轮默认重绘;move 和 release 不重绘。悬停状态发生了可见变化时设 `render: true`,处理了但无操作时设 `render: false`。渲染请求会被合并,终端输出仍是差分的。

未处理的手势保留备用屏幕的默认行为:滚轮输入滚动最近的 `ScrollView` 并把用不完的增量链式传出;主键拖动选择文本;OSC 8 链接先于父级点击处理器打开;未处理的右键保留配置的粘贴行为。只有在 press/release 完成且没有拖动时才发出 click。

用 `MouseRegion` 在不改变组件渲染的情况下添加鼠标行为:

```typescript
const collapsible = new MouseRegion(content, (event) => {
  if (event.type !== "click" || event.button !== "left") return undefined;
  expanded = !expanded;
  return { handled: true };
});
```

`Container` 和 `Box` 用最近渲染帧记录的几何把事件路由给嵌套子组件,所以指针移动不会为了做命中测试而重绘子组件。显式的 `VStack`、`HStack` 和 `ScrollView` 布局直接使用备用屏幕的布局帧。

### Focusable 接口(IME 支持)

显示文本光标并需要 IME(输入法编辑器)支持的组件应实现 `Focusable` 接口:

```typescript
import { CURSOR_MARKER, type Component, type Focusable, renderFakeCursor } from "@earendil-works/pi-tui";

class MyInput implements Component, Focusable {
  focused: boolean = false;  // Set by TUI when focus changes
  
  render(width: number): string[] {
    const marker = this.focused ? CURSOR_MARKER : "";
    // Emit marker right before the fake cursor
    return [`> ${beforeCursor}${marker}${renderFakeCursor(atCursor)}${afterCursor}`];
  }

  invalidate(): void {}
}
```

`Focusable` 组件获得焦点时,TUI:
1. 把组件的 `focused` 设为 `true`
2. 在渲染输出中扫描 `CURSOR_MARKER`(零宽 APC 转义序列)
3. 把硬件终端光标定位到该位置
4. 只在启用 `showHardwareCursor` 时显示硬件光标

`renderFakeCursor()` 用零宽标记包住光标单元格。TUI 把它们渲染成反显。启用 `showHardwareCursor` 后,TUI 会移除紧跟在 `CURSOR_MARKER` 后面的假光标,让聚焦的组件只显示终端光标。前面没有 `CURSOR_MARKER` 的假光标保持可见。

硬件光标默认隐藏。这样保留了假光标的渲染,同时仍为用隐藏光标跟踪 IME 候选窗口的终端定位硬件光标。有些终端需要可见的硬件光标来定位 IME;用渲染器构造函数的 `showHardwareCursor` 参数或 `setShowHardwareCursor(true)` 启用它。内置组件 `Editor` 和 `Input` 已经实现了这个接口。

**带嵌入式输入框的容器组件:**当容器组件(对话框、选择器等)包含 `Input` 或 `Editor` 子组件时,容器必须实现 `Focusable` 并把焦点状态传播给子组件:

```typescript
import { Container, type Focusable, Input } from "@earendil-works/pi-tui";

class SearchDialog extends Container implements Focusable {
  private searchInput: Input;

  // Propagate focus to child input for IME cursor positioning
  private _focused = false;
  get focused(): boolean { return this._focused; }
  set focused(value: boolean) {
    this._focused = value;
    this.searchInput.focused = value;
  }

  constructor() {
    super();
    this.searchInput = new Input();
    this.addChild(this.searchInput);
  }
}
```

不做这种传播,用 IME(中文、日文、韩文等)输入时候选窗口会出现在错误的位置。

## 内置组件

### Container

分组子组件。

```typescript
const container = new Container();
container.addChild(component);
container.removeChild(component);
```

### Box

给所有子组件应用内边距和背景色的容器。

```typescript
const box = new Box(
  1,                              // paddingX (default: 1)
  1,                              // paddingY (default: 1)
  (text) => chalk.bgGray(text)   // optional background function
);
box.addChild(new Text("Content"));
box.setBgFn((text) => chalk.bgBlue(text));  // Change background dynamically
```

box 会保留它绘制的行,直到其子组件、宽度、内边距或背景函数变化。一个输出会自行变化的背景函数(比如读取当前主题的)在 `setBgFn()` 或 `invalidate()` 之前不会再次被调用。

### Text

显示多行文本,支持自动换行和内边距。

```typescript
const text = new Text(
  "Hello World",                  // text content
  1,                              // paddingX (default: 1)
  1,                              // paddingY (default: 1)
  (text) => chalk.bgGray(text)   // optional background function
);
text.setText("Updated text");
text.setCustomBgFn((text) => chalk.bgBlue(text));
```

### TruncatedText

单行文本,截断以适应视口宽度。适合状态行和表头。

```typescript
const truncated = new TruncatedText(
  "This is a very long line that will be truncated...",
  0,  // paddingX (default: 0)
  0   // paddingY (default: 0)
);
```

### Input

单行文本输入框,支持水平滚动。

```typescript
const input = new Input();
input.onSubmit = (value) => console.log(value);
input.setValue("initial");
input.getValue();
```

备用屏幕模式下点击会定位光标并让输入框获得键盘焦点。

**按键绑定:**
- `Enter` - 提交
- `Ctrl+A` / `Ctrl+E` - 行首/行尾
- `Ctrl+W` 或 `Alt+Backspace` - 向前删除一个单词
- `Ctrl+U` - 删除到行首
- `Ctrl+K` - 删除到行尾
- `Ctrl+Left` / `Ctrl+Right` - 按单词导航
- `Alt+Left` / `Alt+Right` - 按单词导航
- 方向键、Backspace、Delete 按预期工作

### Editor

多行文本编辑器,支持自动补全、文件补全、粘贴处理,以及内容超过终端高度时的垂直滚动。

```typescript
interface EditorTheme {
  borderColor: (str: string) => string;
  selectList: SelectListTheme;
}

interface EditorOptions {
  paddingX?: number;  // Horizontal padding (default: 0)
}

const editor = new Editor(tui, theme, options?);  // tui is required for height-aware scrolling
editor.onSubmit = (text) => console.log(text);
editor.onChange = (text) => console.log("Changed:", text);
editor.disableSubmit = true; // Disable submit temporarily
editor.setAutocompleteProvider(provider);
editor.borderColor = (s) => chalk.blue(s); // Change border dynamically
editor.setPaddingX(1); // Update horizontal padding dynamically
editor.getPaddingX();  // Get current padding
```

**特性:**
- 备用屏幕模式下点击定位光标,自动补全行可点击
- 多行编辑,支持自动换行
- 斜杠命令自动补全(输入 `/`)
- 文件路径自动补全(按 `Tab`)
- 大段粘贴处理(超过 10 行会生成 `[paste #1 +50 lines]` 标记)
- 编辑器上下的水平线
- 假光标渲染(隐藏真实光标)

**按键绑定:**
- `Enter` - 提交
- `Shift+Enter`、`Ctrl+Enter` 或 `Alt+Enter` - 新行(取决于终端,Alt+Enter 最可靠)
- `Tab` - 自动补全
- `Ctrl+K` - 删除到行尾
- `Ctrl+U` - 删除到行首
- `Ctrl+W` 或 `Alt+Backspace` - 向前删除一个单词
- `Alt+D` 或 `Alt+Delete` - 向后删除一个单词
- `Ctrl+A` / `Ctrl+E` - 行首/行尾
- `Ctrl+]` - 向后跳到某个字符(等待下一次按键,然后把光标移到它的首次出现处)
- `Ctrl+Alt+]` - 向前跳回某个字符
- 方向键、Backspace、Delete 按预期工作

### Markdown

渲染 markdown,支持语法高亮和主题。

```typescript
interface MarkdownTheme {
  heading: (text: string) => string;
  link: (text: string) => string;
  linkUrl: (text: string) => string;
  code: (text: string) => string;
  codeBlock: (text: string) => string;
  codeBlockBorder: (text: string) => string;
  quote: (text: string) => string;
  quoteBorder: (text: string) => string;
  hr: (text: string) => string;
  listBullet: (text: string) => string;
  bold: (text: string) => string;
  italic: (text: string) => string;
  strikethrough: (text: string) => string;
  underline: (text: string) => string;
  highlightCode?: (code: string, lang?: string) => string[];
}

interface DefaultTextStyle {
  color?: (text: string) => string;
  bgColor?: (text: string) => string;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  underline?: boolean;
}

const md = new Markdown(
  "# Hello\n\nSome **bold** text",
  1,              // paddingX
  1,              // paddingY
  theme,          // MarkdownTheme
  defaultStyle    // optional DefaultTextStyle
);
md.setText("Updated markdown");
```

**特性:**
- 标题、粗体、斜体、代码块、列表、链接、引用块
- HTML 标签按纯文本渲染
- 可选的语法高亮,通过 `highlightCode`
- 内边距支持
- 渲染缓存提升性能

### Loader

动画加载指示器。

```typescript
const loader = new Loader(
  tui,                              // TUI instance for render updates
  (s) => chalk.cyan(s),            // spinner color function
  (s) => chalk.gray(s),            // message color function
  "Loading..."                      // message (default: "Loading...")
);
loader.start();
loader.setMessage("Still loading...");
loader.stop();
```

### CancellableLoader

在 Loader 基础上增加 Escape 键处理和一个用于取消异步操作的 AbortSignal。

```typescript
const loader = new CancellableLoader(
  tui,                              // TUI instance for render updates
  (s) => chalk.cyan(s),            // spinner color function
  (s) => chalk.gray(s),            // message color function
  "Working..."                      // message
);
loader.onAbort = () => done(null); // Called when user presses Escape
doAsyncWork(loader.signal).then(done);
```

**属性:**
- `signal: AbortSignal` - 用户按 Escape 时中止
- `aborted: boolean` - loader 是否已被中止
- `onAbort?: () => void` - 用户按 Escape 时的回调

### SelectList

支持键盘导航的交互式选择列表。

```typescript
interface SelectItem {
  value: string;
  label: string;
  description?: string;
}

interface SelectListTheme {
  selectedPrefix: (text: string) => string;
  selectedText: (text: string) => string;
  description: (text: string) => string;
  scrollInfo: (text: string) => string;
  noMatch: (text: string) => string;
}

const list = new SelectList(
  [
    { value: "opt1", label: "Option 1", description: "First option" },
    { value: "opt2", label: "Option 2", description: "Second option" },
  ],
  5,      // maxVisible
  theme   // SelectListTheme
);

list.onSelect = (item) => console.log("Selected:", item);
list.onCancel = () => console.log("Cancelled");
list.onSelectionChange = (item) => console.log("Highlighted:", item);
list.setFilter("opt"); // Filter items
```

**操作:**
- 鼠标移动/滚轮:备用屏幕模式下高亮行
- 点击:选中一行
- 方向键:导航
- Enter:选中
- Escape:取消

### SettingsList

带值循环和子菜单的设置面板。

```typescript
interface SettingItem {
  id: string;
  label: string;
  description?: string;
  currentValue: string;
  values?: string[];  // If provided, Enter/Space cycles through these
  submenu?: (currentValue: string, done: (selectedValue?: string) => void) => Component;
}

interface SettingsListTheme {
  label: (text: string, selected: boolean) => string;
  value: (text: string, selected: boolean) => string;
  description: (text: string) => string;
  cursor: string;
  hint: (text: string) => string;
}

const settings = new SettingsList(
  [
    { id: "theme", label: "Theme", currentValue: "dark", values: ["dark", "light"] },
    { id: "model", label: "Model", currentValue: "gpt-4", submenu: (val, done) => modelSelector },
  ],
  10,      // maxVisible
  theme,   // SettingsListTheme
  (id, newValue) => console.log(`${id} changed to ${newValue}`),
  () => console.log("Cancelled")
);
settings.updateValue("theme", "light");
```

**操作:**
- 鼠标移动/滚轮:备用屏幕模式下高亮行
- 点击:激活一行
- 方向键:导航
- Enter/Space:激活(循环值或打开子菜单)
- Escape:取消

### Spacer

用于垂直间距的空行。

```typescript
const spacer = new Spacer(2); // 2 empty lines (default: 1)
```

### Image

在支持 Kitty 图形协议(Kitty、Ghostty、WezTerm)或 iTerm2 内联图片的终端里内联渲染图片。不支持的终端回退为文本占位符。

```typescript
interface ImageTheme {
  fallbackColor: (str: string) => string;
}

interface ImageOptions {
  maxWidthCells?: number;
  maxHeightCells?: number;
  filename?: string;
}

const image = new Image(
  base64Data,       // base64-encoded image data
  "image/png",      // MIME type
  theme,            // ImageTheme
  options           // optional ImageOptions
);
tui.addChild(image);
```

支持的格式:PNG、JPEG、GIF、WebP。尺寸自动从图片头解析。

#### 备用屏幕的图片兼容性

在实现了 Kitty 图形协议的终端(包括 Kitty 和 Ghostty)中,`TuiAltScreen` 支持内联图片和视口局部裁剪。iTerm2 的内联图片协议不提供删除已有放置或在滚动时裁剪其源内容的操作。为了防止过期图片残留在重绘后的内容上,`TuiAltScreen` 在 iTerm2 里把图片组件渲染成文本占位符。`TuiMainScreen` 照常渲染 iTerm2 内联图片。

## 自动补全

### CombinedAutocompleteProvider

同时支持斜杠命令和文件路径。

```typescript
import { CombinedAutocompleteProvider } from "@earendil-works/pi-tui";

const provider = new CombinedAutocompleteProvider(
  [
    { name: "help", description: "Show help" },
    { name: "clear", description: "Clear screen" },
    { name: "delete", description: "Delete last message" },
  ],
  process.cwd() // base path for file completion
);

editor.setAutocompleteProvider(provider);
```

**特性:**
- 输入 `/` 查看斜杠命令
- 按 `Tab` 补全文件路径
- 支持 `~/`、`./`、`../` 和 `@` 前缀
- `@` 启动模糊文件搜索(需要 `fd`)。它的条目设置 `trigger: "@"`:`Editor` 插入不带 `@` 的纯路径,进入目录后会在其中继续搜索,光标保持在该路径里

## 按键检测

用 `matchesKey()` 配合 `Key` 辅助函数检测键盘输入(支持 Kitty 键盘协议):

```typescript
import { matchesKey, Key } from "@earendil-works/pi-tui";

if (matchesKey(data, Key.ctrl("c"))) {
  process.exit(0);
}

if (matchesKey(data, Key.enter)) {
  submit();
} else if (matchesKey(data, Key.escape)) {
  cancel();
} else if (matchesKey(data, Key.up)) {
  moveUp();
}
```

**按键标识符**(用 `Key.*` 获得自动补全,或用字符串字面量):
- 基本键:`Key.enter`、`Key.escape`、`Key.tab`、`Key.space`、`Key.backspace`、`Key.delete`、`Key.home`、`Key.end`
- 方向键:`Key.up`、`Key.down`、`Key.left`、`Key.right`
- 带修饰键:`Key.ctrl("c")`、`Key.shift("tab")`、`Key.alt("left")`、`Key.ctrlShift("p")`
- 字符串格式也可以:`"enter"`、`"ctrl+c"`、`"shift+tab"`、`"ctrl+shift+p"`

## 渲染模式

`TuiMainScreen` 使用三种渲染策略:

1. **首次渲染**:输出全部行,不清空回滚历史
2. **宽度变化或视口上方内容变化**:清屏并完整重绘
3. **普通更新**:把光标移到第一个变化的行,清空到末尾,然后渲染变化的行

`TuiAltScreen` 拥有一个终端高度的视口。没有显式布局根时,它保留旧式的单文档滚动行为。用 `setLayoutRoot()` 后,`VStack`、`HStack` 和嵌套的 `ScrollView` 组件可以预留固定区域,并让受约束的区域独立滚动。它就地更新变化的视口行,在底部时跟随流式输出,并在内容增长时保留手动选定的滚动位置。鼠标滚轮和可配置的键盘导航可以在不改动终端回滚历史的情况下滚动,包括在 OSC 133 语义提示符标记之间跳转。滚动条支持悬停展开、拖拽滑块和点击轨道跳转。点击 OSC 8 超链接会用配置的 URL 处理器打开它。主键拖动选择文本,且除非 `TuiAltScreenOptions.copyOnSelect` 为 `false`,否则用 OSC 52 复制到剪贴板;在滚动视图的顶部或底部边缘按住拖动会自动滚动并把选区扩展到屏幕外的内容。Kitty 图片支持视口局部裁剪;iTerm2 内联图片回退为文本,因为 iTerm2 协议无法在视口重绘期间删除或裁剪放置的图片。

两种渲染器都把更新包在**同步输出**(`\x1b[?2026h` ... `\x1b[?2026l`)里,实现原子化、无闪烁的渲染。

## 终端接口

TUI 适用于任何实现 `Terminal` 接口的对象:

```typescript
interface Terminal {
  start(onInput: (data: string) => void, onResize: () => void): void;
  stop(): void;
  write(data: string): void;
  get columns(): number;
  get rows(): number;
  moveBy(lines: number): void;
  hideCursor(): void;
  showCursor(): void;
  clearLine(): void;
  clearFromCursor(): void;
  clearScreen(): void;
}
```

**内置实现:**
- `ProcessTerminal` - 使用 `process.stdin/stdout`
- `VirtualTerminal` - 用于测试(使用 `@xterm/headless`)

## 工具函数

```typescript
import { visibleWidth, truncateToWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

// Get visible width of string (ignoring ANSI codes)
const width = visibleWidth("\x1b[31mHello\x1b[0m"); // 5

// Truncate string to width (preserving ANSI codes, adds ellipsis)
const truncated = truncateToWidth("Hello World", 8); // "Hello..."

// Truncate without ellipsis
const truncatedNoEllipsis = truncateToWidth("Hello World", 8, ""); // "Hello Wo"

// Wrap text to width (preserving ANSI codes across line breaks)
const lines = wrapTextWithAnsi("This is a long line that needs wrapping", 20);
// ["This is a long line", "that needs wrapping"]
```

## 创建自定义组件

创建自定义组件时,**`render()` 返回的每一行都不得超过 `width` 参数**。任何一行比终端宽,TUI 都会报错。

### 处理输入

用 `matchesKey()` 配合 `Key` 辅助函数处理键盘输入:

```typescript
import { matchesKey, Key, truncateToWidth } from "@earendil-works/pi-tui";
import type { Component } from "@earendil-works/pi-tui";

class MyInteractiveComponent implements Component {
  private selectedIndex = 0;
  private items = ["Option 1", "Option 2", "Option 3"];
  
  public onSelect?: (index: number) => void;
  public onCancel?: () => void;

  handleInput(data: string): void {
    if (matchesKey(data, Key.up)) {
      this.selectedIndex = Math.max(0, this.selectedIndex - 1);
    } else if (matchesKey(data, Key.down)) {
      this.selectedIndex = Math.min(this.items.length - 1, this.selectedIndex + 1);
    } else if (matchesKey(data, Key.enter)) {
      this.onSelect?.(this.selectedIndex);
    } else if (matchesKey(data, Key.escape) || matchesKey(data, Key.ctrl("c"))) {
      this.onCancel?.();
    }
  }

  render(width: number): string[] {
    return this.items.map((item, i) => {
      const prefix = i === this.selectedIndex ? "> " : "  ";
      return truncateToWidth(prefix + item, width);
    });
  }

  invalidate(): void {}
}
```

### 处理行宽

用提供的工具函数确保行放得下:

```typescript
import { visibleWidth, truncateToWidth } from "@earendil-works/pi-tui";
import type { Component } from "@earendil-works/pi-tui";

class MyComponent implements Component {
  private text: string;

  constructor(text: string) {
    this.text = text;
  }

  render(width: number): string[] {
    // Option 1: Truncate long lines
    return [truncateToWidth(this.text, width)];

    // Option 2: Check and pad to exact width
    const line = this.text;
    const visible = visibleWidth(line);
    if (visible > width) {
      return [truncateToWidth(line, width)];
    }
    // Pad to exact width (optional, for backgrounds)
    return [line + " ".repeat(width - visible)];
  }

  invalidate(): void {}
}
```

### ANSI 代码注意事项

`visibleWidth()` 和 `truncateToWidth()` 都能正确处理 ANSI 转义码:

- `visibleWidth()` 计算宽度时忽略 ANSI 代码
- `truncateToWidth()` 保留 ANSI 代码,并在截断时正确闭合它们

```typescript
import chalk from "chalk";

const styled = chalk.red("Hello") + " " + chalk.blue("World");
const width = visibleWidth(styled); // 11 (not counting ANSI codes)
const truncated = truncateToWidth(styled, 8); // Red "Hello" + " W..." with proper reset
```

### 缓存

为了性能,组件应缓存自己的渲染输出,只在必要时重新渲染:

```typescript
class CachedComponent implements Component {
  private text: string;
  private cachedWidth?: number;
  private cachedLines?: string[];

  render(width: number): string[] {
    if (this.cachedLines && this.cachedWidth === width) {
      return this.cachedLines;
    }

    const lines = [truncateToWidth(this.text, width)];

    this.cachedWidth = width;
    this.cachedLines = lines;
    return lines;
  }

  invalidate(): void {
    this.cachedWidth = undefined;
    this.cachedLines = undefined;
  }
}
```

## 示例

完整的聊天界面示例见 `test/chat-simple.ts`,包含:
- 带自定义背景色的 Markdown 消息
- 响应期间的加载指示器
- 带自动补全和斜杠命令的编辑器
- 消息之间的 Spacer

运行它:
```bash
node test/chat-simple.ts
```

## 开发

```bash
# Install dependencies (from monorepo root)
npm install

# Run type checking
npm run check

# Run the demo
node test/chat-simple.ts
```

### 调试日志

设置 `PI_TUI_WRITE_LOG` 可以捕获写入 stdout 的原始 ANSI 流。

```bash
PI_TUI_WRITE_LOG=/tmp/tui-ansi.log node test/chat-simple.ts
```
