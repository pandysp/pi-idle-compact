# Changelog

## 0.3.2

- Fix: opening a session or switching models in the last 20 s before the cache expires no longer compacts at once; the next message compacts first instead.
- Fix: the timer never fires sooner than 5 s after it is armed, so a run that just ended or a message just sent can't race a compaction (the 0.3.0 timer could fire at once). The races were found by code reading, not reproduced.
- Codex's fixed 60-minute idle time also fires 20 s early since 0.3.0.

## 0.3.1

- README: the 20-second lead is checked against pi 1.10 only. No code change.

## 0.3.0

- Compact 20 seconds **before** the prompt cache expires instead of a minute after, so a compaction extension that reads the cache pays the cached price (decision U10, replacing U2 and A15). With pi's cache warming on, it still waits until the last refresh.
- Document the Codex cache investigation: what was tried, real-session miss rates by idle gap, and the open choice of threshold. No behavior change: Codex still uses 60 minutes.

## 0.2.0

- Codex models (`openai-codex`) now compact too: after 60 idle minutes, through the same timer and first-message fallback as Anthropic. Codex publishes no cache lifetime, so this is a fixed idle time, not the cache's expiry, and it often compacts a cache that is still warm.

## 0.1.0

- First release: compacts a session once its prompt cache has expired, never while pi's cache warming keeps it alive, and compacts before a message sent after expiry (holding the message if that fails).
