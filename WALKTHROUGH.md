# 2-minute walkthrough

A script for demoing Triage Desk live (interview, screen-share, or warm intro). Total ~2 min.
The whole point: show the **hard parts around the model**, not the prompt.

---

### 0:00 — Frame it (15s)

> "Triage Desk takes a messy export of support tickets and turns it into a triaged queue with
> AI-drafted replies. The model call is the easy part — what I want to show is everything that
> makes it reliable: dirty-data handling, structured outputs with retries, an eval harness, and
> cost/latency you can actually see."

### 0:15 — Load the messy data (20s)

Click **"Load sample messy dataset."**

> "This CSV is intentionally broken — missing fields, embedded HTML, duplicate rows, an empty
> row, an unparseable date, a 10k-character body. In a lot of demos this is where things crash."

### 0:35 — Data health (25s)

Point at the **Data health** panel.

> "Ingestion *never throws*. 22 rows in → 18 ready, 2 quarantined, 2 duplicates removed. It
> stripped HTML, truncated an over-long body, generated a missing id, flagged a bad date."

Click **"Show set-aside rows & warnings"**.

> "And it's transparent — every row it set aside is here with the *reason*. Nothing silently
> disappears."

### 1:00 — Triage queue (30s)

Point at the **Triage queue** (already classified).

> "Each ticket got a category, priority, and sentiment, sorted P0-first. The outage is at the
> top, angry and P0. Every label came back as **validated structured output** — schema-enforced
> on the API side and re-checked with Zod, with retries if anything's off."

Expand a row.

> "Here's the model's reasoning, a ready-to-send **draft reply**, and the real **token / cost /
> latency** for that single call. Anything low-confidence gets a *needs-review* flag."

Point at the **Cost & latency** strip.

> "Aggregate economics for the whole batch — about three cents, p50 ~2 seconds. This is the
> number a customer actually asks about."

### 1:30 — Eval (25s)

Scroll to **Evaluation**.

> "And I don't just *claim* it works. There's a 40-ticket hand-labeled golden set: **80% category
> accuracy, 90% priority, 4.5/5** on the drafted replies from an LLM judge running a stronger
> model."

Click **"Show confusion matrix & per-class metrics."**

> "The confusion matrix shows the misses are real ambiguity — 'update my credit card' is
> genuinely Billing-or-How-To. That's the kind of thing you'd resolve with the customer, and
> the harness lets you measure whether a prompt change actually helped."

### 1:55 — Close (5s)

> "Small surface, but it's the full loop: messy input, reliable model use, measured quality,
> visible cost — built to deploy."

---

## If asked "how would you extend it?"

- Persist runs + let agents edit/approve drafts before sending
- Multi-label classification + routing rules for multi-issue tickets
- Wire the eval into CI as a gate (fail the build if accuracy regresses)
- Stream classifications server-side (SSE) instead of client-orchestrated chunks for larger volumes
