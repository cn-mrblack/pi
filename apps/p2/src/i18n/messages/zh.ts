/**
 * Simplified Chinese UI copy for p2, keyed by the English source string each entry replaces. A display site wrapped
 * in t() renders its English text until this file gains an entry for it (see translate.ts), so the catalog grows
 * surface by surface. Only what a person sees is here: text an LLM reads (system prompts, tool descriptions and
 * parameter docs) and machine payloads stay English at their source.
 */

export const zhMessages: Readonly<Record<string, string>> = {
	// Chat transcript actions and activity detail (src/web/Chat.tsx, src/web/activity/Detail.tsx)
	"Edit: continue the session before this message, with its text in the composer":
		"编辑:在此消息之前继续会话,并将其文本放入编辑器",
	"Branch from here: continue the session after this answer": "从此处分支:在此回答之后继续会话",
	"Interrupted by a restart, not run again.": "被重启中断,未重新运行。",
	// Session stats and cost (src/web/SessionStats.tsx, src/web/CostPanel.tsx)
	"Browsers viewing this session, including subagent views. Open sharing.":
		"查看此会话的浏览器,包括子代理视图。打开分享。",
	"Browsers viewing this session, including subagent views": "查看此会话的浏览器,包括子代理视图",
	"Open response cost details; session total includes subagents and tools":
		"打开响应开销详情;会话总额包含子代理和工具",
	"Session total cost: all conversations, subagents and tools": "会话总开销:所有对话、子代理和工具",
	"Cache hit rate: cache read / (input + cache read + cache write)":
		"缓存命中率:缓存读取 / (输入 + 缓存读取 + 缓存写入)",
	// File viewer (src/web/Viewer.tsx)
	"No preview for this file type. Download it instead.": "此文件类型无预览。改为下载。",
	// Sign-in page (src/runtime/page.ts)
	"Pi · Sign in": "Pi · 登录",
	"Sign in to Pi": "登录 Pi",
	"One-time token": "一次性令牌",
	"Sign in": "登录",
	"Paste the sign-in token the server printed when it started, or run {command} on the host and open its link on this device. You can also paste a one-time token from Devices.":
		"粘贴服务器启动时打印的登录令牌,或在主机上运行 {command} 并在此设备上打开其链接。也可以粘贴来自 Devices 的一次性令牌。",
	"This grants full owner access, including shell commands. Tokens expire after ten minutes and work once.":
		"这将授予所有者的完整权限,包括 shell 命令。令牌十分钟后过期,且只能使用一次。",
	// Hosts: the web page's outdated notice (src/hosts/web/main.tsx), the TUI's restart notice (src/hosts/tui-actions.ts)
	"The server runs a newer version. Reload the page to get it.": "服务器运行的是更新的版本。重新加载页面即可获取。",
	"Restart requested; reconnecting…": "已请求重启;正在重新连接…",
	// Plugins' panels and sheets (tree, settings, discord, sharing, chat's TUI command, history, telemetry)
	"Conversation tree, oldest first": "会话树,最早优先",
	"1: only the answer, the rest on one wheel": "1: 只有回答,其余都在一个转轮中",
	"What a new session starts with; each session then keeps its own model.":
		"新会话以此开始;此后每个会话保持自己的模型。",
	"No sandbox yet: add one under Environments.": "还没有沙箱:在 Environments 下添加一个。",
	"Reset Token, copy it, and paste it here.": "重置 Token,复制它,然后粘贴到这里。",
	"In no server yet: invite it with the link below.": "还没加入任何服务器:用下面的链接邀请它。",
	"New link, disconnect its guests?": "生成新链接,并断开其访客的连接?",
	"The link was reset or the session was archived. Ask the owner for a new one.":
		"链接已被重置或会话已归档。请向所有者索取新的链接。",
	"Queue follow-up message, or send in a new branch when idle": "排队跟进消息;空闲时在新分支中发送",
	"New context started; earlier history stays searchable.": "已开始新的上下文;更早的历史仍可搜索。",
	"No such trace (never recorded, or older than 7 days)": "无此追踪记录(从未记录过,或早于 7 天)",
};
