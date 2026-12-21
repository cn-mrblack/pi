/**
 * `pi mcp`: add, remove, and check MCP servers and sign in to them outside a session. Agents run it
 * through bash to configure servers, verify an `mcp.json` they wrote, and start an OAuth sign-in;
 * the user only approves access in the browser. Running sessions pick up new credentials on their
 * next turn.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import chalk from "chalk";
import { APP_NAME, CONFIG_DIR_NAME } from "../../config.ts";
import { validateMcpServerConfig } from "../../core/mcp-servers.ts";
import { ModelRuntime } from "../../core/model-runtime.ts";
import { ProjectTrustStore } from "../../core/trust-manager.ts";
import { t } from "../../i18n/translate.ts";
import { openBrowser } from "../../utils/open-browser.ts";
import { questionTerminal } from "../../utils/terminal-question.ts";
import {
	addMcpServerConfig,
	getMcpToolExposure,
	type LoadedMcpConfig,
	loadMcpConfig,
	type McpServerEntry,
	removeMcpServerConfig,
} from "./config.ts";
import {
	createDefaultTransport,
	McpOAuthCredentialStore,
	McpServerConnection,
	McpServerLog,
	McpSignInCancelledError,
	signInMcpServer,
} from "./runtime.ts";

/** The environment-variable spelling of `--bearer-token-env-var` and `--oauth-client-secret` in the usage text. */
const ENV_PLACEHOLDER = `\${NAME}`;

/** Usage text of `pi mcp`; built when it prints, after startup sets the locale. */
function help(): string {
	return `${chalk.bold(t("Usage:"))}
  ${APP_NAME} mcp add <server> [options] -- <command> [args...]
  ${APP_NAME} mcp add <server> [options] --url <url>
  ${APP_NAME} mcp remove <server> [-l]
  ${APP_NAME} mcp list [--json]
  ${APP_NAME} mcp login <server> [-l] [--timeout <seconds>]
  ${APP_NAME} mcp logout <server> [-l]

${t("Configure and check MCP servers and sign in to OAuth servers without starting a session.")}
${t("Reads ~/{config}/agent/mcp.json and, in trusted projects, {config}/mcp.json.", { config: CONFIG_DIR_NAME })}

${t("Commands:")}
  add <server>            ${t("Add or replace a server in mcp.json")}
  remove <server>         ${t("Remove a server from mcp.json")}
  list                    ${t("Show state, tools, and errors (exits 1 on failure)")}
  login <server>          ${t("Sign in through the browser")}
  logout <server>         ${t("Delete the stored OAuth credentials")}

${t("Options for add, remove, login, and logout:")}
  -l, --local             ${t("Use {config}/mcp.json in the current project instead of the global file", { config: CONFIG_DIR_NAME })}

${t("Options for add:")}
  --url <url>             ${t("Streamable HTTP server URL (instead of a command)")}
  --env <KEY=VALUE>       ${t("Environment variable for a stdio server (repeatable)")}
  --cwd <dir>             ${t("Working directory for a stdio server")}
  --header <KEY=VALUE>    ${t("HTTP header (repeatable)")}
  --bearer-token-env-var <NAME>
                          ${t('Send "Authorization: Bearer {name}"', { name: ENV_PLACEHOLDER })}
  --oauth-client-id <id>  ${t("Pre-registered OAuth client id")}
  --oauth-client-secret <secret>
                          ${t("OAuth client secret (may be {name} or !command)", { name: ENV_PLACEHOLDER })}
  --oauth-callback-port <port>
                          ${t("Fixed OAuth callback port")}
  --oauth-client-name <name>
                          ${t("Client name sent when registering with the OAuth server")}
  --oauth-client-registration <mode>
                          ${t("auto (default), cimd, or dcr")}
  --exposure <mode>       ${t("codemode (default), deferred, direct, or hidden")}
  --description <text>    ${t("What the server offers, shown in the system prompt")}

${t("Other options:")}
  --json                  ${t("Print the list as JSON")}
  --timeout <seconds>     ${t("Time limit for the whole sign-in (default: {seconds})", { seconds: DEFAULT_LOGIN_TIMEOUT_SECONDS })}`;
}

