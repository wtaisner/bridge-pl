---
name: Bridge QA Play
description: Play bridge deals end-to-end in the browser and verify game behavior with minimal tool calls
---

Use this skill when QA-playing the Brydż dla seniora app. The Playwright MCP server is configured with `--snapshot-mode=none` and `--timeout-settle=200`, so browser actions return short responses without full accessibility trees.

## Efficiency rules
- Drive each whole deal inside **one `tools.execute` script** using the helper in `play-deal.js` (read it once, paste its body into `execute`). It plays `DEAL_COUNT` deals (default 2), clicking „Nowe rozdanie” between scored deals; set `DEAL_COUNT = 1` if you need to inspect/stop after each deal. One deal should cost 1–2 model turns, not 20.
- Use the app's built-in **„Podpowiedź”** button for default bid/card choices (`bid-btn--hint`, `card--suggested`). The helper waits for the async hint result before choosing; a `hintFallback` log entry means the hint was missing or timed out. Only reason manually when checking a specific rule or when the hint is unavailable.
- Use `browser_evaluate` for compact structured state; call `browser_snapshot` only with `target` or `depth` when diagnosing an accessibility issue. Never call `browser_snapshot` on every action.
- Wait for bot moves inside `browser_evaluate` (async function with a `MutationObserver`, as in `play-deal.js`) rather than polling with repeated `browser_wait_for` calls.
- Default scope: **2 complete deals** (3 max unless asked). Stop immediately on a major finding and capture a trace/video only when reproducing it.

## Verification
Follow `checks.md` for assertion points and report format. Check `browser_console_messages({ level: "warning" })` once per deal, and cross-check suspicious behavior against `src/engine/`, `src/worker/`, `src/components/`, `src/App.tsx`.
