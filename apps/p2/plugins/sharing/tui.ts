// Sharing in the TUI (p2-tui-port.md P11a), after the web's share sheet. A TUI guest counts as connected while its
// worker holds GuestPresence, as a guest's web page does (section 4.1; the owner's does nothing), held from a
// slot surface (after the link is live), not during facet load. The guest's name and access show in the header and,
// read-only, in place of the editor (the chat surface).
//
// `/share` (owner): the session's two links and the guests connected now. Enter copies a link (creating it first)
// through the launcher's `copy` (its consent screen shows the link); a first read/write link on a remote environment is
// confirmed first. Through Radius without a tunnel host the copied link is a new invite (`ShareInvite`): Enter first
// asks how long it is valid. Ctrl+R resets a link (new token, its guests lose access, its invites are withdrawn),
// Ctrl+D removes a guest; both confirmed.
//
// While the brain is connected to Radius, `/share <email> [full]` shares the session with a person, who opens it in
// Radius signed in with that email. The overlay lists them; Enter copies the session's Radius address to send them.

import { BACKGROUND_CONTEXT, follow, live, t, whenLive } from "@p2/app/v1";
import type { TuiCommand, TuiContext } from "@p2/app/v1/tui";
import { confirm, grantNotice, ListOverlay, type ListRow, lineText, TuiScope, tuiFacet } from "@p2/app/v1/tui";
import { GuestPresence, ShareInvite, type ShareMode, Sharing } from "./contract.ts";
import { DEFAULT_INVITE_SECONDS, INVITE_DURATIONS, validUntil } from "./durations.ts";