function helpHint(): string {
	return chalk.dim(t('Use "{app} mcp --help" for usage.', { app: APP_NAME }));
}

const DEFAULT_LOGIN_TIMEOUT_SECONDS = 300;

export interface McpCommandOptions {
	cwd: string;
	agentDir: string;
	/** Defaults to `mcp-auth.json` in the agent directory. */
	credentials?: McpOAuthCredentialStore;
	/** Token of a pi provider, for servers with `auth.provider`. Defaults to the agent directory's `auth.json`. */
	providerToken?: (provider: string) => Promise<string | undefined>;
	/** Defaults to the platform browser. */
	openUrl?: (url: string) => void;
	/** Defaults to console output. */
	log?: (line: string) => void;
	error?: (line: string) => void;
}

interface ServerReport {
	name: string;
	scope: string;
	source: string;
	/** Project `mcp.json` that overrides `enabled`, `exposure`, or `toolExposure` of this global server. */
	override?: string;
	enabled: boolean;
	exposure: string;
	transport: string;
	/** The pi provider whose token the server receives, from `auth.provider`. */
	authProvider?: string;
	state: string;
	tools: string[];
	/** Tools whose exposure differs from the server's, from `toolExposure`. */
	toolExposure?: Record<string, string>;
	/** Whether the server offers resources. They are not listed: listing every one can take long. */
	resources?: true;
	error?: string;
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function describeTransport(entry: McpServerEntry): string {
	const { config } = entry;
	return "url" in config ? config.url : [config.command, ...(config.args ?? [])].join(" ");
}

function getAuthProvider(entry: McpServerEntry): string | undefined {
	return "url" in entry.config ? entry.config.auth?.provider : undefined;
}

function createConnection(
	entry: McpServerEntry,
	options: McpCommandOptions,
	credentials: McpOAuthCredentialStore,
	providerToken: (provider: string) => Promise<string | undefined>,
) {
	return new McpServerConnection({
		entry,
		cwd: options.cwd,
		createTransport: createDefaultTransport,
		credentials,
		providerToken,
		log: new McpServerLog(join(options.agentDir, "mcp.log")),
		onTools: () => {},
	});
}

/**
 * Reads provider tokens from the agent directory's credentials, refreshing expired OAuth tokens like a
 * session does. The model runtime is created on the first request, so servers without `auth.provider`
 * do not load it.
 */
function createProviderTokenReader(agentDir: string): (provider: string) => Promise<string | undefined> {
	let runtime: Promise<ModelRuntime> | undefined;
	return async (provider) => {
		runtime ??= ModelRuntime.create({
			authPath: join(agentDir, "auth.json"),
			modelsPath: join(agentDir, "models.json"),
			refreshOnCreate: false,
		});
		try {
			return (await (await runtime).getAuth(provider))?.auth.apiKey;
		} catch {
			// Missing or unrefreshable credentials: the server's 401 then reports that sign-in is needed.
			return undefined;
		}
	};
}

/** Short spellings of options. `-l`/`--local` match `pi install`. */
const OPTION_ALIASES = new Map([["-l", "--local"]]);

interface ParsedOptions {
	positional: string[];
	values: Map<string, string | true>;
	/** Values of `list` options, in order. */
	lists: Map<string, string[]>;
}

/**
 * Parse `--name value` options; returns undefined and reports unknown ones. `--` ends the options,
 * as does reaching `maxPositionals` positional arguments: the remaining arguments are positional,
 * so a command's own options (`add <server> <command> --flag`) are passed through.
 */
function parseOptions(
	args: string[],
	known: Record<string, "flag" | "value" | "list">,
	error: (line: string) => void,
	maxPositionals = Number.POSITIVE_INFINITY,
): ParsedOptions | undefined {
	const positional: string[] = [];
	const values = new Map<string, string | true>();
	const lists = new Map<string, string[]>();
	for (let index = 0; index < args.length; index++) {
		const typed = args[index];
		const arg = OPTION_ALIASES.get(typed) ?? typed;
		if (arg === "--" || positional.length >= maxPositionals) {
			positional.push(...args.slice(arg === "--" ? index + 1 : index));
			break;
		}
		if (!arg.startsWith("--")) {
			positional.push(arg);
			continue;
		}
		const name = arg.slice(2);
		const kind = known[name];
		if (!kind) {
			error(`${t("Unknown option {option}.", { option: typed })}\n${helpHint()}`);
			return undefined;
		}
		if (kind === "flag") {
			values.set(name, true);
			continue;
		}
		const value = args[++index];
		if (value === undefined) {
			error(t("{flag} needs a value.", { flag: arg }));
			return undefined;
		}
		if (kind === "list") lists.set(name, [...(lists.get(name) ?? []), value]);
		else values.set(name, value);
	}
	return { positional, values, lists };
}

/** Run `pi mcp <args>` and return the exit code. */
export async function runMcpCommand(args: string[], options: McpCommandOptions): Promise<number> {
	const log = options.log ?? ((line: string) => console.log(line));
	const error = options.error ?? ((line: string) => console.error(line));
	const [command, ...rest] = args;
	if (command === undefined || command === "help" || args.includes("--help") || args.includes("-h")) {
		log(help());
		return 0;
	}

	const projectConfig = join(options.cwd, CONFIG_DIR_NAME, "mcp.json");
	if (command === "add" || command === "remove") {
		return command === "add"
			? add(rest, projectConfig, options, log, error)
			: remove(rest, projectConfig, options, log, error);
	}
	const projectTrusted = new ProjectTrustStore(options.agentDir).get(options.cwd) === true;
	const loaded = loadMcpConfig({ agentDir: options.agentDir, cwd: options.cwd, projectTrusted });
	// A path, so `list` can print it in the active locale and keep its JSON `note` as it is.
	const untrustedConfigPath = !projectTrusted && existsSync(projectConfig) ? projectConfig : undefined;
	const credentials = options.credentials ?? new McpOAuthCredentialStore();
	const providerToken = options.providerToken ?? createProviderTokenReader(options.agentDir);

	switch (command) {
		case "list": {
			const parsed = parseOptions(rest, { json: "flag" }, error);
			if (!parsed) return 1;
			if (parsed.positional.length > 0) {
				error(`${t("Usage:")} ${APP_NAME} mcp list [--json]\n${helpHint()}`);
				return 1;
			}
			return list(loaded, parsed.values.has("json"), untrustedConfigPath, options, credentials, providerToken, log);
		}
		case "login":
		case "logout": {
			const parsed = parseOptions(
				rest,
				command === "login" ? { local: "flag", timeout: "value" } : { local: "flag" },
				error,
			);
			if (!parsed) return 1;
			const [name, ...extra] = parsed.positional;
			if (!name || extra.length > 0) {
				error(`${t("Usage:")} ${APP_NAME} mcp ${command} <server> [-l]\n${helpHint()}`);
				return 1;
			}
			const entry = loaded.servers.find((server) => server.name === name);
			if (!entry) {
				const names = loaded.servers.map((server) => server.name);
				const suggestion = names.find((candidate) => editDistance(candidate, name) <= 2);
				error(
					t('No MCP server named "{name}". {hint}Configured: {configured}.', {
						name,
						// Each part ends with a space, so the sentence separator lives in each language's template.
						hint: [
							suggestion ? `${t('Did you mean "{server}"?', { server: suggestion })} ` : "",
							untrustedConfigPath ? `${untrustedNote(untrustedConfigPath)} ` : "",
						].join(""),
						configured: names.join(", ") || t("none"),
					}),
				);
				return 1;
			}
			if (parsed.values.has("local") && entry.scope !== "project") {
				error(
					t('MCP server "{name}" is defined in {source}, not in the project; omit --local.', {
						name,
						source: entry.source,
					}),
				);
				return 1;
			}
			const authProvider = getAuthProvider(entry);
			if (authProvider) {
				error(
					t(
						'MCP server "{name}" uses the credentials of provider "{provider}". Run "{app} auth {action} {provider}".',
						{
							name,
							provider: authProvider,
							app: APP_NAME,
							action: command,
						},
					),
				);
				return 1;
			}
			const connection = createConnection(entry, options, credentials, providerToken);
			const url = connection.oauthUrl;
			if (!url) {
				error(
					t('MCP server "{name}" does not use OAuth. Only HTTP servers without an Authorization header do.', {
						name,
					}),
				);
				return 1;
			}
			if (command === "logout") {
				const removed = credentials.remove(name, url);
				log(
					removed
						? t('Signed out of MCP server "{name}".', { name })
						: t('No stored credentials for MCP server "{name}".', { name }),
				);
				return 0;
			}
			const timeout = Number(parsed.values.get("timeout") ?? DEFAULT_LOGIN_TIMEOUT_SECONDS);
			if (!Number.isFinite(timeout) || timeout <= 0) {
				error(t("--timeout must be a positive number of seconds."));
				return 1;
			}
			try {
				return await login(entry, connection, url, timeout * 1000, options, credentials, log, error);
			} finally {
				await connection.close();
			}
		}
		default:
			error(`${t('Unknown mcp command "{command}".', { command })}\n${helpHint()}`);
			return 1;
	}
}

/** Why `pi mcp` skips the project's `mcp.json`: the project is not trusted yet. */
function untrustedNote(configPath: string): string {
	return t("{path} is ignored because the project is not trusted. Start {app} in the project to trust it.", {
		path: configPath,
		app: APP_NAME,
	});
}

/** Levenshtein distance, to suggest a configured server name for a mistyped one. */
function editDistance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
	for (let i = 1; i <= a.length; i++) {
		const current = [i];
		for (let j = 1; j <= b.length; j++) {
			current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
		}
		previous = current;
	}
	return previous[b.length];
}

