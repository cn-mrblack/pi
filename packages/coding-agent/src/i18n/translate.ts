/**
 * Message translation: t() maps an English source string through the active locale's
 * catalog and fills {name} placeholders from params.
 *
 * The source string is the key, so extraction lands incrementally: a display site wrapped
 * in t() keeps rendering its English text until messages/zh.ts gains an entry for it, and
 * "en" renders every source unchanged. A placeholder whose parameter is missing stays
 * verbatim, which makes a wrong call site visible instead of silently dropping text.
 */

import { getActiveLocale, type Locale } from "./locale.ts";
import { zhMessages } from "./messages/zh.ts";

export type TranslateParams = Readonly<Record<string, string | number>>;

// Catalogs are static data: build each map once at module load so t() only reads from it.
const CATALOGS: Record<Locale, ReadonlyMap<string, string>> = {
	en: new Map(),
	zh: new Map(Object.entries(zhMessages)),
};

const PLACEHOLDER = /\{(\w+)\}/g;

function interpolate(text: string, params: TranslateParams): string {
	return text.replace(PLACEHOLDER, (match, name: string) => {
		const value = params[name];
		return value === undefined ? match : String(value);
	});
}

/** Translate an English source message into the active locale, filling {name} placeholders from params. */
export function t(text: string, params?: TranslateParams): string {
	const translated = CATALOGS[getActiveLocale()].get(text) ?? text;
	return params === undefined ? translated : interpolate(translated, params);
}
