# pi-idle-compact

Compacts a [pi](https://pi.dev) session for you just before its prompt cache expires (Codex: after 60 idle minutes), so you don't have to type `/compact`. "Idle" because that happens while you're away. The trigger is the provider's cache running out; for Codex, which publishes no cache lifetime, it is a fixed idle time (see [Good to know](#good-to-know)).

**Why then:** once the provider's cache is gone, your next message pays to cache the whole conversation again anyway. Compacting 20 seconds before that, while the cache is still warm, lets a compaction extension that reads the cache write the summary at the cached price (pi's own compaction doesn't read it, so for it the timing makes almost no difference), and your next message starts from a short, fresh context. Codex has no known lifetime, so there it compacts after a fixed idle time.

| Situation | What happens |
|---|---|
| You leave a session open and the cache expires (Codex: the idle time runs out) | 20 seconds before the cache expires it compacts on its own, with pi's normal compaction message |
| pi's cache warming is still refreshing the cache (`cacheWarming: "idle"`) | Each refresh moves the deadline, so it compacts only before the last refresh expires |
| pi is busy when the cache expires (a long reply, a running tool, a queued message) | It waits until pi is done, then checks again |
| You send a message after the cache expired, or run `pi -p -c "…"` | It compacts first, then sends |
| That compaction fails | Your message is **not sent**: it goes back into the editor with an error (`pi -p`: error on stderr, exit code 1). Press Enter to try again, or run `/compact`. |
| The session is too small to compact | pi shows its own "Nothing to compact" line, and your messages are sent as usual |
| You open a session (`/resume`, `pi -c`) or switch to a model whose cache already expired | Nothing until you send a message, which compacts first: you may only want to read it |

## Install

```sh
pi install npm:pi-idle-compact
```

Requires **pi 1.0.4 or newer**. The 20-second lead before expiry (0.3.0) is checked against pi 1.10 only: there pi's cache warming refreshes at least 10 s, and for a 5-minute cache 30 s, before expiry, so a refresh moves the deadline first. With older pi versions it may compact a cache that warming would have kept alive. Tested with pi 1.0.4 and, for Codex, pi 1.1.0; 0.1.0 was tested loaded alongside `@gotgenes/pi-anthropic-auth`, `pi-minimal-tools` and `pi-hydra` (with its heads off).

## Good to know

- **Models with a known cache lifetime, plus Codex.** The extension uses the same lifetime as pi's cache warming: the model's `promptCache` value for the retention in use (`long` with `PI_CACHE_RETENTION=long`, otherwise `short`). In pi 1.10 the Anthropic, GitHub Copilot and Radius models have one (5 min, or 1 hour with `long`).
- **Codex (`openai-codex`) compacts after 60 idle minutes, whatever `PI_CACHE_RETENTION` says.** Counted from your last request, like the cache lifetimes. That is an inactivity policy, not a measured cache lifetime: OpenAI publishes none, and nothing tells pi before sending whether the cache is still there. In the maintainer's saved sessions, most returns after 2+ idle hours missed the cache. Whether 60 minutes is the right threshold is an open decision; see [the Codex section](docs/decisions.md#codex-read-before-changing-the-timer). Other models without a lifetime are left alone.
- **On a 1-hour cache, pi's cache warming doesn't refresh while you're idle** (its idle warming stops after 30 minutes, and the first refresh would come at 54). So in practice the session compacts about an hour after your last message.
- **A message sent while pi is still working is never held or compacted first**, even if the cache expired during the run: compacting would abort the run, and the run's next request meets the expired cache anyway.
- **A compaction adds a summary request**, like `/compact`. For Codex, the idle timer can trigger that work while the conversation is still cached. We have not measured whether compaction plus later turns saves subscription usage or preserves enough detail to be worthwhile.
- **"Too small" is recognized by pi's exact error text.** If a pi update changes that text, small sessions start holding messages with a visible error, rather than failing silently.
- **`pi -p` with a held message still prints the previous reply** to stdout: pi always prints the last reply in print mode. Check the exit code (1) and stderr.
- **Attached images can't be put back** into the editor when a message is held; the error says how many to attach again.

## Decisions

Why it behaves this way: [docs/decisions.md](docs/decisions.md).

## Develop

```sh
npm install
npm run check       # types
npm run test:unit   # what CI runs on every push and pull request
```

There is no automated end-to-end regression test for this extension. Before a release, the behaviour is checked live in tmux; what was checked is listed at the end of [docs/decisions.md](docs/decisions.md). A change users notice gets an entry under `Unreleased` in [CHANGELOG.md](CHANGELOG.md), in the same change.

## Releasing

Pushing a `v<version>` tag makes GitHub Actions publish to npm, with a provenance record and no token.
