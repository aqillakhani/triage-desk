"use client";
import { useState } from "react";
import type { EvalReport, FieldMetrics } from "@/lib/eval-types";
import report from "@/eval/report.json";
import { Badge, Card, Stat, fmtUsd } from "./ui";

const data = report as EvalReport;

/** Short, mostly-unique code for a label so the confusion matrix stays narrow. */
function code(label: string): string {
  const parts = label.split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return label.slice(0, 2);
}

function heat(value: number, rowMax: number, isDiagonal: boolean): string {
  if (value === 0) return "transparent";
  const t = rowMax > 0 ? value / rowMax : 0;
  // green for correct (diagonal), red for confusions
  const alpha = 0.12 + t * 0.6;
  return isDiagonal
    ? `rgba(16, 185, 129, ${alpha})` // emerald
    : `rgba(244, 63, 94, ${alpha})`; // rose
}

function ConfusionMatrix({ field, title }: { field: FieldMetrics; title: string }) {
  const { labels, matrix } = field.confusion;
  if (!labels.length) return null;
  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {title} confusion · rows = actual, cols = predicted
      </h4>
      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 bg-white px-2 py-1 text-left font-medium text-slate-400">
                actual ＼ pred
              </th>
              {labels.map((l) => (
                <th key={l} title={l} className="px-2 py-1 font-mono font-medium text-slate-500">
                  {code(l)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row, i) => {
              const rowMax = Math.max(...row);
              return (
                <tr key={labels[i]}>
                  <td
                    title={labels[i]}
                    className="sticky left-0 bg-white px-2 py-1 font-medium text-slate-700"
                  >
                    {labels[i]}
                  </td>
                  {row.map((v, j) => (
                    <td
                      key={j}
                      className="border border-slate-100 px-2 py-1 text-center font-mono tabular-nums text-slate-700"
                      style={{ backgroundColor: heat(v, rowMax, i === j) }}
                    >
                      {v || ""}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-400">
        {labels.map((l) => `${code(l)} = ${l}`).join("  ·  ")}
      </p>
    </div>
  );
}

function PerClassTable({ field, title }: { field: FieldMetrics; title: string }) {
  const rows = Object.entries(field.perClass);
  if (!rows.length) return null;
  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {title} precision / recall
      </h4>
      <div className="overflow-hidden rounded-lg ring-1 ring-slate-200">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">Class</th>
              <th className="px-3 py-2 text-right font-medium">Precision</th>
              <th className="px-3 py-2 text-right font-medium">Recall</th>
              <th className="px-3 py-2 text-right font-medium">Support</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(([cls, m]) => (
              <tr key={cls} className="bg-white">
                <td className="px-3 py-1.5 font-medium text-slate-700">{cls}</td>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-600">
                  {(m.precision * 100).toFixed(0)}%
                </td>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-600">
                  {(m.recall * 100).toFixed(0)}%
                </td>
                <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-400">
                  {m.support}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function EvalSummary() {
  const [open, setOpen] = useState(false);

  if (!data.setSize) {
    return (
      <Card
        title="Evaluation"
        subtitle="Offline quality measurement against a hand-labeled golden set."
      >
        <p className="text-sm text-slate-500">
          No eval report committed yet. Run{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">npm run eval</code>{" "}
          to score the classifier (accuracy, precision/recall, confusion matrix) and grade draft
          replies with an LLM judge. The results are written to{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">eval/report.json</code>{" "}
          and render here.
        </p>
      </Card>
    );
  }

  const date = data.generatedAt ? data.generatedAt.slice(0, 10) : "";

  return (
    <Card
      title="Evaluation"
      subtitle={`Golden set of ${data.setSize} tickets · model ${data.model}${date ? ` · ${date}` : ""}`}
      right={
        <Badge className="bg-indigo-50 text-indigo-700 ring-indigo-600/20">
          {(data.category.accuracy * 100).toFixed(0)}% category acc.
        </Badge>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat
          label="Category acc."
          value={`${(data.category.accuracy * 100).toFixed(0)}%`}
          sub={`${data.category.correct}/${data.category.total} correct`}
        />
        <Stat
          label="Priority acc."
          value={`${(data.priority.accuracy * 100).toFixed(0)}%`}
          sub={`${data.priority.correct}/${data.priority.total} correct`}
        />
        <Stat
          label="Judge score"
          value={data.judge ? `${data.judge.avgScore.toFixed(1)}/5` : "–"}
          sub={data.judge ? `${data.judge.count} replies` : "not run"}
        />
        <Stat label="Set size" value={data.setSize} sub="hand-labeled" />
        <Stat label="Eval cost" value={fmtUsd(data.costUsd)} sub="one run" />
        <Stat label="Latency p50" value={`${data.latencyP50Ms}ms`} sub="per ticket" />
      </div>

      <button
        onClick={() => setOpen((o) => !o)}
        className="mt-4 text-sm font-medium text-indigo-600 hover:text-indigo-700"
      >
        {/* One string literal: Next's SWC drops the leading space of a multi-line JSX run with &amp;. */}
        {open ? "Hide confusion matrix & per-class metrics" : "Show confusion matrix & per-class metrics"}
      </button>

      {open && (
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <ConfusionMatrix field={data.category} title="Category" />
          <PerClassTable field={data.category} title="Category" />
          <ConfusionMatrix field={data.priority} title="Priority" />
          <PerClassTable field={data.priority} title="Priority" />
        </div>
      )}
    </Card>
  );
}
