import { existsSync } from "node:fs";
import { t } from "../i18n/translate.ts";

export interface SessionCwdIssue {
	sessionFile?: string;
	sessionCwd: string;
	fallbackCwd: string;
}

interface SessionCwdSource {
	getCwd(): string;
	getSessionFile(): string | undefined;
}

export function getMissingSessionCwdIssue(
	sessionManager: SessionCwdSource,
	fallbackCwd: string,
): SessionCwdIssue | undefined {
	const sessionFile = sessionManager.getSessionFile();
	if (!sessionFile) {
		return undefined;
	}

	const sessionCwd = sessionManager.getCwd();
	if (!sessionCwd || existsSync(sessionCwd)) {
		return undefined;
	}

	return {
		sessionFile,
		sessionCwd,
		fallbackCwd,
	};
}

export function formatMissingSessionCwdError(issue: SessionCwdIssue): string {
	const sessionFile = issue.sessionFile ? `\n${t("Session file")}: ${issue.sessionFile}` : "";
	return t(
		"Stored session working directory does not exist: {sessionCwd}{sessionFile}\nCurrent working directory: {cwd}",
		{
			sessionCwd: issue.sessionCwd,
			sessionFile,
			cwd: issue.fallbackCwd,
		},
	);
}

export function formatMissingSessionCwdPrompt(issue: SessionCwdIssue): string {
	return t("Session cwd does not exist: {cwd}", { cwd: issue.sessionCwd });
}

/** How to open a session whose stored cwd is missing: run it in the current cwd once, or fork it there. */
export type MissingSessionCwdChoice = "continue" | "fork";

/** Prompt options for a missing session cwd, naming the current cwd; `undefined` cancels. */
export function getMissingSessionCwdOptions(
	issue: SessionCwdIssue,
): Array<{ label: string; value: MissingSessionCwdChoice | undefined }> {
	return [
		{ label: t("Continue in {cwd} (asks again next time)", { cwd: issue.fallbackCwd }), value: "continue" },
		{ label: t("Fork into {cwd} (new session ID, original kept)", { cwd: issue.fallbackCwd }), value: "fork" },
		{ label: t("Cancel"), value: undefined },
	];
}

export class MissingSessionCwdError extends Error {
	readonly issue: SessionCwdIssue;

	constructor(issue: SessionCwdIssue) {
		super(formatMissingSessionCwdError(issue));
		this.name = "MissingSessionCwdError";
		this.issue = issue;
	}
}

export function assertSessionCwdExists(sessionManager: SessionCwdSource, fallbackCwd: string): void {
	const issue = getMissingSessionCwdIssue(sessionManager, fallbackCwd);
	if (issue) {
		throw new MissingSessionCwdError(issue);
	}
}
