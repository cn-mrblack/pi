import * as path from "node:path";
import type { Container, EditorComponent, TUI } from "@earendil-works/pi-tui";
import { getAuthCredential } from "../../cli/auth-command.ts";
import type { AgentSession } from "../../core/agent-session.ts";
import {
	BUG_REPORT_CUSTOM_ENTRY_TYPE,
	type BugReportBundle,
	type BugReportSessionEntryData,
	bugReportArchiveFileName,
	collectBugReportDiagnostics,
	collectBugReportMetadata,
	writeBugReportArchive,
} from "../../core/bug-report.ts";
import { uploadBugReport } from "../../core/bug-report-upload.ts";
import { clearCrashLog, readCrashLog } from "../../core/crash-log.ts";
import type { KeybindingsManager } from "../../core/keybindings.ts";
import { getRadiusGatewayUrl, RADIUS_PROVIDER_ID } from "../../core/radius.ts";
import { serializeSessionBranch } from "../../core/session-export.ts";
import { t } from "../../i18n/translate.ts";
import { BorderedLoader } from "./components/bordered-loader.ts";
import { ExtensionEditorComponent } from "./components/extension-editor.ts";
import { ExtensionSelectorComponent } from "./components/extension-selector.ts";
import { createShareTrailingEntries } from "./session-share.ts";
import { theme } from "./theme/theme.ts";

interface BugReportContext {
	session: AgentSession;
	ui: TUI;
	editorContainer: Container;
	editor: EditorComponent;
	keybindings: KeybindingsManager;
	showStatus: (message: string) => void;
	showError: (message: string) => void;
}

interface BugReportOptions {
	hint?: string;
	includeSession: boolean;
	includeSummary: boolean;
	delivery: "upload" | "zip";
}

type Overlay = Container & { dispose?: () => void };

// English sources of the two consent paragraphs. Translated where the dialog is built, after startup sets the locale.
const DISCLAIMER =
	"This report goes to the Pi developers (Earendil) and is not shared publicly. It includes your pi version, operating system, the current model and provider configuration (without API keys), loaded extensions, settings, and provider error diagnostics from this session.";
const TRANSCRIPT_NOTE =
	"The transcript contains your messages, model output, tool calls and their results, including file contents and command output read during this session.";

/** Run the `/bug` flow: consent, optional summary, then upload or export. */
export async function reportBug(context: BugReportContext, initialHint?: string): Promise<void> {
	const options = await promptForOptions(context, initialHint);
	if (!options) {
		context.showStatus(t("Bug report cancelled"));
		return;
	}
	if (options.delivery === "upload" && process.env.PI_OFFLINE) {
		context.showError(t("Uploading bug reports requires online mode. Use Export as Zip instead."));
		return;
	}

	let summary: string | undefined;
	if (options.includeSummary) {
		const loader = showLoader(
			context,
			t("Writing summary with {model}...", { model: modelName(context.session.model?.name) }),
		);
		try {
			summary = await context.session.summarizeForBugReport({ hint: options.hint, signal: loader.signal });
		} catch (error: unknown) {
			restoreEditor(context, loader);
			if (loader.signal.aborted) context.showStatus(t("Bug report cancelled"));
			else context.showError(t("Failed to write bug report summary: {error}", { error: errorMessage(error) }));
			return;
		}
		restoreEditor(context, loader);
		if (loader.signal.aborted) {
			context.showStatus(t("Bug report cancelled"));
			return;
		}
	}

	let bundle: BugReportBundle;
	try {
		bundle = buildBundle(context.session, options, summary);
	} catch (error: unknown) {
		context.showError(t("Failed to build bug report: {error}", { error: errorMessage(error) }));
		return;
	}

	if (options.delivery === "upload") {
		const failure = await upload(context, bundle);
		if (failure === undefined) return;
		// The option is compared after the pick, so its translated text is built once and kept.
		const zip = t("Export as Zip");
		const fallback = await choose(
			context,
			t("Upload failed"),
			[zip, t("Cancel")],
			t("{failure}\n\nExport the report as a zip archive instead?", { failure }),
		);
		if (fallback !== zip) {
			context.showStatus(t("Bug report cancelled"));
			return;
		}
	}
	await exportZip(context, bundle);
}

