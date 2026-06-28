"use client";
import type { ClassifiedTicket } from "@/lib/schema";
import { Card, Stat, fmtUsd } from "./ui";

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

export function CostLatencyStrip({ classified }: { classified: ClassifiedTicket[] }) {
  const n = classified.length;
  const totalCost = classified.reduce((s, c) => s + c.telemetry.costUsd, 0);
  const inTok = classified.reduce((s, c) => s + c.telemetry.inputTokens, 0);
  const outTok = classified.reduce((s, c) => s + c.telemetry.outputTokens, 0);
  const retries = classified.reduce((s, c) => s + (c.telemetry.attempts - 1), 0);
  const latencies = classified.map((c) => c.telemetry.latencyMs).sort((a, b) => a - b);
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const model = classified.find((c) => c.telemetry.model)?.telemetry.model ?? "—";
  const needsReview = classified.filter((c) => c.needsReview).length;

  return (
    <Card
      title="Cost &amp; latency"
      subtitle={`Production-cost view · model ${model}`}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Tickets" value={n} sub={`${needsReview} need review`} />
        <Stat label="Total cost" value={fmtUsd(totalCost)} sub={`${fmtUsd(totalCost / Math.max(1, n))}/ticket`} />
        <Stat label="Tokens in" value={inTok.toLocaleString()} />
        <Stat label="Tokens out" value={outTok.toLocaleString()} />
        <Stat label="Latency p50" value={`${p50}ms`} sub={`p95 ${p95}ms`} />
        <Stat label="Retries" value={retries} sub="extra attempts" />
      </div>
    </Card>
  );
}
