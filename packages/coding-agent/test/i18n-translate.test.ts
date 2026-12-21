import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "../src/i18n/locale.ts";
import { t } from "../src/i18n/translate.ts";

describe("t", () => {
	afterEach(() => {
		setLocale("en");
	});

	describe("English locale", () => {
		it("renders every source string unchanged", () => {
			expect(t("Forked to new session")).toBe("Forked to new session");
			expect(t("Not in any catalog")).toBe("Not in any catalog");
		});

		it("fills placeholders from params", () => {
			expect(t("Welcome to {app}, the minimal coding agent.", { app: "pi" })).toBe(
				"Welcome to pi, the minimal coding agent.",
			);
		});
	});

	describe("Chinese locale", () => {
		it("translates catalog entries", () => {
			setLocale("zh");
			expect(t("Forked to new session")).toBe("已分叉到新会话");
		});

		it("keeps the English source for strings without an entry", () => {
			setLocale("zh");
			expect(t("Not in any catalog")).toBe("Not in any catalog");
		});

		it("interpolates translated entries", () => {
			setLocale("zh");
			expect(t("Welcome to {app}, the minimal coding agent.", { app: "pi" })).toBe("欢迎使用 pi —— 极简编程代理。");
		});

		it("leaves a placeholder whose parameter is missing verbatim", () => {
			setLocale("zh");
			expect(t("{a} and {b}", { a: 1 })).toBe("1 and {b}");
		});
	});
});
