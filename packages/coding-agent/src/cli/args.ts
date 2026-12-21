/**
 * CLI argument parsing and help display
 */

import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import chalk from "chalk";
import { APP_NAME, CONFIG_DIR_NAME, ENV_AGENT_DIR, ENV_SESSION_DIR } from "../config.ts";
import type { ExtensionFlag } from "../core/extensions/types.ts";
import { getToolListError, type TuiMode } from "../core/settings-manager.ts";
import { type TranslateParams, t } from "../i18n/translate.ts";

export type Mode = "text" | "json" | "rpc";

export interface Args {
	provider?: string;
	model?: string;
	apiKey?: string;
	systemPrompt?: string;
	appendSystemPrompt?: string[];
	thinking?: ThinkingLevel;
	continue?: boolean;
	resume?: boolean;
	help?: boolean;
	version?: boolean;
	mode?: Mode;
	name?: string;
	noSession?: boolean;
	session?: string;
	sessionId?: string;
	fork?: string;
	sessionDir?: string;
	models?: string[];
	tools?: string[];
	excludeTools?: string[];
	noTools?: boolean;
	noBuiltinTools?: boolean;
	extensions?: string[];
	noExtensions?: boolean;
	noMcp?: boolean;
	print?: boolean;
	export?: string;
	noSkills?: boolean;
	skills?: string[];
	promptTemplates?: string[];
	noPromptTemplates?: boolean;
	themes?: string[];
	useTheme?: string;
	noThemes?: boolean;
	noContextFiles?: boolean;
	listModels?: string | true;
	offline?: boolean;
	tuiMode?: TuiMode;
	verbose?: boolean;
	projectTrustOverride?: boolean;
	messages: string[];
	fileArgs: string[];
	/** Unknown flags (potentially extension flags) - map of flag name to value */
	unknownFlags: Map<string, boolean | string>;
	/**
	 * The restriction and resource flags (tools, extensions, skills, prompt templates, themes, system prompts,
	 * context files, project trust, scoped models) with their values, as typed and in order. pi repeats them in the
	 * command a terminal resumes it with (OSC 7577).
	 */
	resumeFlags: string[];
	diagnostics: Array<{ type: "warning" | "error"; message: string }>;
}

const VALID_THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

export function isValidThinkingLevel(level: string): level is ThinkingLevel {
	return VALID_THINKING_LEVELS.includes(level as ThinkingLevel);
}

export function normalizeSessionName(value: string): string | undefined {
	const name = value.trim();
	return name.length > 0 ? name : undefined;
}

// Without these a resumed session would have other tools, resources or instructions than the one that ran, possibly
// more access. The other flags either live in the session (model, thinking level, name), pick the session, are
// cosmetic, or are secrets (--api-key) a terminal must not store.
const RESUME_FLAGS = new Set([
	"--tools",
	"-t",
	"--exclude-tools",
	"-xt",
	"--no-tools",
	"-nt",
	"--no-builtin-tools",
	"-nbt",
	"--extension",
	"-e",
	"--no-extensions",
	"-ne",
	"--no-mcp",
	"--skill",
	"--no-skills",
	"-ns",
	"--prompt-template",
	"--no-prompt-templates",
	"-np",
	"--theme",
	"--no-themes",
	"--no-context-files",
	"-nc",
	"--system-prompt",
	"--append-system-prompt",
	"--approve",
	"-a",
	"--no-approve",
	"-na",
	"--models",
]);

