/**
 * pi-ai renders the browser pages of its sign-in flows with a text table of its own, so the tab a user lands on after
 * authorizing follows pi's UI language. Installed wherever the locale is set: startup (twice, before and after settings
 * load) and the language row of /settings.
 */

import { type OAuthPageTexts, setOAuthPageTexts } from "@earendil-works/pi-ai/utils/oauth-page";
import { getActiveLocale } from "./locale.ts";
import { t } from "./translate.ts";

/** Give pi-ai's sign-in browser pages the words of the active locale. */
export function applyOAuthPageTexts(): void {
	const texts: OAuthPageTexts = {
		lang: getActiveLocale(),
		successTitle: t("Authentication successful"),
		errorTitle: t("Authentication failed"),
		callbackRouteNotFound: t("Callback route not found."),
		stateMismatch: t("State mismatch."),
		alreadyHandled: t("This sign-in has already been handled."),
		missingAuthorizationCode: t("Missing authorization code."),
		signedIn: (providerName) =>
			t("Signed in to {provider}. You may now close this page.", { provider: providerName }),
		authorizationFailed: (providerName) => t("{provider} authorization failed.", { provider: providerName }),
		signInFailed: (providerName) => t("{provider} sign-in failed.", { provider: providerName }),
	};
	setOAuthPageTexts(texts);
}
