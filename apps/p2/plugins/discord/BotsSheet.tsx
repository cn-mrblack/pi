// The owner's Discord bots (Settings › Discord): the list with each bot's status, adding one by its token, and a bot's own
// sheet (identity, its servers, the invite link, its linked sessions read-only, a new token, removing it). Linking a
// session to a channel happens from the session (LinkSheet.tsx), not here.
import { BACKGROUND_CONTEXT, liveWith, t } from "@p2/app/v1";
import {
	ChevronIcon,
	CopyButton,
	closeLayers,
	errorText,
	getNavigation,
	navigate,
	openLayer,
	Sheet,
	useObject,
	useReadable,
} from "@p2/app/v1/web";
import { useState } from "react";
import { SESSIONS_OWNER, Sessions } from "../sessions/contract.ts";
import type { BotStatus, BotView } from "./contract.ts";
import { useDiscord } from "./held.ts";

const NO_AUTOCORRECT = { autoCapitalize: "off", autoCorrect: "off", spellCheck: false } as const;

/** Back to the sheet below (the header's Back). */
export const back = () => void getNavigation().close((route) => ({ ...route, layers: route.layers.slice(0, -1) }));

/** A bot's name: its Discord user once connected. */
export function botName(bot: BotView): string {
	return bot.status.state === "connected" ? bot.status.user : "Discord bot";
}

/** What a bot's row says of its status. */
function statusText(status: BotStatus): string {
	if (status.state === "connecting") return t("Connecting…");
	if (status.state === "error") return t("Not connected");
	const count = status.guilds.length;
	return count === 1 ? t("1 server") : t("{count} servers", { count });
}

/** The bot's Discord avatar, when it has one (through p2's route: the page loads only its own images). */
function Avatar({ bot }: { bot: BotView }) {
	const [failed, setFailed] = useState<string>();
	const url = bot.status.state === "connected" ? bot.status.avatarUrl : undefined;
	if (!url || failed === url) return null;
	return (
		<img
			className="discord-avatar"
			// The avatar's URL in the query: a new avatar is a new image for the browser's cache.
			src={`/discord/avatar?bot=${encodeURIComponent(bot.id)}&v=${encodeURIComponent(url)}`}
			alt=""
			onError={() => setFailed(url)}
		/>
	);
}

/** Settings › Discord: the bots, and Add bot. */
export function BotsSheet() {
	const bots = useReadable(useDiscord()?.bots);
	return (
		<Sheet title={t("Discord")} onClose={closeLayers} className="discord-sheet">
			<div className="list">
				<span className="label">{t("Bots")}</span>
				{bots?.map((bot) => (
					<button
						type="button"
						key={bot.id}
						className="row-button"
						onClick={() => openLayer({ kind: "sheet", name: "discord-bot", locator: bot.id })}
					>
						<Avatar bot={bot} />
						<span>{botName(bot)}</span>
						<small className="row-value">{statusText(bot.status)}</small>
						<ChevronIcon />
					</button>
				))}
				{bots && !bots.length && <p className="empty-note">{t("No bots yet.")}</p>}
				<button
					type="button"
					className="row-button"
					onClick={() => openLayer({ kind: "sheet", name: "discord-add" })}
				>
					<span>{t("Add bot")}</span>
					<ChevronIcon />
				</button>
			</div>
			<p className="muted small discord-hint">
				{t("To let a channel talk to a session, open the session's sheet and choose Discord.")}
			</p>
		</Sheet>
	);
}

/** Add bot: its token, Connect; once Discord accepts it, the bot's sheet replaces this one. */
export function AddBotSheet() {
	const discord = useDiscord();
	const [token, setToken] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	return (
		<Sheet title={t("Add bot")} onClose={closeLayers} onBack={back} className="discord-sheet">
			<ol className="discord-steps muted small">
				<li>
					{t("At")}{" "}
					<a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">
						discord.com/developers
					</a>{" "}
					{t("create an application, then open Bot.")}
				</li>
				<li>{t("Turn on Message Content Intent.")}</li>
				<li>{t("Reset Token, copy it, and paste it here.")}</li>
			</ol>
			<form
				className="stack"
				onSubmit={(event) => {
					event.preventDefault();
					if (!discord || busy) return;
					setBusy(true);
					setError(undefined);
					discord.addBot({ token: token.trim() }, BACKGROUND_CONTEXT).then(
						({ id }) => {
							const nav = getNavigation();
							void nav.replace({
								...nav.route,
								layers: [...nav.route.layers.slice(0, -1), { kind: "sheet", name: "discord-bot", locator: id }],
							});
						},
						(reason: unknown) => {
							setError(errorText(reason));
							setBusy(false);
						},
					);
				}}
			>
				<input
					className="input mono"
					type="password"
					autoComplete="off"
					aria-label={t("Bot token")}
					placeholder={t("Bot token")}
					value={token}
					onChange={(event) => setToken(event.target.value)}
					{...NO_AUTOCORRECT}
				/>
				{error && <output className="notice error">{error}</output>}
				<button type="submit" className="button primary" disabled={busy || token.trim().length < 10}>
					{busy ? t("Connecting…") : t("Connect")}
				</button>
			</form>
		</Sheet>
	);
}