/** Parse `KEY=VALUE` pairs of a repeatable option into a record. */
function parsePairs(option: string, pairs: string[] | undefined, error: (line: string) => void) {
	if (!pairs) return {};
	const record: Record<string, string> = {};
	for (const pair of pairs) {
		const separator = pair.indexOf("=");
		if (separator <= 0) {
			error(t('--{option} expects KEY=VALUE, got "{value}".', { option, value: pair }));
			return undefined;
		}
		record[pair.slice(0, separator)] = pair.slice(separator + 1);
	}
	return record;
}

function add(
	args: string[],
	projectConfig: string,
	options: McpCommandOptions,
	log: (line: string) => void,
	error: (line: string) => void,
): number {
	const usage = `${t("Usage:")} ${APP_NAME} mcp add <server> [options] (--url <url> | -- <command> [args...])\n${helpHint()}`;
	const parsed = parseOptions(
		args,
		{
			local: "flag",
			url: "value",
			env: "list",
			cwd: "value",
			header: "list",
			"bearer-token-env-var": "value",
			"oauth-client-id": "value",
			"oauth-client-secret": "value",
			"oauth-callback-port": "value",
			"oauth-client-name": "value",
			"oauth-client-registration": "value",
			exposure: "value",
			description: "value",
		},
		error,
		2,
	);
	if (!parsed) return 1;
	const { positional, values, lists } = parsed;
	const [name, ...command] = positional;
	const url = values.get("url");
	if (!name || (url === undefined) === (command.length === 0)) {
		error(usage);
		return 1;
	}
	const value = (option: string) => {
		const found = values.get(option);
		return typeof found === "string" ? found : undefined;
	};
	const exposure = value("exposure");
	const httpOnly = [
		"header",
		"bearer-token-env-var",
		"oauth-client-id",
		"oauth-client-secret",
		"oauth-callback-port",
		"oauth-client-name",
		"oauth-client-registration",
	];
	const stdioOnly = ["env", "cwd"];
	const misplaced = (url === undefined ? httpOnly : stdioOnly).find(
		(option) => values.has(option) || lists.has(option),
	);
	if (misplaced) {
		error(
			url === undefined
				? t("--{option} only applies to HTTP servers (--url).", { option: misplaced })
				: t("--{option} only applies to stdio servers.", { option: misplaced }),
		);
		return 1;
	}

	let config: Record<string, unknown>;
	if (typeof url === "string") {
		const headers = parsePairs("header", lists.get("header"), error);
		if (!headers) return 1;
		const bearer = value("bearer-token-env-var");
		if (bearer !== undefined) headers.Authorization = `Bearer \${${bearer}}`;
		const port = value("oauth-callback-port");
		const oauth = {
			...(value("oauth-client-id") === undefined ? {} : { clientId: value("oauth-client-id") }),
			...(value("oauth-client-secret") === undefined ? {} : { clientSecret: value("oauth-client-secret") }),
			...(port === undefined ? {} : { callbackPort: Number(port) }),
			...(value("oauth-client-name") === undefined ? {} : { clientName: value("oauth-client-name") }),
			...(value("oauth-client-registration") === undefined
				? {}
				: { clientRegistration: value("oauth-client-registration") }),
		};
		config = {
			url,
			...(Object.keys(headers).length > 0 ? { headers } : {}),
			...(Object.keys(oauth).length > 0 ? { oauth } : {}),
		};
	} else {
		const env = parsePairs("env", lists.get("env"), error);
		if (!env) return 1;
		const [executable, ...commandArgs] = command;
		config = {
			command: executable,
			...(commandArgs.length > 0 ? { args: commandArgs } : {}),
			...(Object.keys(env).length > 0 ? { env } : {}),
			...(value("cwd") === undefined ? {} : { cwd: value("cwd") }),
		};
	}
	if (exposure !== undefined) config.exposure = exposure;
	const description = value("description");
	if (description !== undefined) config.description = description;
	const validated = validateMcpServerConfig(name, config);
	if (typeof validated === "string") {
		error(validated);
		return 1;
	}

	const project = values.has("local");
	const path = project ? projectConfig : join(options.agentDir, "mcp.json");
	const scope = project ? "project" : "global";
	let replaced: boolean;
	try {
		replaced = addMcpServerConfig(path, name, validated);
	} catch (addError) {
		error(t("Could not update {path}: {error}", { path, error: errorMessage(addError) }));
		return 1;
	}
	log(
		t('{verb} {scope} MCP server "{name}" in {path}.', {
			verb: replaced ? t("Replaced") : t("Added"),
			scope,
			name,
			path,
		}),
	);
	if (project && new ProjectTrustStore(options.agentDir).get(options.cwd) !== true) {
		log(
			t("The project is not trusted, so {path} is ignored until you start {app} in the project and trust it.", {
				path,
				app: APP_NAME,
			}),
		);
	}
	// HTTP servers without an Authorization header may use OAuth.
	const mayNeedSignIn =
		"url" in validated &&
		!Object.keys(validated.headers ?? {}).some((header) => header.toLowerCase() === "authorization");
	log(
		mayNeedSignIn
			? t("Check it with: {list}. If it requires sign-in: {login}", {
					list: `${APP_NAME} mcp list`,
					login: `${APP_NAME} mcp login ${name}`,
				})
			: t("Check it with: {command}", { command: `${APP_NAME} mcp list` }),
	);
	return 0;
}

