"use client";
import { useState } from "react";
import type { IngestResult, QuarantineReason } from "@/lib/schema";
import { Badge, Card, Stat } from "./ui";

const reasonLabel: Record<QuarantineReason, string> = {
  empty_row: "Empty row",
  no_content: "No subject/body",
  duplicate: "Duplicate",
  malformed_row: "Malformed",
  parse_error: "Parse error",
};

export function DataHealthPanel({ ingest }: { ingest: IngestResult }) {
  const [open, setOpen] = useState(false);
  const s = ingest.stats;
  const hasIssues = ingest.quarantined.length > 0 || ingest.warnings.length > 0;

  return (
    <Card
      title="Data health"
      subtitle="What the messy-data ingestion did — nothing here crashes the pipeline."
      right={
        <Badge className="bg-emerald-100 text-emerald-800 ring-emerald-600/20">
          {s.accepted} ready · {s.quarantined + s.duplicatesRemoved} set aside
        </Badge>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Rows in file" value={s.totalRows} />
        <Stat label="Accepted" value={s.accepted} sub="ready to classify" />
        <Stat label="Quarantined" value={s.quarantined} sub="empty / no content" />
        <Stat label="Duplicates" value={s.duplicatesRemoved} sub="by id & content" />
        <Stat label="HTML stripped" value={s.htmlStripped} />
        <Stat label="Truncated" value={s.truncated} sub="over-long bodies" />
        <Stat label="IDs generated" value={s.idsGenerated} sub="missing ids" />
        <Stat label="Bad dates" value={s.datesUnparseable} sub="kept, flagged" />
      </div>

      {hasIssues && (
        <div className="mt-4">
          <button
            onClick={() => setOpen((o) => !o)}
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            {open ? "Hide" : "Show"} set-aside rows &amp; warnings ({ingest.quarantined.length})
          </button>

          {open && (
            <div className="mt-3 space-y-3">
              {ingest.warnings.length > 0 && (
                <ul className="space-y-1 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
                  {ingest.warnings.map((w, i) => (
                    <li key={i}>⚠ {w}</li>
                  ))}
                </ul>
              )}
              <div className="overflow-hidden rounded-lg ring-1 ring-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Row</th>
                      <th className="px-3 py-2 font-medium">Reason</th>
                      <th className="px-3 py-2 font-medium">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ingest.quarantined.map((q, i) => (
                      <tr key={i} className="bg-white">
                        <td className="px-3 py-2 font-mono text-slate-700">{q.sourceRow}</td>
                        <td className="px-3 py-2">
                          <Badge className="bg-slate-100 text-slate-700 ring-slate-500/20">
                            {reasonLabel[q.reason]}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{q.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