/** A bot's sheet: who it is, its servers, the invite link, its linked sessions, a new token, removing it. */
export function BotSheet({ id }: { id: string }) {
	const discord = useDiscord();
	const bots = useReadable(discord?.bots);
	const bindings = useReadable(discord?.bindings) ?? [];
	const sessions = useReadable(liveWith(useObject(Sessions, {}), ...SESSIONS_OWNER)?.sessions) ?? [];
	const [token, setToken] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	const [removing, setRemoving] = useState(false);
	const bot = bots?.find((each) => each.id === id);
	if (!bot)
		return (
			<Sheet title={t("Bot")} onClose={closeLayers} onBack={back} className="discord-sheet">
				<p className="empty-note">{bots ? t("This bot is gone.") : t("Loading…")}</p>
			</Sheet>
		);
	const status = bot.status;
	const links = bindings.filter((binding) => binding.botId === id);
	const run = (operation: () => Promise<unknown>, done?: () => void) => {
		setBusy(true);
		setError(undefined);
		operation()
			.then(done, (reason: unknown) => setError(errorText(reason)))
			.finally(() => setBusy(false));
	};
	return (
		<Sheet title={botName(bot)} onClose={closeLayers} onBack={back} className="discord-sheet">
			<div className="discord-identity">
				<Avatar bot={bot} />
				<p className="muted small">
					{status.state === "connected"
						? t("Connected as {name}.", { name: status.user })
						: status.state === "connecting"
							? t("Connecting…")
							: status.error}
				</p>
			</div>
			<div className="list">
				<span className="label">{t("Servers")}</span>
				{status.state === "connected" &&
					status.guilds.map((guild) => (
						<div key={guild.id} className="discord-row">
							{guild.name}
						</div>
					))}
				{status.state === "connected" && !status.guilds.length && (
					<p className="empty-note">{t("In no server yet: invite it with the link below.")}</p>
				)}
				{status.state !== "connected" && <p className="empty-note">{t("Shown once the bot is connected.")}</p>}
			</div>
			<div className="stack discord-invite">
				<span className="label">{t("Invite to a server")}</span>
				{status.state === "connected" ? (
					<>
						<input
							className="input mono"
							readOnly
							aria-label={t("Invite link")}
							value={status.inviteUrl}
							onFocus={(event) => event.target.select()}
						/>
						<div className="inline-form">
							<CopyButton key={status.inviteUrl} primary text={status.inviteUrl} label={t("Copy link")} />
							<a className="text-action" href={status.inviteUrl} target="_blank" rel="noreferrer">
								{t("Open")}
							</a>
						</div>
					</>
				) : (
					<p className="muted small">{t("The link shows once the bot is connected.")}</p>
				)}
			</div>
			<div className="list">
				<span className="label">{t("Linked sessions")}</span>
				{links.map((binding) => {
					const session = sessions.find((each) => each.id === binding.session);
					return (
						<button
							type="button"
							key={binding.channelId}
							className="row-button"
							onClick={() => navigate({ session: binding.session, conversation: session?.main ?? 1 })}
						>
							<span>
								{binding.guildName} › #{binding.channelName}
							</span>
							<small className="row-value">{session?.title ?? binding.session}</small>
							<ChevronIcon />
						</button>
					);
				})}
				{!links.length && <p className="empty-note">{t("None. Link a session from its sheet.")}</p>}
			</div>
			<form
				className="stack"
				onSubmit={(event) => {
					event.preventDefault();
					if (discord)
						run(
							() => discord.setBotToken({ bot: id, token: token.trim() }, BACKGROUND_CONTEXT),
							() => setToken(""),
						);
				}}
			>
				<span className="label">{t("Replace token")}</span>
				<div className="inline-form">
					<input
						className="input mono"
						type="password"
						autoComplete="off"
						aria-label={t("New bot token")}
						placeholder={t("New token")}
						value={token}
						onChange={(event) => setToken(event.target.value)}
						{...NO_AUTOCORRECT}
					/>
					<button type="submit" className="button" disabled={busy || token.trim().length < 10}>
						{t("Replace")}
					</button>
				</div>
			</form>
			{error && <output className="notice error">{error}</output>}
			<div className="list">
				{removing ? (
					<div className="stack">
						<p className="muted small">
							{t("Remove {name}?", { name: botName(bot) })}{" "}
							{links.length === 1 && t("Its 1 linked session is unlinked.")}
							{links.length > 1 && t("Its {count} linked sessions are unlinked.", { count: links.length })}
						</p>
						<div className="inline-form">
							<button
								type="button"
								className="button danger"
								disabled={busy}
								onClick={() => discord && run(() => discord.removeBot({ bot: id }, BACKGROUND_CONTEXT), back)}
							>
								{t("Remove")}
							</button>
							<button type="button" className="text-action" onClick={() => setRemoving(false)}>
								{t("Cancel")}
							</button>
						</div>
					</div>
				) : (
					<button type="button" className="row-button danger" onClick={() => setRemoving(true)}>
						<span>{t("Remove bot")}</span>
					</button>
				)}
			</div>
		</Sheet>
	);
}