export function parseArgs(args: string[]): Args {
	const result: Args = {
		messages: [],
		fileArgs: [],
		unknownFlags: new Map(),
		resumeFlags: [],
		diagnostics: [],
	};

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		const flagStart = i;

		if (arg === "--") {
			for (const positionalArg of args.slice(i + 1)) {
				if (positionalArg.startsWith("@")) {
					result.fileArgs.push(positionalArg.slice(1));
				} else {
					result.messages.push(positionalArg);
				}
			}
			break;
		} else if (arg === "--help" || arg === "-h") {
			result.help = true;
		} else if (arg === "--version" || arg === "-v") {
			result.version = true;
		} else if (arg === "--mode") {
			const mode = args[i + 1];
			if (mode === undefined || mode.startsWith("-")) {
				result.diagnostics.push({ type: "error", message: t("--mode requires text, json, or rpc") });
				continue;
			}
			i++;
			if (mode !== "text" && mode !== "json" && mode !== "rpc") {
				result.diagnostics.push({
					type: "error",
					message: t('Invalid mode "{mode}". Valid values: text, json, rpc', { mode }),
				});
				continue;
			}
			result.mode = mode;
		} else if (arg === "--continue" || arg === "-c") {
			result.continue = true;
		} else if (arg === "--resume" || arg === "-r") {
			result.resume = true;
		} else if (arg === "--provider" && i + 1 < args.length) {
			result.provider = args[++i];
		} else if (arg === "--model" && i + 1 < args.length) {
			result.model = args[++i];
		} else if (arg === "--api-key" && i + 1 < args.length) {
			result.apiKey = args[++i];
		} else if (arg === "--system-prompt" && i + 1 < args.length) {
			result.systemPrompt = args[++i];
		} else if (arg === "--append-system-prompt" && i + 1 < args.length) {
			result.appendSystemPrompt = result.appendSystemPrompt ?? [];
			result.appendSystemPrompt.push(args[++i]);
		} else if (arg === "--name" || arg === "-n") {
			if (i + 1 < args.length) {
				result.name = args[++i];
			} else {
				result.diagnostics.push({ type: "error", message: t("--name requires a value") });
			}
		} else if (arg === "--no-session") {
			result.noSession = true;
		} else if (arg === "--session" && i + 1 < args.length) {
			result.session = args[++i];
		} else if (arg === "--session-id" && i + 1 < args.length) {
			result.sessionId = args[++i];
		} else if (arg === "--fork" && i + 1 < args.length) {
			result.fork = args[++i];
		} else if (arg === "--session-dir" && i + 1 < args.length) {
			result.sessionDir = args[++i];
		} else if (arg === "--models" && i + 1 < args.length) {
			result.models = args[++i]
				.split(",")
				.map((s) => s.trim())
				.filter((pattern) => pattern.length > 0);
		} else if (arg === "--no-tools" || arg === "-nt") {
			result.noTools = true;
		} else if (arg === "--no-builtin-tools" || arg === "-nbt") {
			result.noBuiltinTools = true;
		} else if ((arg === "--tools" || arg === "-t") && i + 1 < args.length) {
			const tools = args[++i]
				.split(",")
				.map((s) => s.trim())
				.filter((name) => name.length > 0);
			const error = getToolListError(tools);
			if (error) {
				result.diagnostics.push({ type: "error", message: t("{flag}: {error}", { flag: arg, error }) });
			} else {
				result.tools = tools;
			}
		} else if ((arg === "--exclude-tools" || arg === "-xt") && i + 1 < args.length) {
			result.excludeTools = args[++i]
				.split(",")
				.map((s) => s.trim())
				.filter((name) => name.length > 0);
		} else if (arg === "--thinking" && i + 1 < args.length) {
			const level = args[++i];
			if (isValidThinkingLevel(level)) {
				result.thinking = level;
			} else {
				result.diagnostics.push({
					type: "warning",
					message: t('Invalid thinking level "{level}". Valid values: {levels}', {
						level,
						levels: VALID_THINKING_LEVELS.join(", "),
					}),
				});
			}
		} else if (arg === "--print" || arg === "-p") {
			result.print = true;
			const next = args[i + 1];
			if (next !== undefined && !next.startsWith("@") && (!next.startsWith("-") || next.startsWith("---"))) {
				result.messages.push(next);
				i++;
			}
		} else if (arg === "--export" && i + 1 < args.length) {
			result.export = args[++i];
		} else if ((arg === "--extension" || arg === "-e") && i + 1 < args.length) {
			result.extensions = result.extensions ?? [];
			result.extensions.push(args[++i]);
		} else if (arg === "--no-extensions" || arg === "-ne") {
			result.noExtensions = true;
		} else if (arg === "--no-mcp") {
			result.noMcp = true;
		} else if (arg === "--skill" && i + 1 < args.length) {
			result.skills = result.skills ?? [];
			result.skills.push(args[++i]);
		} else if (arg === "--prompt-template" && i + 1 < args.length) {
			result.promptTemplates = result.promptTemplates ?? [];
			result.promptTemplates.push(args[++i]);
		} else if (arg === "--theme" && i + 1 < args.length) {
			result.themes = result.themes ?? [];
			result.themes.push(args[++i]);
		} else if (arg === "--use-theme") {
			const themeName = args[i + 1];
			if (themeName === undefined || themeName.startsWith("-")) {
				result.diagnostics.push({ type: "error", message: t("--use-theme requires a theme name") });
			} else {
				result.useTheme = themeName;
				i++;
			}
		} else if (arg === "--no-skills" || arg === "-ns") {
			result.noSkills = true;
		} else if (arg === "--no-prompt-templates" || arg === "-np") {
			result.noPromptTemplates = true;
		} else if (arg === "--no-themes") {
			result.noThemes = true;
		} else if (arg === "--no-context-files" || arg === "-nc") {
			result.noContextFiles = true;
		} else if (arg === "--list-models") {
			// Check if next arg is a search pattern (not a flag or file arg)
			if (i + 1 < args.length && !args[i + 1].startsWith("-") && !args[i + 1].startsWith("@")) {
				result.listModels = args[++i];
			} else {
				result.listModels = true;
			}
		} else if (arg === "--tui-mode") {
			const mode = args[i + 1];
			if (mode === "regular" || mode === "fullscreen") {
				result.tuiMode = mode;
				i++;
			} else if (mode === undefined || mode.startsWith("-")) {
				result.diagnostics.push({ type: "error", message: t("--tui-mode requires regular or fullscreen") });
			} else {
				i++;
				result.diagnostics.push({
					type: "error",
					message: t('Invalid TUI mode "{mode}". Valid values: regular, fullscreen', { mode }),
				});
			}
		} else if (arg === "--verbose") {
			result.verbose = true;
		} else if (arg === "--approve" || arg === "-a") {
			result.projectTrustOverride = true;
		} else if (arg === "--no-approve" || arg === "-na") {
			result.projectTrustOverride = false;
		} else if (arg === "--offline") {
			result.offline = true;
		} else if (arg.startsWith("@")) {
			result.fileArgs.push(arg.slice(1)); // Remove @ prefix
		} else if (arg.startsWith("--")) {
			const eqIndex = arg.indexOf("=");
			if (eqIndex !== -1) {
				result.unknownFlags.set(arg.slice(2, eqIndex), arg.slice(eqIndex + 1));
			} else {
				const flagName = arg.slice(2);
				const next = args[i + 1];
				if (next !== undefined && !next.startsWith("-") && !next.startsWith("@")) {
					result.unknownFlags.set(flagName, next);
					i++;
				} else {
					result.unknownFlags.set(flagName, true);
				}
			}
		} else if (arg.startsWith("-") && !arg.startsWith("--")) {
			result.diagnostics.push({ type: "error", message: t("Unknown option: {option}", { option: arg }) });
		} else if (!arg.startsWith("-")) {
			result.messages.push(arg);
		}

		// As typed, with the value the branch above consumed: a terminal compares the resume command with pi's
		// command line, so `-t read` must stay `-t read` and `./ext.ts` must stay relative (Rex does).
		if (RESUME_FLAGS.has(arg)) {
			result.resumeFlags.push(...args.slice(flagStart, i + 1));
		}
	}

	return result;
}

