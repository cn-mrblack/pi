import type { AuthInteraction, AuthPrompt, AuthType, Provider } from "@earendil-works/pi-ai";
import { replaceControlCharacters } from "@earendil-works/pi-tui";
import { APP_NAME, getAuthPath } from "../config.ts";
import { isLoginCancelled } from "../core/login-cancel.ts";
import { CredentialSynchronizationError, type ModelRuntime } from "../core/model-runtime.ts";
import { findMatchingProviders } from "../core/provider-matching.ts";
import { RADIUS_PROVIDER_ID } from "../core/radius.ts";
import { planRadiusMcpServer } from "../core/radius-mcp.ts";
import { addMcpServerConfig } from "../extensions/mcp/config.ts";
import { tSigninText } from "../i18n/signin-text.ts";
import { t } from "../i18n/translate.ts";
import { displayUrl, webUrl } from "../utils/web-url.ts";

import type { LoginTerminal } from "./auth-terminal.ts";

/** Dependencies of `runAuthLogin`, injected so tests can script the terminal. */
export interface AuthLoginOptions {
	modelRuntime: ModelRuntime;
	terminal: LoginTerminal;
	agentDir: string;
	cwd: string;
	getDeviceId: () => string;
	/** Aborts the login, e.g. on Ctrl+C. */
	signal: AbortSignal;
}

const AUTH_LOGIN_USAGE = `${APP_NAME} auth login <provider> [--api-key] [--no-browser]`;

/** Parsed `pi auth login` arguments. */
interface LoginRequest {
	providerRef: string;
	/** Log in with an API key instead of an account. */
	apiKey: boolean;
	/** Open the browser and take the browser sign-in method without asking. */
	browser: boolean;
}

/** Run `pi auth login <provider>` in the terminal and return the process exit code. */
export async function runAuthLogin(args: string[], options: AuthLoginOptions): Promise<number> {
	const { modelRuntime, terminal, signal } = options;
	const parsed = parseLoginRequest(args);
	if (parsed.type === "invalid") {
		terminal.error(parsed.message);
		return 1;
	}
	const { request } = parsed;
	const { providerRef } = request;

	const provider = findMatchingProviders(modelRuntime.getProviders(), providerRef)[0];
	if (!provider) {
		const loginProviders = modelRuntime
			.getProviders()
			.filter((candidate) => candidate.auth.oauth || candidate.auth.apiKey?.login)
			.map((candidate) => candidate.id)
			.sort();
		terminal.error(t('Unknown provider "{provider}".', { provider: replaceControlCharacters(providerRef) }));
		terminal.error(t("Providers: {providers}", { providers: loginProviders.join(", ") }));
		return 1;
	}
	if (!terminal.interactive) {
		terminal.error(t('"{usage}" requires an interactive terminal', { usage: AUTH_LOGIN_USAGE }));
		return 1;
	}

	const authType = selectAuthType(provider, request.apiKey);
	if (authType.type === "unavailable") {
		terminal.error(authType.message);
		return 1;
	}
	const signedInLabel =
		provider.auth.oauth?.signedInLabel ?? t("Logged in to {provider}", { provider: provider.name });
	try {
		await modelRuntime.login(
			provider.id,
			authType.type,
			createLoginInteraction(provider.id, authType.type, request, terminal, signal),
			{ getDeviceId: options.getDeviceId },
		);
	} catch (error: unknown) {
		// A provider's own wording of a refusal arrives English; anything else t() does not know comes back as written.
		const message = tSigninText(error instanceof Error ? error.message : String(error));
		if (error instanceof CredentialSynchronizationError) {
			terminal.error(
				t("{label}, but local model state could not be synchronized: {error}", {
					label: signedInLabel,
					error: message,
				}),
			);
		} else if (signal.aborted || isLoginCancelled(error)) {
			terminal.error(t("Login cancelled."));
		} else {
			terminal.error(t("Failed to log in to {provider}: {error}", { provider: provider.name, error: message }));
		}
		return 1;
	}

	terminal.write(
		t("{label}. Credentials saved to {path}", {
			label:
				authType.type === "oauth" ? signedInLabel : t("Saved API key for {provider}", { provider: provider.name }),
			path: getAuthPath(),
		}),
	);
	await refreshProviderCatalog(provider, modelRuntime, terminal, signal);
	if (provider.id === RADIUS_PROVIDER_ID) configureRadiusMcpServer(provider, options);
	return 0;
}