function remove(
	args: string[],
	projectConfig: string,
	options: McpCommandOptions,
	log: (line: string) => void,
	error: (line: string) => void,
): number {
	const parsed = parseOptions(args, { local: "flag" }, error);
	if (!parsed) return 1;
	const [name, ...extra] = parsed.positional;
	if (!name || extra.length > 0) {
		error(`${t("Usage:")} ${APP_NAME} mcp remove <server> [-l]\n${helpHint()}`);
		return 1;
	}
	const project = parsed.values.has("local");
	const globalConfig = join(options.agentDir, "mcp.json");
	const path = project ? projectConfig : globalConfig;
	const scope = project ? "project" : "global";
	let removed: boolean;
	try {
		removed = removeMcpServerConfig(path, name);
	} catch (removeError) {
		error(t("Could not update {path}: {error}", { path, error: errorMessage(removeError) }));
		return 1;
	}
	if (removed) {
		log(t('{verb} {scope} MCP server "{name}" from {path}.', { verb: t("Removed"), scope, name, path }));
		return 0;
	}
	const other = loadMcpConfig({ agentDir: options.agentDir, cwd: options.cwd, projectTrusted: true }).servers.find(
		(server) => server.name === name && server.scope !== scope,
	);
	error(
		t('No {scope} MCP server named "{name}" in {path}. {found}', {
			scope,
			name,
			path,
			found: other
				? t("It is defined in {source}; {flag}.", {
						source: other.source,
						flag: other.scope === "project" ? t("use --local") : t("omit --local"),
					})
				: "",
		}),
	);
	return 1;
}