// The help blocks are data rows so every description is a t() source string; the column
// constants below reproduce the hand-aligned layout of the original template.
interface HelpOptionRow {
	flags: string;
	description: string;
	params?: TranslateParams;
	details?: string[];
}

const HELP_COMMANDS: ReadonlyArray<[string, string]> = [
	["install <source> [-l]", "Install extension source and add to settings"],
	["remove <source> [-l]", "Remove extension source from settings"],
	["uninstall <source> [-l]", "Alias for remove"],
	["update [source|self|pi]", "Update pi, extensions, or model catalogs"],
	["list", "List installed extensions from settings"],
	["config [-l]", "Open TUI to enable/disable package resources (Tab switches scope)"],
	["auth <command>", "Log in or out, print credentials, or check provider readiness"],
	["mcp <command>", "Manage MCP servers"],
	["<command> --help", "Show help for install/remove/uninstall/update/list/config/auth/mcp"],
];

const HELP_OPTIONS: readonly HelpOptionRow[] = [
	{ flags: "--provider <name>", description: "Provider to search for --model (requires --model)" },
	{
		flags: "--model <pattern>",
		description: 'Model pattern or ID (supports "provider/id" and optional ":<thinking>")',
	},
	{ flags: "--api-key <key>", description: "API key (defaults to env vars)" },
	{ flags: "--system-prompt <text>", description: "System prompt (default: coding assistant prompt)" },
	{
		flags: "--append-system-prompt <text>",
		description: "Append text or file contents to the system prompt (can be used multiple times)",
	},
	{ flags: "--mode <mode>", description: "Output mode: text (default), json, or rpc" },
	{ flags: "--print, -p", description: "Non-interactive mode: process prompt and exit" },
	{ flags: "--continue, -c", description: "Continue the most recent session for the current directory" },
	{ flags: "--resume, -r", description: "Pick a session to resume" },
	{ flags: "--session <path|id>", description: "Open a session by file path or full/partial ID" },
	{
		flags: "--session-id <id>",
		description: "Use the current directory's existing session with the ID, creating it otherwise",
	},
	{
		flags: "--fork <path|id>",
		description: "Fork a session by file path or full/partial ID into the current directory",
	},
	{
		flags: "--session-dir <dir>",
		description: "Directory for session storage and lookup (overrides {envSessionDir} and the sessionDir setting)",
		params: { envSessionDir: ENV_SESSION_DIR },
	},
	{
		flags: "--agent-dir <dir>",
		description: "Config directory for settings, auth, and resources (overrides {envAgentDir})",
		params: { envAgentDir: ENV_AGENT_DIR },
	},
	{ flags: "--no-session", description: "Don't save session (ephemeral)" },
	{ flags: "--name, -n <name>", description: "Set session display name" },
	{
		flags: "--models <patterns>",
		description: "Comma-separated model patterns for Ctrl+P cycling",
		details: ["Supports globs (anthropic/*, *sonnet*) and fuzzy matching"],
	},
	{ flags: "--no-tools, -nt", description: "Disable all tools by default (built-in and extension)" },
	{
		flags: "--no-builtin-tools, -nbt",
		description: "Disable built-in tools by default but keep extension/custom tools enabled",
	},
	{
		flags: "--tools, -t <tools>",
		description: "Comma-separated allowlist of tool names or patterns (*) to enable",
		details: [
			"Keeps MCP tools unless an entry starts with mcp__",
			"Only +name/-name entries add to or remove from the defaults",
		],
	},
	{
		flags: "--exclude-tools, -xt <tools>",
		description: "Comma-separated denylist of tool names or patterns (*) to disable",
		details: ["Applies to all tools, MCP tools included"],
	},
	{ flags: "--thinking <level>", description: "Set thinking level: off, minimal, low, medium, high, xhigh, max" },
	{
		flags: "--extension, -e <path>",
		description: "Load an extension file or builtin:<name> (can be used multiple times)",
	},
	{
		flags: "--no-extensions, -ne",
		description: "Disable extension discovery and built-in extensions (explicit -e paths still work)",
	},
	{ flags: "--no-mcp", description: "Disable built-in MCP support: no servers connect and no MCP tools" },
	{ flags: "--skill <path>", description: "Load a skill file or directory (can be used multiple times)" },
	{ flags: "--no-skills, -ns", description: "Disable skills discovery and loading" },
	{
		flags: "--prompt-template <path>",
		description: "Load a prompt template file or directory (can be used multiple times)",
	},
	{ flags: "--no-prompt-templates, -np", description: "Disable prompt template discovery and loading" },
	{ flags: "--theme <path>", description: "Load a theme file or directory (can be used multiple times)" },
	{ flags: "--use-theme <name[/name]>", description: "Set the initial interactive theme for this run" },
	{ flags: "--no-themes", description: "Disable theme discovery and loading" },
	{ flags: "--no-context-files, -nc", description: "Disable AGENTS.md and CLAUDE.md discovery and loading" },
	{ flags: "--export <file> [output]", description: "Export session file to HTML and exit" },
	{ flags: "--list-models [search]", description: "List available models (with optional fuzzy search)" },
	{ flags: "--verbose", description: "Force verbose startup (overrides quietStartup setting)" },
	{ flags: "--tui-mode <mode>", description: "TUI mode: fullscreen (default) or regular" },
	{ flags: "--approve, -a", description: "Trust project-local files for this run" },
	{ flags: "--no-approve, -na", description: "Ignore project-local files for this run" },
	{ flags: "--offline", description: "Disable startup network operations (same as PI_OFFLINE=1)" },
	{ flags: "--", description: "End option parsing; treat remaining arguments as messages/files" },
	{ flags: "--help, -h", description: "Show this help" },
	{ flags: "--version, -v", description: "Show version number" },
];

