---
name: Bridge QA Doctor
description: Self-healing diagnostics for bridge-qa tooling; reports recurring tool, skill, or config problems alongside game QA results
metadata:
  opencode/autoinvoke: false
---

Enable doctor mode when the user asks for it (or when the QA run itself hits repeated tooling failures). Keep doing the normal game QA via `bridge-qa-play`; doctor mode adds **tooling surveillance** on top.

## Classify and self-heal
For every failure or anomaly, first classify it:
- **app** — game/UI/rules defect (report as a normal QA finding).
- **tooling** — MCP server, flag, tool schema, `play-deal.js`, skill, agent definition, or config defect.
- **environment** — dev server down, missing browser binary, network/CDN issues.

Attempt at most **one** lightweight recovery per tooling/environment failure (retry with a narrower selector, re-navigate to `http://127.0.0.1:5173`, reload browser state). If the same symptom occurs a second time, stop retrying and record it as needing a fix — do not burn steps looping.

## Doctor signals to capture
- MCP connection/startup errors, tool call errors, timeouts, parse failures from `play-deal.js`.
- `stuck` entries in `deals[].log`, `hintFallback` entries, missing hint/suggested card, stale selectors or `e###` refs, unexpected `--snapshot-mode=none` response shapes.
- Baseline drift: a healthy deal takes ~28 steps / ~88 MCP calls / ~46 s. Flag runs exceeding **2×** that (~56 steps or ~90 s per deal) as a tooling performance issue.
- Console errors/warnings that originate from tooling or the dev server rather than the game (app errors such as any missing asset 404 belong under **app**, not tooling).

## Recurrence log
At the start of the run, read `.agent-browser-output/doctor.jsonl` if present. After the run, append one JSON line per tooling/environment event (this path is the only file you may write):

```json
{"ts":"ISO timestamp","kind":"tooling|environment","symptom":"stable short key","detail":"what happened","recovery":"attempted fix and outcome","suggestedFix":"config/skill/agent file and change","baselineDrift":false}
```

Use a stable `symptom` key so the same problem can be matched across runs. Count prior occurrences of that key; when `prior + current >= 2`, mark it **RECURRING**.

## Doctor report (append to the QA report)
1. **Recurring tooling problems** — symptom, occurrence count across runs, impact, and the exact file/line or MCP flag to fix (`opencode.jsonc`, `.opencode/skills/bridge-qa-play/play-deal.js`, `.opencode/agents/bridge-qa.md`).
2. **New tooling problems** — same detail, marked `first seen`.
3. **Recoveries performed** — what self-healing worked vs failed.
4. **Metrics** — deals, steps/deal, elapsed time, baseline comparison.

If the main agent should fix tooling before the next QA pass, say so explicitly: *"Tooling requires fixing: ..."*.
