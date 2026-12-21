import type { CredentialInfo } from "@earendil-works/pi-ai";
import { replaceControlCharacters } from "@earendil-works/pi-tui";
import { APP_NAME } from "../config.ts";
import { CredentialSynchronizationError, type ModelRuntime } from "../core/model-runtime.ts";
import { findMatchingProviders } from "../core/provider-matching.ts";
import { t } from "../i18n/translate.ts";
import type { AuthOutput } from "./auth-terminal.ts";

/** Dependencies of `runAuthLogout`, injected so tests can capture the output. */
export interface AuthLogoutOptions {
	modelRuntime: ModelRuntime;
	terminal: AuthOutput;
	signal: AbortSignal;
}

const AUTH_LOGOUT_USAGE = `${APP_NAME} auth logout <provider>`;

/**
 * Run `pi auth logout <provider>`: remove the credential `pi auth login` or /login stored, and return the exit code.
 * Environment variables and models.json config stay, as with /logout.
 */
export async function runAuthLogout(args: string[], options: AuthLogoutOptions): Promise<number> {
	const { modelRuntime, terminal, signal } = options;
	const [providerRef, ...rest] = args;
	if (providerRef === undefined || providerRef.startsWith("-") || rest.length > 0) {
		terminal.error(t("Usage: {usage}", { usage: AUTH_LOGOUT_USAGE }));
		return 1;
	}

	let stored: readonly CredentialInfo[];
	try {
		stored = await modelRuntime.listCredentials({ signal });
	} catch (error: unknown) {
		terminal.error(
			t("Could not read stored credentials: {error}", {
				error: error instanceof Error ? error.message : String(error),
			}),
		);
		return 1;
	}
	const provider = findMatchingProviders(modelRuntime.getProviders(), providerRef)[0];
	// Providers registered by extensions are not loaded here, so their stored credentials match by id alone.
	const credential = stored.find((candidate) => candidate.providerId === (provider?.id ?? providerRef));
	if (!provider && !credential) {
		terminal.error(t('Unknown provider "{provider}".', { provider: replaceControlCharacters(providerRef) }));
		const storedIds = stored.map((credential) => credential.providerId).sort();
		terminal.error(
			t("Stored credentials: {providers}", {
				providers: storedIds.join(", ") || t("none"),
			}),
		);
		return 1;
	}
	const providerName = provider?.name ?? providerRef;
	if (!credential) {
		terminal.write(
			t("No stored credentials for {provider}. Environment variables and models.json config are unchanged.", {
				provider: providerName,
			}),
		);
		return 0;
	}

	try {
		await modelRuntime.logout(credential.providerId, { signal });
	} catch (error: unknown) {
		const message = error instanceof Error ? error.message : String(error);
		if (error instanceof CredentialSynchronizationError) {
			terminal.error(
				t("Credentials removed for {provider}, but local model state could not be synchronized: {error}", {
					provider: providerName,
					error: message,
				}),
			);
		} else {
			terminal.error(t("Logout failed: {error}", { error: message }));
		}
		return 1;
	}
	terminal.write(
		credential.type === "oauth"
			? t("Logged out of {provider}.", { provider: providerName })
			: t("Removed stored API key for {provider}. Environment variables and models.json config are unchanged.", {
					provider: providerName,
				}),
	);
	return 0;
}
