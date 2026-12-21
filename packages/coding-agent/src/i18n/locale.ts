/**
 * UI locale resolution and the active-locale holder that translate.ts reads.
 *
 * Precedence, first recognized value wins: the ENV_LANG environment variable, the
 * "language" setting (global settings.json), then the system locale from LC_ALL,
 * LC_MESSAGES or LANG. English is the final fallback, so t() always has a catalog.
 */

import { ENV_LANG } from "../config.ts";

export const SUPPORTED_LOCALES = ["en", "zh"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

const SYSTEM_LOCALE_ENV_KEYS = ["LC_ALL", "LC_MESSAGES", "LANG"] as const;

function normalizeLocaleTag(tag: string | undefined): Locale | undefined {
	if (tag === undefined) return undefined;
	const normalized = tag.trim().toLowerCase();
	// Covers every regional and encoding variant: zh, zh-CN, zh_CN.UTF-8, zh-Hans.
	if (normalized.startsWith("zh")) return "zh";
	if (normalized.startsWith("en")) return "en";
	return undefined;
}

/** Resolve the UI locale from the environment, the language setting and the system locale. Pure: callers pass env. */
export function resolveLocale(env: NodeJS.ProcessEnv, language?: Locale): Locale {
	const fromEnv = normalizeLocaleTag(env[ENV_LANG]);
	if (fromEnv) return fromEnv;
	if (language !== undefined) return language;
	for (const key of SYSTEM_LOCALE_ENV_KEYS) {
		const fromSystem = normalizeLocaleTag(env[key]);
		if (fromSystem) return fromSystem;
	}
	return "en";
}

let activeLocale: Locale = "en";

/** Set the locale every t() call translates with. main.ts calls it once at startup, before any UI renders. */
export function setLocale(locale: Locale): void {
	activeLocale = locale;
}

/** The locale t() translates with. English until startup sets another. */
export function getActiveLocale(): Locale {
	return activeLocale;
}