async function list(
	loaded: LoadedMcpConfig,
	json: boolean,
	untrustedConfigPath: string | undefined,
	options: McpCommandOptions,
	credentials: McpOAuthCredentialStore,
	providerToken: (provider: string) => Promise<string | undefined>,
	log: (line: string) => void,
): Promise<number> {
	const reports = await Promise.all(
		loaded.servers.map(async (entry): Promise<ServerReport> => {
			const authProvider = getAuthProvider(entry);
			const report: ServerReport = {
				name: entry.name,
				scope: entry.scope ?? "global",
				source: entry.source,
				...(entry.override ? { override: entry.override } : {}),
				enabled: entry.config.enabled !== false,
				exposure: entry.config.exposure ?? "codemode",
				transport: describeTransport(entry),
				...(authProvider ? { authProvider } : {}),
				state: "disabled",
				tools: [],
			};
			if (!report.enabled) return report;
			const connection = createConnection(entry, options, credentials, providerToken);
			try {
				await connection.getClient();
			} catch {
				// The connection records the state and error.
			}
			report.state = connection.state;
			report.tools = connection.tools.map((tool) => tool.name);
			const overrides = connection.tools.flatMap((tool) => {
				const exposure = getMcpToolExposure(entry.config, tool.name);
				return exposure === report.exposure ? [] : [[tool.name, exposure] as const];
			});
			if (overrides.length > 0) report.toolExposure = Object.fromEntries(overrides);
			if (connection.hasResources) report.resources = true;
			if (connection.state !== "connected" && connection.error) report.error = connection.error;
			await connection.close();
			return report;
		}),
	);
	const failed = loaded.errors.length > 0 || reports.some((report) => report.enabled && report.state !== "connected");

	if (json) {
		log(
			JSON.stringify(
				{
					servers: reports,
					errors: loaded.errors,
					// The machine-readable note stays in English like the rest of the payload.
					...(untrustedConfigPath
						? {
								note: `${untrustedConfigPath} is ignored because the project is not trusted. Start ${APP_NAME} in the project to trust it.`,
							}
						: {}),
				},
				null,
				2,
			),
		);
		return failed ? 1 : 0;
	}
	if (reports.length === 0 && loaded.errors.length === 0) {
		log(
			t("No MCP servers configured. Add them to {path} or .pi/mcp.json.", {
				path: join(options.agentDir, "mcp.json"),
			}),
		);
	}
	for (const report of reports) {
		const state =
			report.state === "connected"
				? `${t("connected")}${t(report.tools.length === 1 ? ", {count} tool" : ", {count} tools", {
						count: report.tools.length,
					})}`
				: report.state === "needs-auth"
					? t("needs sign-in")
					: t(report.state);
		log(`${report.name}: ${state} (${report.exposure}, ${report.scope})`);
		log(`  ${report.transport}`);
		if (report.override) log(`  ${t("project override: {path}", { path: report.override })}`);
		if (report.state === "needs-auth") {
			log(
				report.authProvider
					? t("  sign in with: /login {provider} in {app}", { provider: report.authProvider, app: APP_NAME })
					: t("  sign in with: {command}", { command: `${APP_NAME} mcp login ${report.name}` }),
			);
		}
		if (report.tools.length > 0) {
			const tools = report.tools.map((tool) => {
				const exposure = report.toolExposure?.[tool];
				return exposure ? `${tool} [${exposure}]` : tool;
			});
			log(`  ${t("tools")}: ${tools.join(", ")}`);
		}
		if (report.resources) log(`  ${t("offers resources")}`);
		if (report.error) log(`  ${report.error.split("\n").join("\n  ")}`);
	}
	for (const configError of loaded.errors) log(t("config error: {error}", { error: configError }));
	if (untrustedConfigPath) log(untrustedNote(untrustedConfigPath));
	return failed ? 1 : 0;
}

