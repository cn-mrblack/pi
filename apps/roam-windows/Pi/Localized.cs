// The app's own words in this run's language, the way Pi Roam's pages say theirs: the English source is the key and an
// entry that is missing reads as it is written. A value pi does not own — a path, a Pi's name, what a page says — goes
// to `Loc` as its key and comes back unchanged, so no call site has to decide what kind of text it holds. The language
// follows this Windows' UI culture; PI_LANG wins when set, so one setting covers the app and the pages it shows.
using System.Globalization;

namespace Pi;

/// <summary>Pi's own words, in Chinese when this Windows asks for it.</summary>
static class Localized
{
	static readonly bool chinese = Chinese();

	/// <summary>The words pi writes itself. Product names ("Pi Roam", "Radius"), file names and options stay out:
	/// they read the same in every language.</summary>
	static readonly Dictionary<string, string> zh = new()
	{
		// The cover (PiWindow.xaml's statics, set here, and the trouble lines in PiWindow.Show).
		["Signed out of Pi"] = "已从 Pi 退出登录",
		["Sign in"] = "登录",
		["Reload"] = "重新加载",
		["Show anyway"] = "仍然显示",
		["The page stopped working."] = "页面停止工作了。",
		["Pi isn't reachable."] = "无法访问 Pi。",
		["Couldn't sign in."] = "无法登录。",
		["The page isn't responding."] = "页面没有响应。",
		// The bar's button and the two dialogs (PiWindow.ShowUpdate, PiWindow.SayRefusedAsync).
		["Restart to Update"] = "重新启动以更新",
		["Pi Roam can't open that Pi"] = "Pi Roam 无法打开那个 Pi",
		["Close"] = "关闭",
		["Pi Roam couldn't install the update"] = "Pi Roam 没能安装更新",
		["Pi Roam stays on this version for now. You can try again with Restart to Update."] =
			"Pi Roam 暂时还是这个版本。可以用“重新启动以更新”再试一次。",
		["OK"] = "好",
	};

	/// <summary>
	/// Chinese when the system asks for it (every regional variant), else English; PI_LANG decides when set. The UI
	/// culture is settled when the process starts, so changing Windows' language reads at the next start.
	/// </summary>
	static bool Chinese()
	{
		string? requested = Environment.GetEnvironmentVariable("PI_LANG");
		if (!string.IsNullOrEmpty(requested)) return requested.StartsWith("zh", StringComparison.OrdinalIgnoreCase);
		return CultureInfo.CurrentUICulture.Name.StartsWith("zh", StringComparison.OrdinalIgnoreCase);
	}

	/// <summary><paramref name="text"/> in this run's language, or itself when the language is not Chinese.</summary>
	public static string Loc(string text) => chinese && zh.TryGetValue(text, out string? entry) ? entry : text;
}
