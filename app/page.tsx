"use client";
import { useCallback, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { ClassifiedTicket, IngestResult } from "@/lib/schema";
import { CHUNK_SIZE } from "@/lib/config";
import { DataHealthPanel } from "@/components/DataHealthPanel";
import { CostLatencyStrip } from "@/components/CostLatencyStrip";
import { TriageBoard } from "@/components/TriageBoard";
import { EvalSummary } from "@/components/EvalSummary";
import { Spinner } from "@/components/ui";

type Phase = "idle" | "ingesting" | "classifying" | "done" | "error";

const SAMPLE_URL = "/messy_tickets.csv";

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export default function Home() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [ingest, setIngest] = useState<IngestResult | null>(null);
  const [classified, setClassified] = useState<ClassifiedTicket[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [keyMissing, setKeyMissing] = useState(false);
  const [sourceLabel, setSourceLabel] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const busy = phase === "ingesting" || phase === "classifying";

  const run = useCallback(async (content: string, label: string) => {
    setPhase("ingesting");
    setIngest(null);
    setClassified([]);
    setError(null);
    setKeyMissing(false);
    setProgress({ done: 0, total: 0 });
    setSourceLabel(label);

    // 1) Ingest. The server never throws on bad data; it quarantines and reports.
    let ingestResult: IngestResult;
    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content, format: "auto" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? `Ingest failed (${res.status})`);
      ingestResult = json as IngestResult;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ingestion failed.");
      setPhase("error");
      return;
    }
    setIngest(ingestResult);

    const tickets = ingestResult.tickets;
    if (tickets.length === 0) {
      setPhase("done");
      return;
    }

    // 2) Classify in sequential chunks, updating a live progress bar as each lands.
    setPhase("classifying");
    setProgress({ done: 0, total: tickets.length });
    const acc: ClassifiedTicket[] = [];
    for (const group of chunk(tickets, CHUNK_SIZE)) {
      let res: Response;
      try {
        res = await fetch("/api/classify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tickets: group }),
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Classification request failed.");
        setPhase(acc.length ? "done" : "error");
        return;
      }
      const json = await res.json().catch(() => null);
      if (res.status === 503 && json?.code === "ai_key_missing") {
        // No server API key: still show the data-health panel, but we can't classify.
        setKeyMissing(true);
        setPhase("done");
        return;
      }
      // Covers a rejected key (ai_key_rejected): show the server's message, never fake results.
      if (!res.ok || !json?.results) {
        setError(json?.error ?? `Classification failed (${res.status})`);
        setPhase(acc.length ? "done" : "error");
        return;
      }
      acc.push(...(json.results as ClassifiedTicket[]));
      setClassified([...acc]);
      setProgress({ done: acc.length, total: tickets.length });
    }
    setPhase("done");
  }, []);

  const loadSample = useCallback(async () => {
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error();
      const text = await res.text();
      await run(text, "Sample · messy_tickets.csv");
    } catch {
      setError("Could not load the sample dataset.");
      setPhase("error");
    }
  }, [run]);

  const onFile = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => run(String(reader.result ?? ""), file.name);
      reader.onerror = () => {
        setError("Could not read that file.");
        setPhase("error");
      };
      reader.readAsText(file);
      e.target.value = ""; // allow re-uploading the same file
    },
    [run],
  );

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      {/* Hero */}
      <header className="mb-8">
        <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
          AI support-ticket triage
        </div>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Triage Desk
        </h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          Drop in a messy export of support tickets. The pipeline cleans and de-dupes the data,
          then Claude classifies every ticket by category, priority and sentiment, drafts a first
          reply, and flags low-confidence calls for human review. Cost and latency are logged for
          every call.
        </p>
      </header>

      {/* Controls */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={loadSample}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy && <Spinner className="h-4 w-4 text-white" />}
            Load sample messy dataset
          </button>

          <span className="text-sm text-slate-400">or</span>

          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Upload CSV / JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json,.txt,text/csv,application/json"
            onChange={onFile}
            className="hidden"
          />

          {sourceLabel && (
            <span className="ml-auto truncate text-xs text-slate-500">{sourceLabel}</span>
          )}
        </div>

        <p className="mt-3 text-xs text-slate-500">
          The sample is intentionally broken: missing fields, HTML, duplicates, an empty row, an
          unparseable date. Nothing here crashes the pipeline; bad rows are quarantined and shown.
        </p>

        {/* Progress */}
        {phase === "ingesting" && (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-600">
            <Spinner className="h-4 w-4 text-indigo-600" />{" Cleaning & normalizing rows…"}
          </div>
        )}
        {phase === "classifying" && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-sm text-slate-600">
              <span className="flex items-center gap-2">
                <Spinner className="h-4 w-4 text-indigo-600" /> Classifying with Claude…
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {progress.done}/{progress.total}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Error banner */}
      {error && (
        <div className="mt-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Missing-key banner */}
      {keyMissing && (
        <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Ingestion ran, but classification is disabled because the server has no{" "}
          <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-xs">ANTHROPIC_API_KEY</code>.
          The data-health panel below still works.
        </div>
      )}

      {/* Results */}
      {ingest && (
        <div className="mt-6 space-y-6">
          <DataHealthPanel ingest={ingest} />
          {classified.length > 0 && (
            <>
              <CostLatencyStrip classified={classified} />
              <TriageBoard classified={classified} />
            </>
          )}
        </div>
      )}

      {/* Eval: committed offline quality report */}
      <div className="mt-6">
        <EvalSummary />
      </div>

      <footer className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-400">
        Structured outputs · retries with backoff · graceful degradation · per-call cost &amp;
        latency logging. Built with Next.js + the Anthropic API.
      </footer>
    </main>
  );
}
