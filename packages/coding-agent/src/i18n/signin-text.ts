/**
 * Wording pi-ai sends while a provider signs in: prompt messages, sign-in method labels, browser instructions and the
 * progress notes of a flow. Pi-ai keeps producing English so RPC and extension clients read stable text; every place
 * that shows one of those strings to a person runs it through here instead.
 */

import { t } from "./translate.ts";

/** Translate one message pi-ai produced for a sign-in step, including the labels of an info link. */
export function tSigninText(text: string): string {
	// A provider builds its key prompt as `Enter <credential>`, so pi-ai sends the credential name already
	// interpolated. One template entry covers every provider instead of an entry per provider name.
	const prefix = "Enter ";
	return text.startsWith(prefix) ? t("Enter {name}", { name: text.slice(prefix.length) }) : t(text);
}
