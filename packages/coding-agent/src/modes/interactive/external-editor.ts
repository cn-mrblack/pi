import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TUI, TuiMainScreen } from "@earendil-works/pi-tui";
import { t } from "../../i18n/translate.ts";
import { stripBom } from "../../utils/text.ts";

export interface ExternalEditorOptions {
	command: string;
	content: string;
}

export type ExternalEditorResult = { status: "complete"; content: string } | { status: "failed"; message: string };

/** Leave the transcript in terminal scrollback while the external editor owns the terminal. */
export function stopForExternalEditor(tui: TUI): void {
	if (tui.mode === "regular") {
		tui.stop();
		return;
	}

	// Without a viewport height the fullscreen layout gives the transcript just one row.
	// Render the same children directly, clearing the previous dump on repeated launches.
	tui.stop({ preserveScreen: true });
	const transcript = new TuiMainScreen(tui.terminal, tui.getShowHardwareCursor());
	for (const child of tui.children) transcript.addChild(child);
	transcript.renderNow(true);
	transcript.stop();
}

export async function editInExternalEditor(options: ExternalEditorOptions): Promise<ExternalEditorResult> {
	let directory: string | undefined;
	try {
		directory = mkdtempSync(join(tmpdir(), "pi-editor-"));
		const filePath = join(directory, "prompt.md");
		writeFileSync(filePath, options.content, "utf-8");
		const [editor, ...editorArgs] = options.command.split(" ");
		process.stdout.write(
			`${t("Launching external editor: {command}\nPi will resume when the editor exits.", { command: options.command })}\n`,
		);

		// Do not use spawnSync here. On Windows, synchronous child_process calls can keep
		// Node/libuv's console input read active after the parent pauses stdin, racing
		// vim/nvim for the console input buffer until Ctrl+C cancels the pending read.
		// Null means the editor could not be launched.
		const exit = await new Promise<number | NodeJS.Signals | null>((resolve) => {
			// The editor inherits pi's cwd so project-relative paths, integrated terminals,
			// and similar editor features keep working. A long cwd can break Windows editors:
			// Windows rejects working directories over MAX_PATH, and WSL launches Windows
			// editors (code, notepad.exe) from the cwd's \\wsl.localhost\... path (#11592).
			// The cwd is intentionally not changed; failures are reported to the user instead.
			const child = spawn(editor, [...editorArgs, filePath], {
				stdio: "inherit",
				shell: process.platform === "win32",
			});
			child.on("error", () => resolve(null));
			child.on("close", (code, signal) => resolve(code ?? signal));
		});

		if (exit === null) {
			return {
				status: "failed",
				message: t("Failed to launch external editor: {command}", { command: options.command }),
			};
		}
		if (exit !== 0) {
			return {
				status: "failed",
				// A signal name arrives from the operating system as it is; only the frame around it is pi's.
				message:
					typeof exit === "number"
						? t("External editor exited with code {code}; prompt unchanged", { code: exit })
						: t("External editor exited with {signal}; prompt unchanged", { signal: exit }),
			};
		}

		return { status: "complete", content: stripBom(readFileSync(filePath, "utf-8")).replace(/\n$/, "") };
	} catch (error) {
		// Callers start the editor from key handlers, where a thrown error would crash pi. A full or
		// unwritable temp dir lands here.
		return {
			status: "failed",
			message: t("External editor failed: {error}; prompt unchanged", {
				error: error instanceof Error ? error.message : String(error),
			}),
		};
	} finally {
		try {
			if (directory) rmSync(directory, { recursive: true, force: true });
		} catch {
			// Cleanup is best effort.
		}
	}
}
