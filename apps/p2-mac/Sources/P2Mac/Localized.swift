// The app's own words in this run's locale, the way p2's TUI and web pages do it: the English source is the key and a
// missing entry renders as written. A value pi does not own — a brain's name, a path, a server's message — is passed to
// `loc` as its key and comes back unchanged, so call sites need no check for what kind of text they hold.

import Foundation

/// Chinese when the system asks for it (every regional variant), else English. `PI_LANG` wins when set, so one setting
/// covers this app and the pages it shows, as p2's launcher reads it.
private let isChinese: Bool = {
	if let explicit = ProcessInfo.processInfo.environment["PI_LANG"]?.lowercased() { return explicit.hasPrefix("zh") }
	return Locale.preferredLanguages.contains { $0.lowercased().hasPrefix("zh") }
}()

/// Pi's own words. Product names ("Pi", "Radius"), file names and key equivalents stay out of the table: they read the
/// same in every locale.
private let CHINESE: [String: String] = [
	// The main menu (MainMenu.swift).
	"About Pi": "关于 Pi",
	"Check for Updates…": "检查更新…",
	"Settings…": "设置…",
	"Hide Pi": "隐藏 Pi",
	"Hide Others": "隐藏其他",
	"Show All": "显示全部",
	"Quit Pi": "退出 Pi",
	"File": "文件",
	"New Window": "新建窗口",
	"Close Window": "关闭窗口",
	"Edit": "编辑",
	"Undo": "撤销",
	"Redo": "重做",
	"Cut": "剪切",
	"Copy": "复制",
	"Paste": "粘贴",
	"Paste and Match Style": "粘贴并匹配样式",
	"Select All": "全选",
	"View": "显示",
	"Reload Page": "重新加载页面",
	"Actual Size": "实际大小",
	"Zoom In": "放大",
	"Zoom Out": "缩小",
	"Appearance": "外观",
	"System": "系统",
	"Light": "浅色",
	"Dark": "深色",
	"Enter Full Screen": "进入全屏幕",
	"Window": "窗口",
	"Minimize": "最小化",
	"Zoom": "缩放",
	"Bring All to Front": "全部前置",
	// The menu bar's server item (AppDelegate.swift). A port, a data directory and a checkout path are data.
	"Server": "服务器",
	"Open Pi": "打开 Pi",
	"Start Pi": "启动 Pi",
	"Restart Pi": "重启 Pi",
	"Stop Pi": "停止 Pi",
	"Show Server Log": "显示服务器日志",
	"Radius: brains from P2MAC_BRAINS": "Radius:brain 列表来自 P2MAC_BRAINS",
	"Signed in to Radius · with this Mac's Pi": "已登录 Radius · 使用这台 Mac 上的 Pi",
	"Sign Out of Radius": "退出 Radius 登录",
	"Sign In to Radius…": "登录 Radius…",
	"No running Pi servers found": "没有找到正在运行的 Pi 服务器",
	"Running on this Mac": "正在这台 Mac 上运行",
	"Run Pi from This App": "从本 app 运行 Pi",
	"Run Pi from a Checkout": "从一个检出目录运行 Pi",
	"Run Pi from {path}": "从 {path} 运行 Pi",
	"Choose p2 Checkout…": "选择 p2 检出目录…",
	"Use This App's Pi Instead of the Checkout": "改用本 app 的 Pi,不用检出目录",
	"Looking for Pi…": "正在查找 Pi…",
	"Pi is starting…": "Pi 正在启动…",
	"Pi is running · On this Mac": "Pi 正在运行 · 在这台 Mac 上",
	"Pi is stopping…": "Pi 正在停止…",
	"Pi is not running": "Pi 未在运行",
	"Pi is stopped": "Pi 已停止",
	"Pi is not running: {message}": "Pi 未在运行: {message}",
	" · run elsewhere (dev)": " · 在其他地方运行(dev)",
	" · run elsewhere": " · 在其他地方运行",
	"Could not sign in to Radius": "无法登录 Radius",
	"Choose a pi-mono checkout or its apps/p2 directory": "选择 pi-mono 的检出目录,或它的 apps/p2 目录",
	"No p2 in {path}": "{path} 里没有 p2",
	"Choose a folder that contains apps/p2/src/hosts/server.ts.": "请选择包含 apps/p2/src/hosts/server.ts 的文件夹。",
	// A window's placeholder and its prompts (BrainPage.swift), the tab bar's status (BrainTabBar.swift).
	"Opening {name}…": "正在打开 {name}…",
	"Cannot open {name}": "无法打开 {name}",
	"Try Again": "重试",
	"Signing in…": "正在登录…",
	"Cannot sign in automatically": "无法自动登录",
	"Sign In with a Token": "用令牌登录",
	"Cannot reach Pi": "无法访问 Pi",
	"Opened outside Pi": "在 Pi 之外打开",
	"OK": "好",
	"Cancel": "取消",
	"Starting Pi…": "正在启动 Pi…",
	"Stopping Pi…": "正在停止 Pi…",
	"Choose a p2 checkout in the menu bar item to run it from this app.": "在菜单栏的服务器项里选一个 p2 检出目录,才能用本 app 运行它。",
	"Waiting for the server at {host}:{port}. Start it in its checkout, or choose another server in the menu bar.":
		"正在等待 {host}:{port} 上的服务器。请在它的检出目录里启动,或在菜单栏里选择别的服务器。",
	"Shared · {name}": "共享 · {name}",
	"This Mac": "这台 Mac",
	"Online": "在线",
	"Offline": "离线",
	"Status unknown": "状态未知",
	// The server's own failures, as the menu bar and a window show them (ServerController.swift).
	"The server did not answer within 90 seconds": "服务器在 90 秒内没有响应",
	"The server exited with status {status}; see its log": "服务器以状态 {status} 退出;请查看它的日志",
	// A start that could not happen, and Radius's own refusals as an alert shows them.
	// (ServerController.swift, RadiusAccount.swift). An address, a status or the server's words are data.
	"Could not start node: {message}": "无法启动 node: {message}",
	"Signed out of Radius: {reason}": "已退出 Radius 登录: {reason}",
	"Pi is not enabled for this Radius account": "这个 Radius 账号未启用 Pi",
	"Radius answered {status}: {error}": "Radius 返回 {status}: {error}",
	// The local sign-in's refusals, as a window shows them (LocalSignIn.swift).
	"Cannot read {path}": "无法读取 {path}",
	"The server at {origin} offers no local sign-in ({status})": "{origin} 上的服务器不提供本地登录({status})",
	"The server at {origin} does not use the data directory {path}": "{origin} 上的服务器没有使用数据目录 {path}",
	"Local sign-in at {origin} failed ({status})": "{origin} 上的本地登录失败({status})",
	// The sign-in page this app serves for Radius (OAuthLoopback.swift).
	"Signed in to Radius. You can close this tab and return to Pi.": "已登录 Radius。可以关闭这个标签页,回到 Pi。",
	"Not found": "未找到",
]

/// Translates `text` with this app's table, replacing each `{name}` in the entry with `params[name]`; the text itself
/// when the locale is not Chinese or the table has no entry for it.
func loc(_ text: String, _ params: [String: String] = [:]) -> String {
	guard isChinese, let entry = CHINESE[text] else { return text }
	return params.reduce(entry) { partial, param in partial.replacingOccurrences(of: "{\(param.key)}", with: param.value) }
}
