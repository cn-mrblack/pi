import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { zhMessages } from "../src/i18n/messages/zh.ts";

// Every English source pi shows goes through t(), and every one needs an entry in messages/zh.ts: without it the Chinese
// UI renders that string in English. This walks src/ for the strings handed to t() and reports what the catalog does not
// know, so new copy cannot ship half translated. A template literal with ${} composes a source no key can equal, so it is
// reported too: such a sentence belongs in the catalog as whole entries.

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SOURCE_CALL = /\bt\(\s*("([^"\\]|\\.)*"|`[^`]*`)/g;

/** Every TypeScript source under `folder`, relative to the package root, depth first. */
function sources(folder: string): string[] {
	return readdirSync(`${ROOT}${folder}`, { withFileTypes: true }).flatMap((entry) => {
		const path = `${folder}/${entry.name}`;
		return entry.isDirectory() ? sources(path) : /\.(?:ts|tsx)$/.test(entry.name) ? [path] : [];
	});
}

/** The sources this file hands to t(): those written as literals, and those built by interpolation. */
function tSources(text: string): { literal: string[]; interpolated: string[] } {
	const literal: string[] = [];
	const interpolated: string[] = [];
	for (const match of text.matchAll(SOURCE_CALL)) {
		const raw = match[1];
		if (!raw.startsWith("`")) {
			literal.push(JSON.parse(raw));
			continue;
		}
		if (raw.includes("${")) interpolated.push(raw.slice(1, -1));
		else literal.push(raw.slice(1, -1));
	}
	return { literal, interpolated };
}

describe("the Chinese catalog", () => {
	it("has an entry for every t() source in src/", () => {
		const untranslated: string[] = [];
		for (const file of sources("src")) {
			const { literal } = tSources(readFileSync(`${ROOT}${file}`, "utf8"));
			untranslated.push(
				...literal.filter((source) => !(source in zhMessages)).map((source) => `${file}: ${source}`),
			);
		}
		expect(untranslated).toEqual([]);
	});

	it("has no t() source built by interpolation, which matches no key", () => {
		const composed: string[] = [];
		for (const file of sources("src")) {
			const { interpolated } = tSources(readFileSync(`${ROOT}${file}`, "utf8"));
			composed.push(...interpolated.map((source) => `${file}: ${source}`));
		}
		expect(composed).toEqual([]);
	});
});