function parseLoginRequest(
	args: string[],
): { type: "valid"; request: LoginRequest } | { type: "invalid"; message: string } {
	const usage = { type: "invalid", message: t("Usage: {usage}", { usage: AUTH_LOGIN_USAGE }) } as const;
	const request: LoginRequest = { providerRef: "", apiKey: false, browser: true };
	for (const arg of args) {
		if (arg === "--api-key") request.apiKey = true;
		else if (arg === "--no-browser") request.browser = false;
		else if (arg.startsWith("-") || request.providerRef) return usage;
		else request.providerRef = arg;
	}
	if (!request.providerRef) return usage;
	if (request.apiKey && !request.browser) {
		return {
			type: "invalid",
			message: t("--no-browser only applies to account sign-in; omit it with --api-key."),
		};
	}
	return { type: "valid", request };
}

/**
 * Account login unless `apiKey` asks for an API key. Providers without account login use their API key login, since
 * that is the only way in.
 */
function selectAuthType(
	provider: Provider,
	apiKey: boolean,
): { type: AuthType } | { type: "unavailable"; message: string } {
	const hasApiKeyLogin = provider.auth.apiKey?.login !== undefined;
	if (!apiKey && provider.auth.oauth) return { type: "oauth" };
	if (hasApiKeyLogin) return { type: "api_key" };
	if (apiKey && provider.auth.oauth) {
		return {
			type: "unavailable",
			message: t("{provider} has no API key login. Omit --api-key to sign in.", { provider: provider.name }),
		};
	}
	const method = provider.auth.apiKey?.name ?? t("ambient credentials");
	return {
		type: "unavailable",
		message: t("{provider} is configured outside {app} ({method}).", {
			provider: provider.name,
			app: APP_NAME,
			method,
		}),
	};
}

/** Adapt provider prompts and events to the command's selected sign-in method. */
function createLoginInteraction(
	providerId: string,
	authType: AuthType,
	request: LoginRequest,
	terminal: LoginTerminal,
	signal: AbortSignal,
): AuthInteraction {
	// Account logins list the browser sign-in first, as /login; API key setup asks every selection.
	const methodChoice = authType === "api_key" ? "ask" : request.browser ? "browser" : "other";
	let skippedMethods: string[] = [];

	async function selectMethod(prompt: Extract<AuthPrompt, { type: "select" }>, promptSignal: AbortSignal) {
		const [first, ...others] = prompt.options;
		if (methodChoice === "ask" || !first) {
			return selectInTerminal(prompt.message, prompt.options, terminal, promptSignal);
		}
		if (methodChoice === "browser") {
			skippedMethods = others.map((option) => option.label);
			return first.id;
		}
		const [onlyOther, ...moreOthers] = others;
		// A provider whose only method is the browser sign-in still gets it, without opening the browser.
		if (!onlyOther) return first.id;
		if (moreOthers.length > 0) return selectInTerminal(prompt.message, others, terminal, promptSignal);
		terminal.write(`${tSigninText(prompt.message)} ${tSigninText(onlyOther.label)}`);
		return onlyOther.id;
	}

	return {
		signal,
		prompt(prompt) {
			// The browser callback can finish a step before the pasted code, cancelling just that prompt.
			const promptSignal = prompt.signal ? AbortSignal.any([signal, prompt.signal]) : signal;
			if (prompt.type === "select") return selectMethod(prompt, promptSignal);
			// The placeholder is an address or an example code, so it stays as pi-ai wrote it.
			const placeholder = prompt.placeholder ? ` (${prompt.placeholder})` : "";
			const message = `${tSigninText(prompt.message)}${placeholder}: `;
			return prompt.type === "secret"
				? terminal.secret(message, promptSignal)
				: terminal.question(message, promptSignal);
		},
		notify(event) {
			if (event.type === "auth_url") {
				terminal.write(`${t("Open this URL to sign in:")}\n  ${displayUrl(event.url)}`);
				if (event.instructions) terminal.write(tSigninText(event.instructions));
				const target = webUrl(event.url);
				if (target !== undefined && request.browser) terminal.openUrl(target);
				// Providers without a method choice have nothing else to offer, so they get no hint.
				const rerun = `"${APP_NAME} auth login ${providerId} --no-browser"`;
				const [onlyMethod, ...moreMethods] = skippedMethods;
				if (onlyMethod !== undefined && moreMethods.length === 0) {
					terminal.write(
						t('To use "{method}" instead, run {command}', { method: tSigninText(onlyMethod), command: rerun }),
					);
				} else if (onlyMethod !== undefined) {
					const labels = skippedMethods.map((label) => `"${tSigninText(label)}"`).join(", ");
					terminal.write(
						t("Other sign-in methods: {methods}. Run {command} to choose one.", {
							methods: labels,
							command: rerun,
						}),
					);
				}
			} else if (event.type === "device_code") {
				terminal.write(
					t("Open {url} and enter code: {code}", { url: displayUrl(event.verificationUri), code: event.userCode }),
				);
				const target = webUrl(event.verificationUri);
				if (target !== undefined && request.browser && event.openBrowserOnConfirm !== false) {
					terminal.openUrl(target);
				}
				terminal.write(t("Waiting for authentication..."));
			} else if (event.type === "info") {
				terminal.write(tSigninText(event.message));
				for (const link of event.links ?? []) {
					const label = link.label ? `${tSigninText(link.label)}: ` : "";
					terminal.write(`  ${label}${displayUrl(link.url)}`);
				}
			} else {
				terminal.write(tSigninText(event.message));
			}
		},
	};
}

