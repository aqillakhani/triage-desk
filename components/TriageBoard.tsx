"use client";
import { useMemo, useState } from "react";
import type { ClassifiedTicket, Priority } from "@/lib/schema";
import { Badge, Card, categoryStyle, fmtUsd, priorityStyle, sentimentStyle } from "./ui";

const PRIORITY_RANK: Record<Priority, number> = { P0: 0, P1: 1, P2: 2, P3: 3 };
type SortMode = "priority" | "review";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard unavailable; ignore */
        }
      }}
      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
    >
      {copied ? "Copied ✓" : "Copy reply"}
    </button>
  );
}

export function TriageBoard({ classified }: { classified: ClassifiedTicket[] }) {
  const [sort, setSort] = useState<SortMode>("priority");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const rows = useMemo(() => {
    const copy = [...classified];
    copy.sort((a, b) => {
      if (sort === "review" && a.needsReview !== b.needsReview) return a.needsReview ? -1 : 1;
      const pr = PRIORITY_RANK[a.classification.priority] - PRIORITY_RANK[b.classification.priority];
      if (pr !== 0) return pr;
      return a.classification.confidence - b.classification.confidence;
    });
    return copy;
  }, [classified, sort]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <Card
      title="Triage queue"
      subtitle={`${classified.length} tickets · sorted by ${sort === "priority" ? "priority" : "needs-review first"}`}
      right={
        <div className="flex gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
          {(["priority", "review"] as SortMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setSort(m)}
              className={`rounded-md px-2.5 py-1 font-medium ${
                sort === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {m === "priority" ? "Priority" : "Needs review"}
            </button>
          ))}
        </div>
      }
    >
      <div className="overflow-hidden rounded-lg ring-1 ring-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 font-medium">Priority</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Sentiment</th>
              <th className="px-3 py-2 font-medium">Ticket</th>
              <th className="px-3 py-2 text-right font-medium">Conf.</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((c) => (
              <FragmentRow
                key={c.ticket.id}
                c={c}
                isOpen={expanded.has(c.ticket.id)}
                onToggle={() => toggle(c.ticket.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function FragmentRow({
  c,
  isOpen,
  onToggle,
}: {
  c: ClassifiedTicket;
  isOpen: boolean;
  onToggle: () => void;
}) {
  const cl = c.classification;
  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer bg-white hover:bg-slate-50"
        aria-expanded={isOpen}
      >
        <td className="px-3 py-2.5">
          <Badge className={priorityStyle[cl.priority]}>{cl.priority}</Badge>
        </td>
        <td className="px-3 py-2.5">
          <Badge className={categoryStyle(cl.category)}>{cl.category}</Badge>
        </td>
        <td className="px-3 py-2.5">
          <Badge className={sentimentStyle[cl.sentiment]}>{cl.sentiment}</Badge>
        </td>
        <td className="px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="font-medium text-slate-900">{c.ticket.subject}</span>
            {c.needsReview && (
              <Badge className="bg-yellow-100 text-yellow-800 ring-yellow-600/20">needs review</Badge>
            )}
          </div>
          <div className="text-xs text-slate-500">
            {c.ticket.id}
            {c.ticket.customer ? ` · ${c.ticket.customer}` : ""}
            {c.ticket.channel ? ` · ${c.ticket.channel}` : ""}
          </div>
        </td>
        <td className="px-3 py-2.5 text-right font-mono text-slate-600">
          {cl.confidence.toFixed(2)}
        </td>
        <td className="px-3 py-2.5 text-right text-slate-400">{isOpen ? "▲" : "▼"}</td>
      </tr>
      {isOpen && (
        <tr className="bg-slate-50/70">
          <td colSpan={6} className="px-5 py-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Customer message
                </h4>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{c.ticket.body}</p>
                <h4 className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Why this call
                </h4>
                <p className="mt-1 text-sm text-slate-700">{cl.reasoning}</p>
                {c.ticket.normalizations.length > 0 && (
                  <p className="mt-2 text-xs text-slate-400">
                    cleaned: {c.ticket.normalizations.join(", ")}
                  </p>
                )}
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Drafted reply
                  </h4>
                  <CopyButton text={cl.draft_reply} />
                </div>
                <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-800">
                  {cl.draft_reply}
                </p>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-slate-500">
                  <span>{c.telemetry.inputTokens}↓ / {c.telemetry.outputTokens}↑ tok</span>
                  <span>{fmtUsd(c.telemetry.costUsd)}</span>
                  <span>{c.telemetry.latencyMs}ms</span>
                  <span>{c.telemetry.attempts} attempt{c.telemetry.attempts === 1 ? "" : "s"}</span>
                </div>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