// Descriptions with {packageName} and friends document the substitutions pi update makes; they
// are passed to t() without params, so the braces stay verbatim.
const HELP_ENV_VARS: ReadonlyArray<[string, string]> = [
	["ANTHROPIC_AUTH_TOKEN", "Anthropic bearer auth token"],
	["ANTHROPIC_API_KEY", "Anthropic Claude API key"],
	["ANTHROPIC_OAUTH_TOKEN", "Anthropic OAuth token (alternative to API key)"],
	["ANT_LING_API_KEY", "Ant Ling API key"],
	["OPENAI_API_KEY", "OpenAI GPT API key"],
	["AZURE_OPENAI_API_KEY", "Azure OpenAI API key"],
	["AZURE_OPENAI_BASE_URL", "Azure OpenAI/Cognitive Services base URL (e.g. https://{resource}.openai.azure.com)"],
	["AZURE_OPENAI_RESOURCE_NAME", "Azure OpenAI resource name (alternative to base URL)"],
	["AZURE_OPENAI_API_VERSION", "Azure OpenAI API version (default: v1)"],
	["AZURE_OPENAI_DEPLOYMENT_NAME_MAP", "Azure OpenAI model=deployment map (comma-separated)"],
	["DEEPSEEK_API_KEY", "DeepSeek API key"],
	["NVIDIA_API_KEY", "NVIDIA NIM API key"],
	["GEMINI_API_KEY", "Google Gemini API key"],
	["GROQ_API_KEY", "Groq API key"],
	["CEREBRAS_API_KEY", "Cerebras API key"],
	["XAI_API_KEY", "xAI Grok API key"],
	["FIREWORKS_API_KEY", "Fireworks API key"],
	["TOGETHER_API_KEY", "Together AI API key"],
	["BASETEN_API_KEY", "Baseten API key"],
	["OPENROUTER_API_KEY", "OpenRouter API key"],
	["AI_GATEWAY_API_KEY", "Vercel AI Gateway API key"],
	["ZAI_API_KEY", "ZAI Coding Plan API key (Global)"],
	["ZAI_CODING_CN_API_KEY", "ZAI Coding Plan API key (China)"],
	["MISTRAL_API_KEY", "Mistral API key"],
	["MINIMAX_API_KEY", "MiniMax API key"],
	["MOONSHOT_API_KEY", "Moonshot AI API key"],
	["OPENCODE_API_KEY", "OpenCode Zen/OpenCode Go API key"],
	["KIMI_API_KEY", "Kimi For Coding API key"],
	["META_API_KEY", "Meta Model API key"],
	["CLOUDFLARE_API_KEY", "Cloudflare API token (Workers AI and AI Gateway)"],
	["CLOUDFLARE_ACCOUNT_ID", "Cloudflare account id (required for both)"],
	["CLOUDFLARE_GATEWAY_ID", "Cloudflare AI Gateway slug (required for AI Gateway)"],
	["QWEN_TOKEN_PLAN_TEAM_API_KEY", "Qwen Token Plan Team API key (international region)"],
	["QWEN_TOKEN_PLAN_TEAM_CN_API_KEY", "Qwen Token Plan Team API key (China region)"],
	["QWEN_TOKEN_PLAN_INDIVIDUAL_API_KEY", "Qwen Token Plan Individual API key (international region)"],
	["QWEN_TOKEN_PLAN_INDIVIDUAL_CN_API_KEY", "Qwen Token Plan Individual API key (China region)"],
	["XIAOMI_API_KEY", "Xiaomi MiMo API key (api.xiaomimimo.com billing)"],
	["XIAOMI_TOKEN_PLAN_CN_API_KEY", "Xiaomi MiMo Token Plan API key (China region)"],
	["XIAOMI_TOKEN_PLAN_AMS_API_KEY", "Xiaomi MiMo Token Plan API key (Amsterdam region)"],
	["XIAOMI_TOKEN_PLAN_SGP_API_KEY", "Xiaomi MiMo Token Plan API key (Singapore region)"],
	["AWS_PROFILE", "AWS profile for Amazon Bedrock"],
	["AWS_ACCESS_KEY_ID", "AWS access key for Amazon Bedrock"],
	["AWS_SECRET_ACCESS_KEY", "AWS secret key for Amazon Bedrock"],
	["AWS_BEARER_TOKEN_BEDROCK", "Bedrock API key (bearer token)"],
	["AWS_REGION", "AWS region for Amazon Bedrock (e.g., us-east-1)"],
	[ENV_AGENT_DIR, `Config directory (default: ~/${CONFIG_DIR_NAME}/agent, overridden by --agent-dir)`],
	[ENV_SESSION_DIR, "Session storage directory (overridden by --session-dir)"],
	["PI_PACKAGE_DIR", "Override package directory (for Nix/Guix store paths)"],
	["PI_OFFLINE", "Disable startup network operations when set to 1/true/yes"],
	["PI_SELF_UPDATE_COMMAND", "Command pi update runs to update pi itself ({packageName}, {version}, {installSpec})"],
	["PI_SHARE_VIEWER_URL", "Base URL for /share command (default: https://pi.dev/session/)"],
];

