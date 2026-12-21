import { describe, expect, it } from "vitest";
import { ENV_LANG } from "../src/config.ts";
import { resolveLocale } from "../src/i18n/locale.ts";

describe("resolveLocale", () => {
	it("defaults to English when no source recognizes a locale", () => {
		expect(resolveLocale({})).toBe("en");
	});

	it("prefers the environment variable over the setting and the system locale", () => {
		expect(resolveLocale({ [ENV_LANG]: "zh-CN", LC_ALL: "en_US.UTF-8" }, "en")).toBe("zh");
	});

	it("falls through an unsupported environment value to the setting", () => {
		expect(resolveLocale({ [ENV_LANG]: "fr_FR", LANG: "de_DE.UTF-8" }, "zh")).toBe("zh");
	});

	it("prefers the setting over the system locale", () => {
		expect(resolveLocale({ LANG: "zh_CN.UTF-8" }, "en")).toBe("en");
	});

	it("reads LC_ALL before LC_MESSAGES, and LANG last", () => {
		expect(resolveLocale({ LC_ALL: "zh_CN.UTF-8", LC_MESSAGES: "en_GB.UTF-8", LANG: "de_DE.UTF-8" })).toBe("zh");
		expect(resolveLocale({ LC_MESSAGES: "en_GB.UTF-8", LANG: "de_DE.UTF-8" })).toBe("en");
	});

	it("falls back to English when every system locale names an unsupported language", () => {
		expect(resolveLocale({ LANG: "ja_JP.UTF-8" })).toBe("en");
	});

	it("treats empty environment values as unset", () => {
		expect(resolveLocale({ [ENV_LANG]: "", LANG: "" }, "zh")).toBe("zh");
	});

	it("normalizes case, regions and encodings of supported tags", () => {
		expect(resolveLocale({ [ENV_LANG]: "ZH" })).toBe("zh");
		expect(resolveLocale({ [ENV_LANG]: "en-AU" })).toBe("en");
	});
});
