/** Small shared presentation primitives + the semantic color maps for chips. */
import type { ReactNode } from "react";
import type { Category, Priority, Sentiment } from "@/lib/schema";

export const priorityStyle: Record<Priority, string> = {
  P0: "bg-red-100 text-red-800 ring-red-600/20",
  P1: "bg-orange-100 text-orange-800 ring-orange-600/20",
  P2: "bg-amber-100 text-amber-900 ring-amber-600/20",
  P3: "bg-slate-100 text-slate-700 ring-slate-500/20",
};

export const sentimentStyle: Record<Sentiment, string> = {
  Angry: "bg-red-100 text-red-800 ring-red-600/20",
  Frustrated: "bg-orange-100 text-orange-800 ring-orange-600/20",
  Neutral: "bg-slate-100 text-slate-600 ring-slate-500/20",
  Happy: "bg-emerald-100 text-emerald-800 ring-emerald-600/20",
};

const categoryStyles: Record<Category, string> = {
  Billing: "bg-violet-50 text-violet-700 ring-violet-600/20",
  Bug: "bg-rose-50 text-rose-700 ring-rose-600/20",
  "How-To": "bg-sky-50 text-sky-700 ring-sky-600/20",
  "Account/Access": "bg-amber-50 text-amber-800 ring-amber-600/20",
  "Feature-Request": "bg-teal-50 text-teal-700 ring-teal-600/20",
  Outage: "bg-red-100 text-red-800 ring-red-600/20",
  Other: "bg-slate-100 text-slate-600 ring-slate-500/20",
};

export function categoryStyle(c: Category): string {
  return categoryStyles[c] ?? categoryStyles.Other;
}

export function Badge({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}
    >
      {children}
    </span>
  );
}

export function Card({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {right}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/60 px-4 py-3">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 font-mono text-lg font-semibold text-slate-900">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z"
      />
    </svg>
  );
}

export function fmtUsd(n: number): string {
  if (n === 0) return "$0";
  if (n < 0.01) return "$" + n.toFixed(4);
  return "$" + n.toFixed(2);
}