const HELP_TOOLS: ReadonlyArray<[string, string]> = [
	["read", "Read file contents"],
	["bash", "Execute bash commands"],
	["powershell", "Execute PowerShell commands on Windows"],
	["edit", "Edit files with find/replace"],
	["write", "Write files (creates/overwrites)"],
	["grep", "Search file contents (read-only, off by default)"],
	["find", "Find files by glob pattern (read-only, off by default)"],
	["ls", "List directory contents (read-only, off by default)"],
];

// Example commands stay verbatim (they show real syntax); only the comments translate.
const HELP_EXAMPLES: ReadonlyArray<[string, string[]]> = [
	["Print a provider API key for an external client", [`${APP_NAME} auth print-api-key --provider openai`]],
	[
		"Print an OAuth bearer token for an external client (refreshes if expired)",
		[`${APP_NAME} auth print-bearer-token --provider openai-codex`],
	],
	["Interactive mode", [APP_NAME]],
	["Interactive mode with initial prompt", [`${APP_NAME} "List all .ts files in src/"`]],
	["Include files in initial message", [`${APP_NAME} @prompt.md @image.png "What color is the sky?"`]],
	["Non-interactive mode (process and exit)", [`${APP_NAME} -p "List all .ts files in src/"`]],
	["Prompt beginning with a dash", [`${APP_NAME} -p -- "- Summarize these points"`]],
	["Multiple messages (interactive)", [`${APP_NAME} "Read package.json" "What dependencies do we have?"`]],
	["Continue previous session", [`${APP_NAME} --continue "What did we discuss?"`]],
	["Start a named session", [`${APP_NAME} --name "Refactor auth module"`]],
	["Use different model", [`${APP_NAME} --provider openai --model gpt-4o-mini "Help me refactor this code"`]],
	[
		"Use model with provider prefix (no --provider needed)",
		[`${APP_NAME} --model openai/gpt-4o "Help me refactor this code"`],
	],
	["Use model with thinking level shorthand", [`${APP_NAME} --model sonnet:high "Solve this complex problem"`]],
	["Limit model cycling to specific models", [`${APP_NAME} --models claude-sonnet,claude-haiku,gpt-4o`]],
	["Limit to a specific provider with glob pattern", [`${APP_NAME} --models "github-copilot/*"`]],
	["Cycle models with fixed thinking levels", [`${APP_NAME} --models sonnet:high,haiku:low`]],
	["Start with a specific thinking level", [`${APP_NAME} --thinking high "Solve this complex problem"`]],
	[
		"Read-only mode (no file modifications possible)",
		[`${APP_NAME} --tools read,grep,find,ls -p "Review the code in src/"`],
	],
	["Add codemode to the default tools", [`${APP_NAME} --tools +codemode`]],
	["Codemode with only the tools of one MCP server", [`${APP_NAME} --tools read,bash,codemode,'mcp__radius__*'`]],
	["Disable one tool while keeping the rest available", [`${APP_NAME} --exclude-tools ask_question`]],
	[
		"Export a session file to HTML",
		[
			`${APP_NAME} --export ~/${CONFIG_DIR_NAME}/agent/sessions/--path--/session.jsonl`,
			`${APP_NAME} --export session.jsonl output.html`,
		],
	],
];

