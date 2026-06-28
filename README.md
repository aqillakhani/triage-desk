# Triage Desk — AI support-ticket triage

Drop in a **messy** export of support tickets. Triage Desk cleans and de-dupes the data,
then uses Claude to classify every ticket — **category, priority, sentiment** — drafts a
first reply, flags low-confidence calls for human review, and logs **cost and latency** for
every model call. It ships with an offline **evaluation harness** (golden set + LLM judge)
so the quality claims are measured, not asserted.

**▶ Live demo: https://triage-desk.vercel.app**

[![CI](https://github.com/aqillakhani/triage-desk/actions/workflows/ci.yml/badge.svg)](https://github.com/aqillakhani/triage-desk/actions/workflows/ci.yml)
&nbsp;Next.js 16 · TypeScript · Anthropic API · Vitest · Vercel

![Triage Desk screenshot](docs/screenshot.png)

---

## Why this exists

This is a deliberately small but **end-to-end** slice of the kind of system a forward-deployed
engineer builds at a customer: take real, dirty operational data and turn it into something an
LLM can act on **reliably and observably**. The interesting parts aren't the prompt — they're
everything around it:

| The hard part | How it's handled | Where |
| --- | --- | --- |
| **Messy data that must not crash the pipeline** | Tolerant CSV/JSON parsing, HTML stripping, header-alias normalization, dedupe by id & content hash, body truncation, bad-date flagging — every bad row is *quarantined with a reason*, never thrown | [`lib/ingest.ts`](lib/ingest.ts) |
| **Reliable structured output from an LLM** | Anthropic **structured outputs** (`output_config.format` JSON Schema) + **Zod** re-validation (defense in depth) + **retries with backoff** on transient errors *and* malformed output | [`lib/anthropic.ts`](lib/anthropic.ts), [`lib/classify.ts`](lib/classify.ts), [`lib/retry.ts`](lib/retry.ts) |
| **Graceful degradation** | One bad ticket can't kill a batch — a total failure returns a safe `needs_review` default; low-confidence results are flagged for a human | [`lib/classify.ts`](lib/classify.ts) |
| **Measured quality, not vibes** | A hand-labeled golden set scored for accuracy + per-class precision/recall + confusion matrix, plus an **LLM-as-judge** grading every drafted reply | [`eval/`](eval/), [`lib/metrics.ts`](lib/metrics.ts) |
| **Production economics** | Real per-call **token / cost / latency** telemetry, surfaced in the UI and logged server-side as structured JSON | [`lib/cost.ts`](lib/cost.ts) |

## Measured quality

From the committed golden set of **40 hand-labeled tickets** (`npm run eval`, model `claude-haiku-4-5`):

| Metric | Result |
| --- | --- |
| **Category accuracy** | **80%** (32/40), macro-F1 0.78 |
| **Priority accuracy** | **90%** (36/40), macro-F1 0.84 |
| **Reply quality** (LLM judge, `claude-sonnet-4-6`) | **4.5 / 5** across 40 replies |
| Cost of one full eval run | **$0.16** |
| Classification latency (p50) | ~2.1 s / ticket |

The misses are honest: every misclassification is one of the deliberately **ambiguous** golden
tickets (e.g. *"How do I update my credit card?"* → Billing vs How-To; *"double charged AND locked
out"* → Billing vs Account/Access). The full breakdown — confusion matrices and per-class
precision/recall — lives in [`eval/report.md`](eval/report.md) and renders live in the app.

## Architecture

```mermaid
flowchart LR
    U[Browser · app/page.tsx] -->|CSV/JSON text| I["/api/ingest"]
    I --> ING[lib/ingest.ts<br/>never throws · quarantines]
    ING -->|normalized tickets + stats| U
    U -->|chunks of 8| C["/api/classify"]
    C --> CL[lib/classify.ts]
    CL --> A[lib/anthropic.ts<br/>structured output]
    A --> R[lib/retry.ts<br/>backoff + revalidation]
    CL -->|classification + telemetry| U
    U --> P[Data health · Cost/latency · Triage queue · Eval]

    subgraph offline [Offline · npm run eval]
      G[eval/golden-set.json] --> RUN[eval/run.ts]
      RUN --> CL
      RUN --> J[eval/judge.ts · LLM judge]
      RUN --> M[lib/metrics.ts]
      RUN --> REP[eval/report.json]
    end
    REP -.committed.-> P
```

**Request flow:** the browser reads a file (or the bundled sample), POSTs the raw text to
`/api/ingest` (which *never throws* — it returns clean tickets plus a quarantine report), then
streams the tickets to `/api/classify` in chunks of 8 to stay comfortably under the serverless
function timeout, rendering results incrementally with a progress bar.

**The model seam:** `classify.ts` depends on a small `ModelCaller` interface, not on the SDK
directly. Production wires in the real Anthropic client; tests inject a mock. That's why the
entire classification path is unit-tested deterministically with **no API key and no network**.

## Tech stack

- **Next.js 16** (App Router, Node runtime for the API routes) · **React 19** · **TypeScript** (strict)
- **Anthropic SDK** (`@anthropic-ai/sdk`) — Haiku 4.5 for bulk classification, Sonnet 4.6 as the eval judge
- **Zod** for boundary validation · **PapaParse** for tolerant CSV · **p-limit** for bounded concurrency
- **Tailwind CSS v4** · **Vitest** (43 tests) · **GitHub Actions** CI · **Vercel** hosting

## Getting started

**Prerequisites:** Node 20+, an [Anthropic API key](https://console.anthropic.com/settings/keys).

```bash
git clone https://github.com/aqillakhani/triage-desk.git
cd triage-desk
npm install

cp .env.example .env.local      # then paste your key into .env.local
npm run dev                     # http://localhost:3000 — click "Load sample messy dataset"
```

> On Windows, this repo's deep paths can exceed the legacy `MAX_PATH` limit under the Turbopack
> dev server. If `next dev` errors on long chunk paths, either enable Win32 long paths or run the
> production server instead: `npm run build && npm start`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run the unit suite (43 tests, no API key needed) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run eval` | Run the full offline eval (needs a key) → writes `eval/report.{json,md}` |
| `npm run build` / `npm start` | Production build / serve |

## Project structure

```
app/
  page.tsx              # client orchestrator: ingest → chunked classify → render
  api/ingest/route.ts   # POST raw text → normalized tickets + quarantine (never throws)
  api/classify/route.ts # POST tickets → classifications + telemetry (503 if no key)
lib/
  schema.ts             # domain model + Zod schemas + JSON Schema (parity enforced by a test)
  ingest.ts             # the messy-data pipeline
  anthropic.ts          # the only place that talks to the API (injectable ModelCaller seam)
  classify.ts           # structured output + retry + graceful-default
  retry.ts  cost.ts  config.ts  metrics.ts  eval-types.ts
components/             # DataHealthPanel · CostLatencyStrip · TriageBoard · EvalSummary · ui
eval/
  golden-set.json       # 40 hand-labeled tickets
  run.ts                # the eval harness
  judge.ts              # LLM-as-judge (Sonnet)
  report.{json,md}      # committed results (UI reads report.json)
tests/                  # 43 Vitest unit tests
sample-data/            # the intentionally-broken sample CSV
```

## Testing & CI

`npm test` runs 43 deterministic unit tests covering ingestion (every quarantine path), schema
parity, cost math, retry/backoff behavior, the classifier (via the mock `ModelCaller`), and the
metrics. GitHub Actions runs **typecheck → lint → test → build** on every push and PR — no
secrets required, because the build never calls the API and the tests inject a mock.

## Design decisions & trade-offs

- **Ingestion never throws.** Operational exports are dirty. The pipeline's contract is "give me
  anything and I'll tell you what I could use and what I set aside" — bad rows are surfaced, not
  swallowed and not fatal.
- **Two schemas on purpose.** The API constrains output with a JSON Schema *and* the code
  re-validates with Zod. Structured outputs don't support numeric bounds, so confidence is
  clamped in code — and a parity test keeps the two schemas from drifting.
- **Dependency-injected model caller.** Keeps the whole classify path testable offline and makes
  swapping models or providers a one-line change.
- **Client-orchestrated chunking** (8/req) rather than one long server job — keeps each request
  well under the function timeout and lets the UI show real progress.
- **Scope is one tight slice.** No database, no auth, no queue. Results live for the session.
  That's deliberate: the goal is to show the *hard* parts done well, not a broad-but-shallow app.

## Limitations & next steps

- **Demo cap** of 50 tickets per upload to keep a run a few cents; the cap is loud, never silent.
- **No persistence** — a production version would store runs, support re-review, and let agents
  edit/approve drafts.
- **Single-label** classification — multi-issue tickets (intentionally in the golden set) get one
  primary label; multi-label + routing rules would be the next iteration.
- **Sentiment isn't formally scored** in the eval (category and priority are) — it's the softest
  label and the one least likely to be acted on.

## License

MIT — see [`LICENSE`](LICENSE).