const LABEL: Record<ShareMode, string> = { view: "Read-only", full: "Read/write" };
// The reset question per mode as whole sentences: a label pasted into one never matches a catalog key.
const RESET_ASK: Record<ShareMode, string> = { view: "New read-only link?", full: "New read/write link?" };
type Link = { mode: ShareMode; token: string; url: string };
type Guest = { id: string; name: string; mode: ShareMode };
const MODES = new Set<string>(["view", "full"]);

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function openShare(ctx: TuiContext): void {
	const session = ctx.identity.session;
	if (!session) return;
	const sharing = ctx.host.hold(Sharing, { session }, BACKGROUND_CONTEXT);
	const invites = ctx.host.hold(ShareInvite, { session }, BACKGROUND_CONTEXT);
	const owner = () => live(sharing);
	let links: Link[] | undefined;
	let guests: Guest[] = [];
	let people: Guest[] = [];
	let peopleUrl: string | null = null;
	let env: string | null = null;
	let status = "";
	const stops = [
		follow(sharing.links, (value) => {
			links = value ?? undefined;
			ctx.requestRender();
		}),
		follow(sharing.guests, (value) => {
			guests = value ?? [];
			ctx.requestRender();
		}),
		follow(sharing.env, (value) => {
			env = value ?? null;
			ctx.requestRender();
		}),
		follow(sharing.people, (value) => {
			people = value ?? [];
			ctx.requestRender();
		}),
		follow(sharing.peopleUrl, (value) => {
			peopleUrl = value ?? null;
			ctx.requestRender();
		}),
	];
	void whenLive(sharing).catch((error: unknown) => {
		status = message(error);
		ctx.requestRender();
	});
	const fail = (error: unknown) => {
		status = message(error);
		ctx.requestRender();
	};
	/** The URL to hand out for the link of `mode`, created first when missing (confirmed for read/write remotely). */
	const linkOf = async (mode: ShareMode): Promise<{ url: string; expiresAt: number | null } | undefined> => {
		const service = live(invites);
		if (!service) return undefined;
		const remote = mode === "full" && env !== null && !links?.some((link) => link.mode === mode);
		if (
			remote &&
			!(await confirm(ctx, [
				t("Create a read/write link?"),
				t('Guests can make the agent run commands and change files on the remote environment "{env}".', {
					env: lineText(env ?? ""),
				}),
			]))
		)
			return undefined;
		const validFor = service.invites.value ? await chooseDuration(ctx, mode) : DEFAULT_INVITE_SECONDS;
		if (validFor === undefined) return undefined;
		return service.invite({ mode, validFor, ...(remote ? { remoteConfirmed: true } : {}) }, BACKGROUND_CONTEXT);
	};
	const copy = async (mode: ShareMode) => {
		status = "";
		const link = await linkOf(mode);
		if (!link) return;
		const shareLabel = t("{mode} share link", { mode: t(LABEL[mode]) });
		const result = await ctx.grant("copy", { text: link.url, label: shareLabel });
		const invite =
			link.expiresAt === null ? "" : t(" (an invite, valid until {time})", { time: validUntil(link.expiresAt) });
		grantNotice(ctx, t("{mode} link copied{invite}", { mode: t(LABEL[mode]), invite }), result);
	};
	const reset = async (mode: ShareMode) => {
		const service = owner();
		if (!service || !links?.some((link) => link.mode === mode)) return;
		if (!(await confirm(ctx, [t(RESET_ASK[mode]), t("Guests who joined through the old one lose access.")]))) return;
		await service.link(
			{ mode, reset: true, ...(env !== null && mode === "full" ? { remoteConfirmed: true } : {}) },
			BACKGROUND_CONTEXT,
		);
		ctx.notify(t("{mode} link reset", { mode: t(LABEL[mode]) }));
	};
	const copyPeopleUrl = async () => {
		if (!peopleUrl) return;
		const result = await ctx.grant("copy", {
			text: peopleUrl,
			label: t("Radius address of this session"),
		});
		grantNotice(ctx, t("Radius address copied"), result);
	};
	const remove = async (guest: Guest, person: boolean) => {
		const service = owner();
		if (!service) return;
		if (
			!(await confirm(ctx, [
				t("Remove {name}?", { name: lineText(guest.name) }),
				person
					? t("They lose access to this session; share it again to give it back.")
					: t("This identity is blocked; the link keeps working for others."),
			]))
		)
			return;
		await service.remove({ guestId: guest.id }, BACKGROUND_CONTEXT);
		ctx.notify(t("Removed {name}", { name: lineText(guest.name) }));
	};
	const linkMode = (row: ListRow | undefined): ShareMode | undefined =>
		row?.key === "link:view" ? "view" : row?.key === "link:full" ? "full" : undefined;
	const guestOf = (row: ListRow | undefined) => guests.find((guest) => `guest:${guest.id}` === row?.key);
	const personOf = (row: ListRow | undefined) => people.find((person) => `person:${person.id}` === row?.key);
	const overlay = ctx.overlay(
		"share",
		new ListOverlay(ctx, {
			// English counts guests; the translation carries its own wording, so both forms are one entry each.
			title: () =>
				guests.length === 1
					? t("Share · 1 guest connected")
					: t("Share · {count} guests connected", { count: guests.length }),
			rows: () => [
				...(["view", "full"] as const).map((mode) => {
					const exists = links?.some((link) => link.mode === mode) ?? false;
					return {
						key: `link:${mode}`,
						label: t("{mode} link", { mode: t(LABEL[mode]) }),
						detail: links === undefined ? "…" : exists ? t("enter copies") : t("enter creates and copies"),
						...(mode === "full" ? { color: "warning" as const } : {}),
					};
				}),
				...people.map((person) => ({
					key: `person:${person.id}`,
					label: person.name,
					detail: t("{access} · enter copies the Radius address", {
						access: person.mode === "full" ? t("read/write") : t("read-only"),
					}),
					...(person.mode === "full" ? { color: "warning" as const } : {}),
				})),
				// People are listed above; the connected guests here joined through links.
				...guests
					.filter((guest) => !people.some((person) => person.id === guest.id))
					.map((guest) => ({
						key: `guest:${guest.id}`,
						label: t("{name} (unverified name)", { name: guest.name }),
						detail: guest.mode === "full" ? t("read/write") : t("read-only"),
						color: "muted" as const,
					})),
			],
			onSelect: (row) => {
				const mode = linkMode(row);
				if (mode) void copy(mode).catch(fail);
				else if (personOf(row)) void copyPeopleUrl().catch(fail);
			},
			actions: [
				{
					key: "ctrl+r",
					label: t("reset link"),
					run: (row) => {
						const mode = linkMode(row);
						if (mode) void reset(mode).catch(fail);
					},
				},
				{
					key: "ctrl+d",
					label: t("remove guest"),
					run: (row) => {
						const person = personOf(row);
						const guest = person ?? guestOf(row);
						if (guest) void remove(guest, person !== undefined).catch(fail);
					},
				},
			],
			footer: () => [
				ctx.theme.current.fg(
					"dim",
					t(
						env
							? t(
									'  Anyone with a link joins this session and its subagents under a name they choose. Read/write lets them make the agent run commands and change files on the remote environment "{env}".',
									{ env: lineText(env) },
								)
							: t(
									"  Anyone with a link joins this session and its subagents under a name they choose. Read/write lets them make the agent run commands and change files on this host.",
								),
					),
				),
				ctx.theme.current.fg(
					"dim",
					peopleUrl
						? t(
								"  /share <email> [full] shares it with a person, who opens it in Radius signed in with that email.",
							)
						: t("  Connect this brain to Radius to share sessions with people by email."),
				),
				...(status ? [ctx.theme.current.fg("error", `  ${lineText(status)}`)] : []),
			],
			onClose: () => {
				for (const stop of stops) stop();
				sharing.release();
				invites.release();
				overlay.close();
			},
		}),
		{ width: "100%", anchor: "bottom-center" },
	);
}

