import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "../src/i18n/locale.ts";
import { tSigninText } from "../src/i18n/signin-text.ts";

describe("tSigninText", () => {
	afterEach(() => {
		setLocale("en");
	});

	it("renders pi-ai's sign-in wording unchanged in English", () => {
		expect(tSigninText("Kimi Code login was denied.")).toBe("Kimi Code login was denied.");
		expect(tSigninText("Enter API key")).toBe("Enter API key");
	});

	it("translates a provider's refusal and the credential prompt in Chinese", () => {
		setLocale("zh");
		expect(tSigninText("Kimi Code login was denied.")).toBe("Kimi Code 登录被拒绝了。");
		expect(tSigninText("Device authorization expired.")).toBe("设备授权已过期。");
		expect(tSigninText("Enter AWS access key")).toBe("输入 AWS access key");
	});

	it("leaves wording it has no entry for as pi-ai wrote it", () => {
		setLocale("zh");
		expect(tSigninText("A provider's own sentence, not in any catalog")).toBe(
			"A provider's own sentence, not in any catalog",
		);
	});
});
