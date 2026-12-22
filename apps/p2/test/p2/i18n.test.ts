// p2's UI copy translation (src/i18n): locale precedence in resolveLocaleFromEnv, and t()'s passthrough, catalog
// lookup and placeholder rules. setLocale pins the locale for the assertions; the tests restore English after.

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { resolveLocaleFromEnv, setLocale } from "../../src/i18n/locale.ts";
import { t } from "../../src/i18n/translate.ts";

const TOKEN_HELP =
	"Paste the sign-in token the server printed when it started, or run {command} on the host and open its link on this device. You can also paste a one-time token from Devices.";

afterEach(() => {
	setLocale("en");
});

test("resolveLocaleFromEnv: PI_LANG first, then LC_ALL, LC_MESSAGES, LANG; anything else is English", () => {
	assert.equal(resolveLocaleFromEnv({ PI_LANG: "zh-CN" }), "zh");
	assert.equal(resolveLocaleFromEnv({ PI_LANG: "en", LC_ALL: "zh_CN.UTF-8" }), "en");
	assert.equal(resolveLocaleFromEnv({ LC_ALL: "zh_CN.UTF-8", LC_MESSAGES: "en_US.UTF-8", LANG: "de_DE.UTF-8" }), "zh");
	assert.equal(resolveLocaleFromEnv({ LC_MESSAGES: "zh-Hans", LANG: "en_US.UTF-8" }), "zh");
	assert.equal(resolveLocaleFromEnv({ LANG: "en_GB.UTF-8" }), "en");
	assert.equal(resolveLocaleFromEnv({ LANG: "de_DE.UTF-8" }), "en");
	assert.equal(resolveLocaleFromEnv({}), "en");
});

test("t: the active locale renders cataloged entries in its language and everything else unchanged", () => {
	setLocale("en");
	assert.equal(t("Restart requested; reconnecting…"), "Restart requested; reconnecting…");
	assert.equal(t("Not in any catalog"), "Not in any catalog");
	setLocale("zh");
	assert.equal(t("Restart requested; reconnecting…"), "已请求重启;正在重新连接…");
	assert.equal(t("Not in any catalog"), "Not in any catalog");
});

test("t: fills {name} params from both locales and leaves a missing param's placeholder verbatim", () => {
	setLocale("en");
	assert.equal(
		t(TOKEN_HELP, { command: '<span class="mono">npm run owner-link</span>' }),
		TOKEN_HELP.replace("{command}", '<span class="mono">npm run owner-link</span>'),
	);
	setLocale("zh");
	const zh = t(TOKEN_HELP, { command: "CMD" });
	assert.match(zh, /运行 CMD 并在此设备上打开其链接/);
	// No params: the placeholder stays visible instead of vanishing into the sentence.
	assert.equal(t("1: only the answer, the rest on one wheel"), "1: 只有回答,其余都在一个转轮中");
	assert.match(t(TOKEN_HELP), /\{command\}/);
});
