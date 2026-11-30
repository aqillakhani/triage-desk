import { NextResponse } from "next/server";
import { classifyBatch } from "@/lib/classify";
import { isAuthError } from "@/lib/anthropic";
import { ClassifyRequestSchema, type ClassifiedTicket } from "@/lib/schema";
import { CLASSIFY_CONCURRENCY, CLASSIFY_MODEL, CONFIDENCE_THRESHOLD } from "@/lib/config";

export const runtime = "nodejs";
// Allow up to 60s — a chunk of ~8 Haiku calls at concurrency 5 finishes well within this.
export const maxDuration = 60;

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      {
        code: "ai_key_missing",
        error: "Server is missing ANTHROPIC_API_KEY. Set it in the environment to classify.",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = ClassifyRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request.", detail: parsed.error.issues },
      { status: 400 },
    );
  }

  let results: ClassifiedTicket[];
  try {
    results = await classifyBatch(parsed.data.tickets, {
      model: parsed.data.model ?? CLASSIFY_MODEL,
      concurrency: CLASSIFY_CONCURRENCY,
      confidenceThreshold: CONFIDENCE_THRESHOLD,
    });
  } catch (err) {
    if (!isAuthError(err)) throw err;
    // Log the status only. The response stays generic so no key fragment or request id leaks.
    console.error(
      JSON.stringify({ event: "classify_key_rejected", status: (err as { status?: number }).status }),
    );
    return NextResponse.json(
      {
        code: "ai_key_rejected",
        error: "The demo's AI key was rejected, so tickets cannot be classified right now.",
      },
      { status: 503 },
    );
  }

  // Structured server-side observability log (cost/latency per chunk).
  const totalCostUsd = results.reduce((s, r) => s + r.telemetry.costUsd, 0);
  const latencies = results.map((r) => r.telemetry.latencyMs).sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length / 2)] ?? 0;
  console.log(
    JSON.stringify({
      event: "classify_chunk",
      count: results.length,
      totalCostUsd: Number(totalCostUsd.toFixed(6)),
      p50LatencyMs: p50,
      needsReview: results.filter((r) => r.needsReview).length,
    }),
  );

  return NextResponse.json({ results });
}