async function selectInTerminal(
	message: string,
	options: readonly { id: string; label: string; description?: string }[],
	terminal: LoginTerminal,
	signal: AbortSignal,
): Promise<string> {
	terminal.write(tSigninText(message));
	options.forEach((option, index) => {
		const description = option.description ? ` - ${tSigninText(option.description)}` : "";
		terminal.write(`  ${index + 1}. ${tSigninText(option.label)}${description}`);
	});
	while (true) {
		const answer = (await terminal.question(t("Select 1-{count}: ", { count: options.length }), signal)).trim();
		const option = /^\d+$/u.test(answer) ? options[Number(answer) - 1] : undefined;
		if (option) return option.id;
		terminal.write(t("Enter a number from 1 to {count}.", { count: options.length }));
	}
}

/** Fetch the provider's model catalog now, since dynamic catalogs stay empty until the first authenticated refresh. */
async function refreshProviderCatalog(
	provider: Provider,
	modelRuntime: ModelRuntime,
	terminal: LoginTerminal,
	signal: AbortSignal,
) {
	// The login is saved by now, so Ctrl+C only skips the refresh.
	const cancelled = () => {
		terminal.write(
			t("Skipped the {provider} model catalog refresh; {app} refreshes it on next start.", {
				provider: provider.name,
				app: APP_NAME,
			}),
		);
	};
	try {
		const result = await modelRuntime.refresh({
			providers: [provider.id],
			signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
		});
		if (signal.aborted) {
			cancelled();
		} else if (result.aborted) {
			terminal.write(
				t("The {provider} model catalog refresh timed out; {app} refreshes it on next start.", {
					provider: provider.name,
					app: APP_NAME,
				}),
			);
		} else if (result.errors.size > 0) {
			terminal.write(
				t("The {provider} model catalog could not be refreshed; {app} retries on next start.", {
					provider: provider.name,
					app: APP_NAME,
				}),
			);
		}
	} catch (error: unknown) {
		if (signal.aborted) {
			cancelled();
			return;
		}
		terminal.write(
			t("The {provider} model catalog could not be refreshed: {error}", {
				provider: provider.name,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
	}
}

/**
 * Point the Radius MCP server in the global mcp.json at the Radius login without asking, since the login is what the
 * server needs; /login asks instead. Nothing changes when a global server already uses this login.
 */
function configureRadiusMcpServer(provider: Provider, options: AuthLoginOptions): void {
	const { terminal } = options;
	const plan = planRadiusMcpServer(provider.id, options.agentDir, options.cwd);
	if (!plan) return;
	try {
		const replaced = addMcpServerConfig(plan.mcpPath, plan.name, plan.config);
		terminal.write(
			t('{verb} MCP server "{name}" in {path} to use the {provider} login.', {
				verb: replaced ? t("Updated") : t("Added"),
				name: plan.name,
				path: plan.mcpPath,
				provider: provider.name,
			}),
		);
	} catch (error: unknown) {
		terminal.error(
			t("Could not update {path}: {error}", {
				path: plan.mcpPath,
				error: error instanceof Error ? error.message : String(error),
			}),
		);
	}
}