export function printHelp(extensionFlags?: ExtensionFlag[]): void {
	const extensionFlagsText =
		extensionFlags && extensionFlags.length > 0
			? `\n${chalk.bold(t("Extension CLI Flags:"))}\n${extensionFlags
					.map((flag) => {
						const value = flag.type === "string" ? " <value>" : "";
						const description = flag.description ?? t("Registered by {path}", { path: flag.extensionPath });
						return `  --${flag.name}${value}`.padEnd(30) + description;
					})
					.join("\n")}\n`
			: "";

	// Command descriptions start at column 31, option descriptions and their detail lines at column 33.
	const commandsText = HELP_COMMANDS.map(([command, description]) => {
		const label = `${APP_NAME} ${command}`;
		return `  ${label.padEnd(31)}${t(description)}`;
	}).join("\n");
	const optionsText = HELP_OPTIONS.map((row) => {
		const line = `  ${row.flags}`.padEnd(33) + t(row.description, row.params);
		return [line, ...(row.details ?? []).map((detail) => `${" ".repeat(33)}${t(detail)}`)].join("\n");
	}).join("\n");
	const envColumn = Math.max(33, ...HELP_ENV_VARS.map(([name]) => name.length + 1));
	const envText = HELP_ENV_VARS.map(([name, description]) => `${name.padEnd(envColumn)}- ${t(description)}`).join(
		"\n",
	);
	const toolColumn = Math.max(...HELP_TOOLS.map(([name]) => name.length)) + 1;
	const toolsText = HELP_TOOLS.map(([name, description]) => `  ${name.padEnd(toolColumn)}- ${t(description)}`).join(
		"\n",
	);
	const examplesText = HELP_EXAMPLES.map(
		([comment, commands]) => `  # ${t(comment)}\n${commands.map((command) => `  ${command}`).join("\n")}`,
	).join("\n\n");

	console.log(
		`${[
			`${chalk.bold(APP_NAME)} - ${t("AI coding assistant with read, bash, edit, write tools")}`,
			`${chalk.bold(t("Usage:"))}\n  ${APP_NAME} [options] [--] [@files...] [messages...]`,
			`${chalk.bold(t("Commands:"))}\n${commandsText}`,
			`${chalk.bold(t("Options:"))}\n${optionsText}`,
			`${t("Extensions can register additional flags (e.g., --plan from plan-mode extension).")}${extensionFlagsText}`,
			`${chalk.bold(t("Examples:"))}\n${examplesText}`,
			`${chalk.bold(t("Environment Variables:"))}\n${envText}`,
			`${chalk.bold(t("Built-in Tool Names:"))}\n${toolsText}`,
		].join("\n\n")}\n`,
	);
}
