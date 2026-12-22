/**
 * p2's UI locale resolution and the active-locale holder that translate.ts reads.
 *
 * Resolved once per module instance, lazily on the first t() call; where the code runs decides the source. A Node
 * process (the TUI host, the server and its pages) resolves from its environment: PI_LANG first, then LC_ALL,
 * LC_MESSAGES or LANG. A browser bundle reads the page's `lang` attribute — the server wrote it with the locale it
 * resolved from that same environment (src/hosts/web.ts's app page, src/runtime/page.ts's sign-in and share pages) —
 * falling back to navigator.language where no server wrote one (a test fixture's own page). English is the final
 * fallback, so t() always has a catalog. Every plugin facet carries its own copy of this module (its script is built
 * apart from the base bundle's); they all read the same page, so they resolve to the same locale.
 */

export const SUPPORTED_LOCALES = ["en", "zh"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

/** The variable that names the locale explicitly, whatever the system says (coding-agent's PI_LANG). */
const ENV_LANG = "PI_LANG";

const SYSTEM_LOCALE_ENV_KEYS = ["LC_ALL", "LC_MESSAGES", "LANG"] as const;

function normalizeLocaleTag(tag: string | undefined): Locale | undefined {
	if (tag === undefined) return undefined;
	const normalized = tag.trim().toLowerCase();
	// Covers every regional and encoding variant: zh, zh-CN, zh_CN.UTF-8, zh-Hans.
	if (normalized.startsWith("zh")) return "zh";
	if (normalized.startsWith("en")) return "en";
	return undefined;
}

/** Resolve the UI locale from an environment. Pure: callers pass env. */
export function resolveLocaleFromEnv(env: NodeJS.ProcessEnv): Locale {
	const fromEnv = normalizeLocaleTag(env[ENV_LANG]);
	if (fromEnv) return fromEnv;
	for (const key of SYSTEM_LOCALE_ENV_KEYS) {
		const fromSystem = normalizeLocaleTag(env[key]);
		if (fromSystem) return fromSystem;
	}
	return "en";
}

/** Where this instance runs: the environment in Node, else the page's `lang` and the browser's own language. */
function detectLocale(): Locale {
	// Feature detection, not a type check: one module serves Node hosts and browser bundles alike.
	if (typeof process !== "undefined") return resolveLocaleFromEnv(process.env);
	return normalizeLocaleTag(document.documentElement.lang) ?? normalizeLocaleTag(navigator.language) ?? "en";
}

let activeLocale: Locale | undefined;

/** The locale t() translates with, resolved on first use. */
export function getActiveLocale(): Locale {
	activeLocale ??= detectLocale();
	return activeLocale;
}

/** Pin the locale every t() call translates with (a test asserting one locale's copy). */
export function setLocale(locale: Locale): void {
	activeLocale = locale;
}
