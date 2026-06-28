/**
 * run.ts — the offline evaluation harness.
 *
 *   npm run eval
 *
 * Classifies a hand-labeled golden set with the production classifier, scores category &
 * priority accuracy (with confusion matrices + per-class precision/recall), and grades every
 * drafted reply with an LLM judge. Writes eval/report.json (consumed by the UI) and
 * eval/report.md (human-readable). Needs ANTHROPIC_API_KEY (read from .env.local or the env).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { config as loadDotenv } from "dotenv";
import pLimit from "p-limit";
import { CATEGORIES, PRIORITIES, type NormalizedTicket } from "../lib/schema";
import { classifyBatch } from "../lib/classify";
import { buildFieldMetrics, macroF1, type LabelPair } from "../lib/metrics";
import { CLASSIFY_CONCURRENCY, CLASSIFY_MODEL } from "../lib/config";
import type { EvalReport } from "../lib/eval-types";
import { judgeReply, JUDGE_MODEL, type JudgeResult } from "./judge";

const ROOT = process.cwd();

interface GoldenTicket {
  id: string;
  subject: string;
  body: string;
  channel?: string;
  expected: { category: string; priority: string };
}

function pct(n: number): string {
  return `${(n * 100).toFixed(1)}%`;
}

async function main() {
  // Load the local key (does not override anything already in the environment / CI).
  loadDotenv({ path: join(ROOT, ".env.local") });
  loadDotenv({ path: join(ROOT, ".env") });
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is not set (add it to .env.local). Aborting eval.");
    process.exit(1);
  }

  const golden = JSON.parse(
    readFileSync(join(ROOT, "eval/golden-set.json"), "utf8"),
  ) as GoldenTicket[];
  console.log(`Loaded ${golden.length} golden tickets. Model: ${CLASSIFY_MODEL}\n`);

  const tickets: NormalizedTicket[] = golden.map((g, i) => ({
    id: g.id,
    subject: g.subject,
    body: g.body,
    channel: g.channel,
    createdAtValid: false,
    sourceRow: i + 1,
    normalizations: [],
  }));

  // 1) Classify the whole set with the production classifier.
  console.log("Classifying…");
  const classified = await classifyBatch(tickets, {
    model: CLASSIFY_MODEL,
    concurrency: CLASSIFY_CONCURRENCY,
  });

  // 2) Accuracy / confusion / per-class metrics for category & priority.
  const byId = new Map(classified.map((c) => [c.ticket.id, c]));
  const catPairs: LabelPair[] = [];
  const priPairs: LabelPair[] = [];
  for (const g of golden) {
    const c = byId.get(g.id);
    if (!c) continue;
    catPairs.push({ actual: g.expected.category, predicted: c.classification.category });
    priPairs.push({ actual: g.expected.priority, predicted: c.classification.priority });
  }
  const category = buildFieldMetrics(CATEGORIES, catPairs);
  const priority = buildFieldMetrics(PRIORITIES, priPairs);

  // 3) LLM-judge every drafted reply (bounded concurrency).
  console.log("Judging drafted replies with", JUDGE_MODEL, "…");
  const limit = pLimit(4);
  const judged = await Promise.all(
    classified.map((c) =>
      limit(async (): Promise<JudgeResult | null> => {
        try {
          return await judgeReply({
            subject: c.ticket.subject,
            body: c.ticket.body,
            draftReply: c.classification.draft_reply,
          });
        } catch (e) {
          console.warn(`  judge failed for ${c.ticket.id}: ${(e as Error).message}`);
          return null;
        }
      }),
    ),
  );
  const validJudged = judged.filter((j): j is JudgeResult => j !== null);
  const avgScore = validJudged.length
    ? validJudged.reduce((s, j) => s + j.overall, 0) / validJudged.length
    : 0;
  const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  for (const j of validJudged) distribution[String(Math.round(j.overall))]++;

  // 4) Cost & latency.
  const classifyCost = classified.reduce((s, c) => s + c.telemetry.costUsd, 0);
  const judgeCost = validJudged.reduce((s, j) => s + j.costUsd, 0);
  const latencies = classified.map((c) => c.telemetry.latencyMs).sort((a, b) => a - b);
  const latencyP50Ms = latencies[Math.floor(latencies.length / 2)] ?? 0;

  const report: EvalReport = {
    generatedAt: new Date().toISOString(),
    model: CLASSIFY_MODEL,
    setSize: golden.length,
    category,
    priority,
    judge: {
      judgeModel: JUDGE_MODEL,
      count: validJudged.length,
      avgScore,
      distribution,
    },
    costUsd: Number((classifyCost + judgeCost).toFixed(5)),
    latencyP50Ms,
  };

  writeFileSync(join(ROOT, "eval/report.json"), JSON.stringify(report, null, 2) + "\n");
  writeFileSync(join(ROOT, "eval/report.md"), renderMarkdown(report, golden, byId));

  // 5) Console summary.
  console.log("\n========== EVAL RESULTS ==========");
  console.log(
    `Category : acc ${pct(category.accuracy)}  (macro-F1 ${macroF1(category).toFixed(2)})  ${category.correct}/${category.total}`,
  );
  console.log(
    `Priority : acc ${pct(priority.accuracy)}  (macro-F1 ${macroF1(priority).toFixed(2)})  ${priority.correct}/${priority.total}`,
  );
  console.log(
    `Judge    : avg ${avgScore.toFixed(2)}/5 over ${validJudged.length} replies (${JUDGE_MODEL})`,
  );
  console.log(`Cost     : $${report.costUsd}   | latency p50 ${latencyP50Ms}ms`);
  console.log("\nMisclassified (category):");
  for (const g of golden) {
    const c = byId.get(g.id);
    if (c && c.classification.category !== g.expected.category) {
      console.log(
        `  ${g.id}  expected ${g.expected.category} → got ${c.classification.category}  "${g.subject}"`,
      );
    }
  }
  console.log("\nWrote eval/report.json and eval/report.md");
}

function renderMarkdown(
  report: EvalReport,
  golden: GoldenTicket[],
  byId: Map<string, { classification: { category: string; priority: string } }>,
): string {
  const lines: string[] = [];
  lines.push(`# Evaluation report`);
  lines.push("");
  lines.push(
    `_Generated ${report.generatedAt} · model \`${report.model}\` · ${report.setSize} golden tickets._`,
  );
  lines.push("");
  lines.push(`## Headline`);
  lines.push("");
  lines.push(`| Metric | Value |`);
  lines.push(`| --- | --- |`);
  lines.push(
    `| Category accuracy | **${pct(report.category.accuracy)}** (${report.category.correct}/${report.category.total}) |`,
  );
  lines.push(`| Category macro-F1 | ${macroF1(report.category).toFixed(2)} |`);
  lines.push(
    `| Priority accuracy | **${pct(report.priority.accuracy)}** (${report.priority.correct}/${report.priority.total}) |`,
  );
  lines.push(`| Priority macro-F1 | ${macroF1(report.priority).toFixed(2)} |`);
  if (report.judge) {
    lines.push(
      `| Reply quality (LLM judge) | **${report.judge.avgScore.toFixed(2)}/5** over ${report.judge.count} replies |`,
    );
  }
  lines.push(`| Total eval cost | $${report.costUsd} |`);
  lines.push(`| Classify latency p50 | ${report.latencyP50Ms}ms |`);
  lines.push("");

  for (const [title, field] of [
    ["Category", report.category],
    ["Priority", report.priority],
  ] as const) {
    lines.push(`## ${title}: per-class precision / recall`);
    lines.push("");
    lines.push(`| Class | Precision | Recall | Support |`);
    lines.push(`| --- | ---: | ---: | ---: |`);
    for (const [cls, m] of Object.entries(field.perClass)) {
      if (m.support === 0) continue;
      lines.push(
        `| ${cls} | ${pct(m.precision)} | ${pct(m.recall)} | ${m.support} |`,
      );
    }
    lines.push("");
  }

  lines.push(`## Misclassifications`);
  lines.push("");
  let any = false;
  lines.push(`| Ticket | Field | Expected | Predicted |`);
  lines.push(`| --- | --- | --- | --- |`);
  for (const g of golden) {
    const c = byId.get(g.id);
    if (!c) continue;
    if (c.classification.category !== g.expected.category) {
      any = true;
      lines.push(`| ${g.id} | category | ${g.expected.category} | ${c.classification.category} |`);
    }
    if (c.classification.priority !== g.expected.priority) {
      any = true;
      lines.push(`| ${g.id} | priority | ${g.expected.priority} | ${c.classification.priority} |`);
    }
  }
  if (!any) lines.push(`| _none_ | | | |`);
  lines.push("");
  lines.push(
    `> Note: a few golden tickets are deliberately ambiguous (multi-issue or terse), so < 100% accuracy is expected and healthy.`,
  );
  lines.push("");
  return lines.join("\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
