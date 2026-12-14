import type { ExtensionAPI, ExtensionContext, SessionEntry } from "@earendil-works/pi-coding-agent";

type Model = NonNullable<ExtensionContext["model"]>;

/** pi's own error for a session too small to compact (agent-session.js:2184 in pi 1.0.4). */
const NOTHING_TO_COMPACT = "Nothing to compact (session too small)";

/**
 * The timer fires this long before the cache expires (decisions.md U10), so the compaction's summary request can still
 * read the warm cache. pi's cache warming refreshes at 90% of the lifetime (at least 10 s early): 30 s early for a
 * 5-minute cache, 6 minutes for a 1-hour one, both longer than this lead. So each refresh moves the deadline first and
 * the timer re-arms; it fires only before the final expiry, once warming has stopped. For lifetimes under 200 s the
 * lead would exceed pi's margin; no built-in model has one in pi 1.10. Codex's fixed idle time also fires this early.
 */
export const LEAD_MS = 20_000;

/** When the timer should fire for a cache that dies at `at`. */
const fireAt = (at: number) => at - LEAD_MS;

/**
 * The timer never fires sooner than this after it is armed: a run that just ended can still be finishing pi's
 * `agent_settled` work, and a message that was just submitted can still be preparing its request, and in both cases
 * pi reports idle. Replaces the old 60 s grace after the deadline (decisions.md A15).
 */
const MIN_DELAY_MS = 5_000;

/**
 * Milliseconds until the timer should fire for a cache that dies at `at`, or undefined not to arm. `onlyWhileAlive`
 * (session open, model switch) skips a cache already inside its last LEAD_MS: the next message compacts first instead.
 */
export function delayUntilFire(at: number, now: number, onlyWhileAlive = false): number | undefined {
	if (onlyWhileAlive && fireAt(at) <= now) return undefined;
	return Math.max(MIN_DELAY_MS, fireAt(at) - now);
}

/**
 * How long a Codex session sits idle before it compacts. Codex publishes no cache lifetime and
 * accepts no setting for one, and pi gives its models none, so this is a chosen idle time, not
 * the cache's expiry. Measurements behind the value: docs/decisions.md A7.
 */
export const CODEX_IDLE_SECONDS = 60 * 60;

/**
 * When the provider's prompt cache for `model` dies: the last time anything used it, plus its
 * lifetime (for Codex, the fixed idle time above). Undefined when the model has neither, or when
 * nothing has used the cache since the last compaction.
 */
export function cacheDeadline(
	model: Model | undefined,
	branch: SessionEntry[],
	retention: string | undefined,
): number | undefined {
	// Same lookup as pi's cache warming (getPromptCacheTtlMs, cache-warmer.js:26 in pi 1.1.0), which pi doesn't export.
	// pi's version also honours a per-request `cacheRetention`, which the coding agent never sets.
	const seconds =
		model?.promptCache?.[retention === "long" ? "long" : "short"] ??
		(model?.provider === "openai-codex" ? CODEX_IDLE_SECONDS : undefined);
	if (model === undefined || seconds === undefined) return undefined;
	let lastUse: number | undefined;
	for (const entry of branch) {
		if (entry.type === "compaction") {
			lastUse = undefined;
		} else if (
			entry.type === "message" &&
			entry.message.role === "assistant" &&
			entry.message.stopReason !== "error" &&
			entry.message.provider === model.provider &&
			entry.message.model === model.id
		) {
			lastUse = entry.message.timestamp; // when the request was sent
		} else if (
			entry.type === "usage" &&
			entry.kind === "cache_warm" &&
			entry.provider === model.provider &&
			entry.model === model.id
		) {
			lastUse = Date.parse(entry.timestamp); // pi's cache warming refreshed the cache
		}
	}
	return lastUse === undefined ? undefined : lastUse + seconds * 1000;
}

export default function (pi: ExtensionAPI) {
	let timer: ReturnType<typeof setTimeout> | undefined;

	const deadline = (ctx: ExtensionContext) =>
		cacheDeadline(ctx.model, ctx.sessionManager.getBranch(), process.env.PI_CACHE_RETENTION);

	// Only interactive sessions get the timer; `pi -p` runs are covered by the input hook alone.
	function arm(ctx: ExtensionContext, onlyWhileAlive = false) {
		clearTimeout(timer);
		const at = deadline(ctx);
		if (!ctx.hasUI || at === undefined) return;
		const delay = delayUntilFire(at, Date.now(), onlyWhileAlive);
		if (delay !== undefined) timer = setTimeout(() => onDeadline(ctx), delay);
	}

	function onDeadline(ctx: ExtensionContext) {
		const at = deadline(ctx);
		if (at === undefined) return;
		if (Date.now() < fireAt(at)) return arm(ctx); // a cache refresh moved the deadline
		if (!ctx.isIdle() || ctx.hasPendingMessages()) return; // agent_settled re-arms
		ctx.compact(); // pi shows its own success or failure message
	}

	// Opening a session, or switching to a model, whose cache is already dead doesn't compact: you
	// may only want to read it. Its next message compacts first instead (the input hook below).
	pi.on("session_start", (_event, ctx) => arm(ctx, true));
	pi.on("model_select", (_event, ctx) => arm(ctx, true));
	pi.on("agent_settled", (_event, ctx) => arm(ctx));
	pi.on("session_shutdown", () => clearTimeout(timer));

	// A message sent after the cache died compacts first. If that fails, the message is held,
	// because sending it would pay for the whole uncompacted conversation.
	pi.on("input", async (event, ctx) => {
		const at = deadline(ctx);
		// Extension messages pass: holding one would put another extension's text in the editor.
		if (event.source === "extension" || !ctx.isIdle() || at === undefined || Date.now() < at) {
			// A message passing before expiry is still preparing its request while pi reports idle: push the timer to
			// at least MIN_DELAY_MS from now so it cannot start a compaction alongside that request.
			if (at !== undefined) arm(ctx);
			return { action: "continue" };
		}
		const error = await new Promise<Error | undefined>((resolve) =>
			ctx.compact({ onComplete: () => resolve(undefined), onError: resolve }),
		);
		if (error === undefined || error.message === NOTHING_TO_COMPACT) return { action: "continue" };
		const images = event.images?.length ? ` Attach your ${event.images.length} image(s) again: they can't be put back.` : "";
		const notice = `Message not sent, because compacting first failed: ${error.message}. Press Enter to try again, or run /compact.${images}`;
		if (ctx.hasUI) {
			ctx.ui.notify(notice, "error");
			ctx.ui.setEditorText(event.text);
		} else {
			console.error(notice);
			process.exitCode = 1;
		}
		return { action: "handled" };
	});
}