async function promptForOptions(
	context: BugReportContext,
	initialHint: string | undefined,
): Promise<BugReportOptions | undefined> {
	const hint = await input(
		context,
		t("Report a bug"),
		`${t(DISCLAIMER)}\n\n${t("What went wrong? (optional)")}`,
		initialHint,
	);
	if (hint === null) return undefined;
	const yesTranscript = t("Yes, include the transcript");
	const no = t("No");
	const transcript = await choose(
		context,
		t("Include the session transcript?"),
		[yesTranscript, no],
		t(TRANSCRIPT_NOTE),
	);
	if (!transcript) return undefined;
	const includeSession = transcript !== no;
	let includeSummary = false;
	if (!includeSession) {
		const model = context.session.model;
		const yesSummary = t("Yes, generate a summary");
		const summary = await choose(
			context,
			t("Attach a summary written by {model} instead?", { model: modelName(model?.name) }),
			[yesSummary, no],
			t(
				"The transcript is sent to {provider} with your credentials and tokens. Only the generated summary is attached; the transcript stays on your machine.",
				{
					provider: model?.provider ?? t("your provider"),
				},
			),
		);
		if (!summary) return undefined;
		includeSummary = summary !== no;
	}
	const description = hint.trim();
	// Each option is compared after the pick, so their translated texts are built once and kept.
	const uploadOption = t("Upload Report");
	const zipOption = t("Export as Zip");
	const cancel = t("Cancel");
	const delivery = await choose(
		context,
		t("Bug report"),
		[uploadOption, zipOption, cancel],
		t(
			"Description: {description}\nTranscript: {transcript}\nSummary: {summary}\n\nUpload sends the report to {host}. Export writes a zip archive to the current directory instead.",
			{
				description: description || t("none"),
				transcript: includeSession ? t("included") : t("not included"),
				summary: includeSummary
					? t("written by {model}", { model: modelName(context.session.model?.name) })
					: t("none"),
				host: new URL(getRadiusGatewayUrl()).host,
			},
		),
	);
	if (!delivery || delivery === cancel) return undefined;
	return {
		hint: description || undefined,
		includeSession,
		includeSummary,
		delivery: delivery === uploadOption ? "upload" : "zip",
	};
}

function buildBundle(session: AgentSession, options: BugReportOptions, summary: string | undefined): BugReportBundle {
	const extensions = session.resourceLoader.getExtensions();
	return {
		metadata: collectBugReportMetadata({
			hint: options.hint,
			sessionId: session.sessionId,
			cwd: session.sessionManager.getCwd(),
			includeSession: options.includeSession,
			includeSummary: summary !== undefined,
			messageCount: session.messages.length,
			model: session.model,
			modelRuntime: session.modelRuntime,
			thinkingLevel: session.thinkingLevel,
			extensions: extensions.extensions,
			extensionErrors: extensions.errors,
			globalSettings: session.settingsManager.getGlobalSettings(),
			projectSettings: session.settingsManager.getProjectSettings(),
		}),
		diagnostics: collectBugReportDiagnostics(session.sessionManager, readCrashLog()),
		summary,
		sessionJsonl: options.includeSession
			? serializeSessionBranch(session.sessionManager, (parentId, timestamp) =>
					createShareTrailingEntries(session, parentId, timestamp),
				)
			: undefined,
	};
}