/** Asks how long the invite for the link of `mode` is valid: its seconds, or undefined when closed without a choice. */
function chooseDuration(ctx: TuiContext, mode: ShareMode): Promise<number | undefined> {
	return new Promise((resolve) => {
		let chosen: number | undefined;
		const overlay = ctx.overlay(
			"share-duration",
			new ListOverlay(ctx, {
				title: t("{mode} link valid for", { mode: t(LABEL[mode]) }),
				rows: () =>
					INVITE_DURATIONS.map(({ seconds, label }) => ({
						key: String(seconds),
						label: t(label),
						...(seconds === DEFAULT_INVITE_SECONDS ? { detail: t("default") } : {}),
					})),
				onSelect: (row) => {
					chosen = Number(row.key);
					overlay.close();
					resolve(chosen);
				},
				footer: () => [ctx.theme.current.fg("dim", t("  Anyone with the link can join until then."))],
				onClose: () => {
					overlay.close();
					resolve(chosen);
				},
			}),
			{ width: "60%", anchor: "center" },
		);
	});
}

/** `/share <email> [full]`: shares the session with a person through Radius (read-only unless `full`). */
async function shareWith(ctx: TuiContext, args: string): Promise<void> {
	const session = ctx.identity.session;
	if (!session) return;
	const [email = "", mode = "view", ...rest] = args.split(/\s+/);
	if (!MODES.has(mode) || rest.length) {
		ctx.notify(t("Usage: /share <email> [full]"));
		return;
	}
	const sharing = ctx.host.hold(Sharing, { session }, BACKGROUND_CONTEXT);
	try {
		await whenLive(sharing);
		if (!sharing.peopleUrl.value) {
			ctx.notify(t("Connect this brain to Radius and open it there once to share with people by email"));
			return;
		}
		const env = sharing.env.value;
		const remote = mode === "full" && env !== null && env !== undefined;
		if (
			remote &&
			!(await confirm(ctx, [
				t("Share read/write with {email}?", { email: lineText(email) }),
				t('They can make the agent run commands and change files on the remote environment "{env}".', {
					env: lineText(env),
				}),
			]))
		)
			return;
		await sharing.share(
			{ email, mode: mode as ShareMode, ...(remote ? { remoteConfirmed: true } : {}) },
			BACKGROUND_CONTEXT,
		);
		ctx.notify(t("Shared with {email}; they find it in Radius", { email: lineText(email) }));
	} catch (error) {
		ctx.notify(message(error));
	} finally {
		sharing.release();
	}
}

export const SHARE_COMMANDS: Record<string, TuiCommand> = {
	"p2.share": {
		title: "Share this session",
		category: "Session",
		when: "owner && chat && !overlay",
		slash: { name: "share", argumentHint: "[email [full]]" },
		run: (ctx, args) => (args?.trim() ? shareWith(ctx, args.trim()) : openShare(ctx)),
	},
};

export default tuiFacet(
	"widget-above:sharing",
	(runtime) => {
		const scope = new TuiScope(runtime);
		scope.watch(GuestPresence, {}, () => {});
		return { render: () => [], invalidate() {}, dispose: () => scope.dispose() };
	},
	SHARE_COMMANDS,
);
