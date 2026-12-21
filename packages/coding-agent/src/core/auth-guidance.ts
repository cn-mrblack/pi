import { join } from "node:path";
import { getDocsPath } from "../config.ts";
import { t } from "../i18n/translate.ts";

const UNKNOWN_PROVIDER = "unknown";

export function getProviderLoginHelp(): string {
	return [
		t("Use /login to log into a provider via OAuth or API key. See:"),
		`  ${join(getDocsPath(), "providers.md")}`,
		`  ${join(getDocsPath(), "models.md")}`,
	].join("\n");
}

export function formatNoModelsAvailableMessage(): string {
	return `${t("No models available.")} ${getProviderLoginHelp()}`;
}

export function formatNoModelSelectedMessage(): string {
	return `${t("No model selected.")}\n\n${getProviderLoginHelp()}\n\n${t("Then use /model to select a model.")}`;
}

export function formatNoApiKeyFoundMessage(provider: string): string {
	const providerDisplay = provider === UNKNOWN_PROVIDER ? t("the selected model") : provider;
	return `${t("No API key found for {provider}.", { provider: providerDisplay })}\n\n${getProviderLoginHelp()}`;
}
