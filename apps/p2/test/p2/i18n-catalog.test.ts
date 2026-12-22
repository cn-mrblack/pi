// Every English source p2 shows goes through t(), and every one of them needs an entry in messages/zh.ts: without it a
// Chinese UI renders that string in English. This walks src/ and plugins/ for the strings handed to t() and reports the
// ones the catalog does not know, so new copy cannot ship half translated. A source built by interpolation can never
// equal a key, which is why template literals with ${} are reported too: such a sentence goes in as whole entries.

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { zhMessages } from "../../src/i18n/messages/zh.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

// A call's first argument written as a string literal: t("…") or t(`…`).
const SOURCE_CALL = /\bt\(\s*("([^"\\]|\\.)*"|`[^`]*`)/g;

/** Every TypeScript source under `folder` of the package, as paths relative to its root. */
function sources(folder: string): string[] {
	return readdirSync(`${ROOT}${folder}`, { withFileTypes: true }).flatMap((entry) => {
		const path = `${folder}/${entry.name}`;
		return entry.isDirectory() ? sources(path) : /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
	});
}

/** The strings this file hands to t(): the whole sources it can, and the interpolated ones it cannot. */
function tSources(text: string): { literal: string[]; interpolated: string[] } {
	const literal: string[] = [];
	const interpolated: string[] = [];
	for (const match of text.matchAll(SOURCE_CALL)) {
		const raw = match[1];
		if (!raw.startsWith("`")) {
			literal.push(JSON.parse(raw));
			continue;
		}
		// A template with no interpolation is an ordinary string; one with it composes a source no key can equal.
		if (raw.includes("${")) interpolated.push(raw.slice(1, -1));
		else literal.push(raw.slice(1, -1));
	}
	return { literal, interpolated };
}

test("every t() source in src/ and plugins/ is a key of the Chinese catalog", () => {
	const untranslated: string[] = [];
	const composed: string[] = [];
	for (const file of [...sources("src"), ...sources("plugins")]) {
		const { literal, interpolated } = tSources(readFileSync(`${ROOT}${file}`, "utf8"));
		untranslated.push(...literal.filter((source) => !(source in zhMessages)).map((source) => `${file}: ${source}`));
		composed.push(...interpolated.map((source) => `${file}: ${source}`));
	}
	assert.deepEqual(composed, [], "t() sources built by interpolation match no catalog key");
	assert.deepEqual(untranslated, [], "t() sources with no entry in messages/zh.ts");
});