async function login(
	entry: McpServerEntry,
	connection: McpServerConnection,
	url: string,
	timeoutMs: number,
	options: McpCommandOptions,
	credentials: McpOAuthCredentialStore,
	log: (line: string) => void,
	error: (line: string) => void,
): Promise<number> {
	const { name } = entry;
	// Connecting first answers whether a sign-in is needed and records the server's challenge.
	try {
		await connection.getClient();
		log(t('Already signed in to MCP server "{name}" ({count} tools).', { name, count: connection.tools.length }));
		return 0;
	} catch {
		if (connection.state !== "needs-auth") {
			error(
				t('MCP server "{name}" failed to connect: {error}', {
					name,
					error: connection.error ?? t("unknown error"),
				}),
			);
			return 1;
		}
	}

	const openUrl = options.openUrl ?? openBrowser;
	const interactive = process.stdin.isTTY === true && options.openUrl === undefined;
	try {
		await signInMcpServer({
			serverUrl: url,
			store: credentials.forServer(name, url),
			settings: connection.oauthSettings(),
			challenge: connection.challenge,
			prompt: {
				showAuthorizationUrl: (authorizationUrl) => {
					log(t('Sign in to MCP server "{name}" in your browser:\n{url}', { name, url: authorizationUrl.href }));
					openUrl(authorizationUrl.href);
				},
				promptForRedirectUrl: (signal) => waitForRedirectUrl(signal, interactive),
			},
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch (signInError) {
		error(
			signInError instanceof McpSignInCancelledError
				? t('Sign-in to MCP server "{name}" was cancelled or not completed within {seconds} seconds.', {
						name,
						seconds: Math.round(timeoutMs / 1000),
					})
				: t('Sign-in to MCP server "{name}" failed: {error}', { name, error: errorMessage(signInError) }),
		);
		return 1;
	}
	connection.challenge = undefined;
	try {
		await connection.reconnect();
	} catch (connectError) {
		error(t("Signed in, but {error}", { error: errorMessage(connectError) }));
		return 1;
	}
	log(t('Signed in to MCP server "{name}" ({count} tools).', { name, count: connection.tools.length }));
	return 0;
}

/**
 * The pasted redirect URL in a terminal; otherwise only the browser callback can finish the sign-in.
 * Resolves to undefined on cancellation or EOF, or when the callback arrives or the sign-in times out.
 */
async function waitForRedirectUrl(signal: AbortSignal, interactive: boolean): Promise<string | undefined> {
	if (!interactive) {
		if (!signal.aborted) await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
		return undefined;
	}
	try {
		return await questionTerminal(
			t("If the browser cannot reach this machine, paste the URL it was redirected to: "),
			{ signal, output: process.stderr },
		);
	} catch {
		return undefined;
	}
}
