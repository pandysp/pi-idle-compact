# Decisions (pi-idle-compact)

Why pi-idle-compact behaves the way it does. Early 0.1 measurements are summarized here. The October 12–13 Codex investigation and its raw evidence are retained in the maintainer's vault; see [Codex findings](#codex-read-before-changing-the-timer).

## Made by the user

| # | Decision |
|---|---|
| U1 | The point is convenience (no manual `/compact`), not a cheaper summary. Use pi's own compaction. |
| U2 | **Superseded by U10 (2026-12-12).** Never compact a cache pi is still keeping alive (its cache warming), so no plain timer for models with a known lifetime. Pi declares no Codex lifetime and does not warm its cache; the released extension uses a fixed idle time instead (U9). |
| U3 | Let pi decide what is too small to compact: no size check of our own. Its "Nothing to compact" message is fine, and such a message must still be sent. |
| U4 | If compacting before a message fails, alert and hold the message. No "send anyway" on a second Enter. |
| U5 | Success looks exactly like pi's own compaction. |
| U6 | Recognize "too small" by pi's exact error text (accepting the drift risk). |
| U7 | Lives in `~/dev/personal`, released to npm, installed from npm like the user's other pi extensions. |
| U8 | A message sent while pi is working passes without compacting first, even if the cache expired during the work. A close call: it can cost a full-price request (rare: pi's own warming usually refreshes the cache during long work), but compacting would cancel the running work, which may have run for over an hour (seen live: it broke a running tool). The work's next request meets the expired cache anyway |
| U9 | For release 0.2.0: Codex models (`openai-codex`) compact after 60 idle minutes, through the same timer and first-message fallback as Anthropic. This may compact a warm cache; the goal was to stop skipping Codex sessions altogether. Later questioned: see [Codex: read before changing the timer](#codex-read-before-changing-the-timer). |
| U10 | 2026-12-12, Andy: "it should compact before the cache expires" (said twice in pi session pi-compaction-research). Replaces U2 and the before-expiry objection in A1. U1 still holds: this extension only triggers pi's compaction (`ctx.compact()`), and any cheaper summary comes from the compaction extension, not from here. Reason (the agent's reading, not Andy's words): once the summary request reads the cache, as a cached-prefix compaction such as pi-compaction-brief's planned arm B does, the last moment before expiry is the cheapest time to compact. Status: released in 0.3.0 (2026-12-14), together with pi-compaction-brief v0.3.0. The timer fires `LEAD_MS` (20 s) before the deadline; pi's cache-warming refreshes (30 s before a 5-minute cache expires, pi 1.10) move the deadline first. 0.3.2 (2026-12-14, after an independent review) changes two things (the races were found by code reading and are not reproduced; the delay rule has unit tests, the input hook's re-arm has none): the timer never fires sooner than 5 s after it is armed (a run that just ended, a message just sent), and opening a session or switching models inside the last 20 s no longer compacts at once. Risk: pi logs a refresh only when its reply arrives, so a refresh whose reply takes more than 10 s can be in flight when the compaction starts. <!-- 2026-12-12 · pi session pi-compaction-research --> |

## Made by the agent

| # | Decision | Why | Alternative |
|---|---|---|---|
| A1 | Build our own instead of using pi-cachepoint | pi-cachepoint compacts 5 min *before* expiry (breaks U2; that objection is withdrawn by U10), keeps its own cache-lifetime table (24 h for OpenAI), and most of its 674 lines serve a cheaper summary (not U1); that summary missed the cache in both live tries | Install or fork it |
| A2 | Last cache use = a reply's `message.timestamp` | It is the request start: equal to the previous entry's save time to within 0.01 s for 95% of 92,944 replies, including long replies and tool loops. A late stamp only makes the extension compact later, never too early | The entry's save time (up to 51 s late at p95) |
| A3 | pi's `cache_warm` usage entries move the deadline | A 5-min Opus session refreshed 6 times by pi still read its whole 205k-token cache 30 min after its real request | Ignore refreshes (breaks U2) |
| A4 | Aborted replies count as cache use; replies that failed with an error don't | An aborted request reached the provider; counting it can only delay compaction | Skip both |
| A5 | Only the current model's replies and refreshes count | Each model has its own cache | Any model |
| A6 | Lifetime lookup copies pi's: `long` if `PI_CACHE_RETENTION=long`, else `short` | pi doesn't export `getPromptCacheTtlMs`; copying its 2 lines keeps us identical. Drift risk noted in the code | Import pi-ai's `provider-env` (only adds a Bun fallback) |
| A7 | Shipped behavior: Codex uses `CODEX_IDLE_SECONDS` (60 minutes) only when pi gives the model no lifetime; other models without a lifetime are left alone | Chosen as a convenience fallback, not derived from cache expiry. The study's fallback rule retained 60 minutes when no tested delay had enough misses; that did not validate the timer. The clock starts at the last request (A2), and all providers share the timer/input/error paths | Removal: see [the Codex section](#codex-read-before-changing-the-timer). A `modelOverrides` lifetime would also enable pi's warming |
| A8 | Timer only in interactive sessions | `pi -p` runs are covered by the input hook, and a timer there would race it | Timer everywhere |
| A9 | Opening a session, or switching to a model, whose cache is already dead doesn't compact on its own. A run that ends after the firing time does (5 s later, `MIN_DELAY_MS`; 60 s before 0.3.0) | You may only want to read an old session; compacting costs money and hides history, and its next message compacts first anyway. In a session you're working in, the background compaction saves you the wait at your next message. (A version that never armed a dead deadline was caught by the third Codex review.) | Compact on open; never compact after a run |
| A10 | The input hook skips messages from other extensions | Holding one would put another extension's text in your editor | Treat them like typed messages |
| A11 | No state about earlier attempts | Every check rereads the session: a successful compaction ends the deadline, and a failed one is retried by the next message | Remember failed attempts |
| A12 | A held message keeps its text; the notice says how many attached images to attach again | pi has no way to put an image back into the editor, and pasted images have no name | Drop silently |
| A13 | Messages typed during a failing compaction are not special-cased | pi sends them through the input hook afterwards, which retries and holds them on failure | Intercept pi's compaction queue |
| A14 | Name `pi-idle-compact` (user's pick) | Short, says when it acts (while you're away) and what it does; the name does not promise that every provider's cache has expired | `pi-cold-compact`, `pi-afk-compact`, `pi-compact-when-cold` |
| A15 | **Superseded by U10 (2026-12-14).** The timer checks 60 s after the deadline | pi logs a cache refresh only when its reply arrives (~2 s after it starts, measured), so a slow refresh could still be in flight at the deadline. The input hook has no grace: a message sent then shouldn't pay for the uncompacted context | Track pi's in-flight requests |
| A16 | **Changed in 0.3.2.** A message that passes the input hook before expiry re-arms the timer to at least 5 s from now | Without the old 60 s grace (A15), the timer could fire while that message is still preparing its request, when pi still reports idle. Re-arming (not clearing) keeps the timer armed even if another extension takes the message, which is what broke the first version of this hook (second Codex review) | Leave the timer alone (the pre-0.3.2 rule, safe only with A15's grace) |

## Codex: read before changing the timer

**Release 0.2.0 compacts Codex-provider conversations after 60 idle minutes. Whether to keep 60 minutes, move to 2 hours or drop the timer is an open decision** (as of 2026-10-21).

Here, **Codex means pi's `openai-codex` subscription connection**, measured with Astra—not OpenAI's Codex app or CLI.

- **Real use (the maintainer's saved sessions, before 0.2.0):** most returns after 2+ idle hours missed the cache; after 1–2 hours, about 1 in 3 did (few cases). Most misses reused exactly zero tokens; the cause is unknown.
- **Synthetic test (2026-10-13), which disagrees:** 4 of 5 fresh pi conversations were still cached after 3 hours. The reason for the difference is unknown; the real sessions reflect actual use.

Compaction may pay off even on a warm cache, but how the subscription counts cached tokens is unknown, and lost detail is not measured. Counts, ranges and the cost estimate are in the maintainer's note (below).

**Already tried, none of which tells you before sending whether the cache is warm:** waiting a fixed time (predicts likely loss, but is not a check); reading `usage.cacheRead` (arrives after the request); cache diagnostics via `comparison_response_id` (returned `unavailable`); WebSocket `generate: false` (reports zero cached tokens even when warm); asking for a retention time (`24h`, `30m` and, on 2026-10-21, `12h` rejected; `PI_CACHE_RETENTION` does not change Codex requests); a short-answer probe or periodic replay (still processes the full input, and replay did not prevent every miss).

**Read the existing investigation before another paid test:** `~/main-workspace/notes/side-projects/pi-astra-cache-timing-2026-10-13.md`, especially “Before testing again.” That is the full record of the measurements, failed approaches and reasons to reopen the question. Its adjacent `-evidence.tar.gz` archive retains the raw evidence beyond scratch cleanup (maintainer's private vault).

## Checked live (0.1.0; Codex rows 0.2.0)

**Before U10:** these rows describe the old timer, which fired 60 s after expiry. U10 (20 s before expiry) was checked live on 2026-12-14 (pi 1.10.0, Opus 5.5, 5-minute cache, the user's usual packages plus pi-hydra with the navigator head on):

| Check | Result |
|---|---|
| Idle session compacts before expiry | Request sent 19:27:33 UTC, cache expires 19:32:33; the timer fired at 19:32:15 (polled every 2 s), about 18 s early. pi answered "Nothing to compact" (U3) |
| Not mid-run | `sleep 290` from 19:32:38 to 19:37:29 spanned the timer's moment (19:37:15). The tool finished normally; the only "Nothing to compact" in that span is the input hook's at the 19:32:35 send, after expiry. Inferred from counts, the moment itself not observed |
| Warming moving the deadline | Not checked live; the session was too small for pi to refresh. Covered by the unit test "moves with each of pi's cache refreshes" | <!-- 2026-12-14 · pi session pi-compaction-research -->

pi 1.0.4 in tmux, with the user's extensions loaded (`@gotgenes/pi-anthropic-auth`, `pi-minimal-tools`, `pi-hydra` with heads off), pi's real cache lifetimes, Claude Haiku 4.5 unless noted. Failures were forced by a test-only extension that cancels compaction (`session_before_compact`).

| Behaviour | Result |
|---|---|
| Idle session compacts on its own | Cache expired 22:59:34, compaction 23:00:40, pi's normal "Compacted from 91,100 tokens" |
| Not while pi's refreshes keep the cache alive (Opus, 5-min cache, `cacheWarming: "idle"`) | 6 refreshes, each reading the whole 237k-token cache, the last at 23:45:49; compaction 23:51:55 (expiry + 66 s) |
| Not mid-run | Expiry passed during a 5½-min tool call and a queued follow-up; compaction only 6 min after the run (23:07:16). Without the busy check, the timer compacted mid-run and aborted the tool |
| A run that ends after expiry (tool stopped with Escape) | Compaction 60 s after expiry (23:12:04) |
| `pi -p -c` after expiry | Compaction written before the new message |
| Compaction before a message fails | `pi -p`: exit 1, notice on stderr (with image count), nothing saved. Interactive: notice, text back in the editor, nothing saved; Enter after the fix compacts and sends. Without the hold, the message was sent |
| Message typed during a failing compaction | Held the same way, sent after a successful retry |
| Session too small | pi's red "Nothing to compact"; the next message is sent |
| Codex (gpt-6-astra, pi 1.1.0, this extension alone): open session, 4 turns, idle | Last request 21:45:28, compaction 22:46:38 (60-min idle time + 70 s), pi's normal "Compacted from 56,485 tokens" |
| Codex: `pi -p` message after 64 idle minutes | Compaction written before the new message, which was then sent (exit 0) |
| Codex: a single 56k-token message | pi's "Nothing to compact (session too small)" at the idle deadline: pi needs more than one turn |
| `/model` switch to Opus after Haiku replies | Haiku's expiry triggers nothing |
| Opus with `PI_CACHE_RETENTION=long`, the real 1-hour cache | Cache expired 23:45:09, compaction 23:46:17, pi's normal "Compacted from 124,599 tokens" |
| The npm package itself (`npm pack`) | pi lists it as loaded; the held `pi -p -c` path works from it |