async function upload(context: BugReportContext, bundle: BugReportBundle): Promise<string | undefined> {
	const loader = showLoader(context, t("Uploading bug report..."));
	try {
		const provider = context.session.modelRuntime.getProvider(RADIUS_PROVIDER_ID);
		const token = provider
			? getAuthCredential(
					await context.session.modelRuntime.getAuth(RADIUS_PROVIDER_ID, { minOAuthValidityMs: 5 * 60_000 }),
				)
			: undefined;
		const result = await uploadBugReport(bundle, { token, signal: loader.signal });
		restoreEditor(context, loader);
		recordInSession(context.session, bundle, { delivery: "upload" });
		context.showStatus(t("Bug report uploaded. Report ID: {id}", { id: result.id }));
		return undefined;
	} catch (error: unknown) {
		restoreEditor(context, loader);
		if (loader.signal.aborted) {
			context.showStatus(t("Bug report cancelled"));
			return undefined;
		}
		return errorMessage(error);
	}
}

async function exportZip(context: BugReportContext, bundle: BugReportBundle): Promise<void> {
	const archivePath = path.join(process.cwd(), bugReportArchiveFileName(bundle.metadata.id));
	try {
		await writeBugReportArchive(bundle, archivePath);
	} catch (error: unknown) {
		context.showError(t("Failed to write bug report: {error}", { error: errorMessage(error) }));
		return;
	}
	recordInSession(context.session, bundle, { delivery: "zip", path: archivePath });
	context.showStatus(
		t("Bug report exported to: {path}\nReport ID: {id}", { path: archivePath, id: bundle.metadata.id }),
	);
}

function recordInSession(
	session: AgentSession,
	bundle: BugReportBundle,
	delivery: Pick<BugReportSessionEntryData, "delivery" | "path">,
): void {
	session.sessionManager.appendCustomEntry(BUG_REPORT_CUSTOM_ENTRY_TYPE, {
		id: bundle.metadata.id,
		createdAt: bundle.metadata.createdAt,
		hint: bundle.metadata.hint,
		sessionIncluded: bundle.metadata.session.included,
		summaryIncluded: bundle.metadata.session.summaryIncluded,
		...delivery,
	} satisfies BugReportSessionEntryData);
	if (bundle.diagnostics.crashes.length > 0) clearCrashLog();
}

function input(
	context: BugReportContext,
	title: string,
	description: string,
	initialValue?: string,
): Promise<string | null> {
	return new Promise((resolve) => {
		let component: ExtensionEditorComponent;
		const finish = (value: string | null) => {
			restoreEditor(context, component);
			resolve(value);
		};
		component = new ExtensionEditorComponent(
			context.ui,
			context.keybindings,
			title,
			initialValue,
			(value) => finish(value),
			() => finish(null),
			{ description },
			context.session.settingsManager.getExternalEditorCommand(),
		);
		showOverlay(context, component);
	});
}

function choose(
	context: BugReportContext,
	title: string,
	options: string[],
	description?: string,
): Promise<string | undefined> {
	return new Promise((resolve) => {
		let component: ExtensionSelectorComponent;
		const finish = (value?: string) => {
			restoreEditor(context, component);
			resolve(value);
		};
		component = new ExtensionSelectorComponent(title, options, finish, () => finish(), {
			tui: context.ui,
			description,
		});
		showOverlay(context, component);
	});
}

function showLoader(context: BugReportContext, message: string): BorderedLoader {
	const loader = new BorderedLoader(context.ui, theme, message);
	showOverlay(context, loader);
	return loader;
}

function showOverlay(context: BugReportContext, component: Overlay): void {
	context.editorContainer.clear();
	context.editorContainer.addChild(component);
	context.ui.setFocus(component);
	context.ui.requestRender();
}

function restoreEditor(context: BugReportContext, component: Overlay): void {
	component.dispose?.();
	context.editorContainer.clear();
	context.editorContainer.addChild(context.editor);
	context.ui.setFocus(context.editor);
	context.ui.requestRender();
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : t("Unknown error");
}

/** The model to name in the prompts, for a session that has no model yet. */
function modelName(name: string | undefined): string {
	return name ?? t("the current model");
}
