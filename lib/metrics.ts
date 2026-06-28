/**
 * metrics.ts — pure classification metrics (no I/O, no API).
 *
 * Given (actual, predicted) label pairs over a fixed label set, compute accuracy,
 * a confusion matrix, and per-class precision / recall / support. Kept dependency-free
 * so it is trivially unit-testable; the eval runner feeds it real model predictions.
 */
import type { ConfusionMatrix, FieldMetrics, PerClassMetric } from "./eval-types";

export interface LabelPair {
  actual: string;
  predicted: string;
}

/**
 * Build the full metric bundle for one field (e.g. category or priority).
 * Rows of the confusion matrix are actual labels; columns are predicted labels.
 * Pairs whose label is outside `labels` are ignored (shouldn't happen with enums).
 */
export function buildFieldMetrics(labels: readonly string[], pairs: LabelPair[]): FieldMetrics {
  const index = new Map(labels.map((l, i) => [l, i]));
  const matrix: number[][] = labels.map(() => labels.map(() => 0));
  let correct = 0;
  let counted = 0;

  for (const { actual, predicted } of pairs) {
    const ai = index.get(actual);
    const pi = index.get(predicted);
    if (ai === undefined || pi === undefined) continue;
    matrix[ai][pi] += 1;
    counted += 1;
    if (ai === pi) correct += 1;
  }

  const perClass: Record<string, PerClassMetric> = {};
  labels.forEach((label, i) => {
    const tp = matrix[i][i];
    const predictedAsI = matrix.reduce((sum, row) => sum + row[i], 0); // column sum
    const support = matrix[i].reduce((sum, v) => sum + v, 0); // row sum
    perClass[label] = {
      precision: predictedAsI ? tp / predictedAsI : 0,
      recall: support ? tp / support : 0,
      support,
    };
  });

  const confusion: ConfusionMatrix = { labels: [...labels], matrix };
  return {
    accuracy: counted ? correct / counted : 0,
    correct,
    total: counted,
    perClass,
    confusion,
  };
}

/** Macro-averaged F1 across classes that have any support — a single quality scalar. */
export function macroF1(field: FieldMetrics): number {
  const present = Object.values(field.perClass).filter((m) => m.support > 0);
  if (!present.length) return 0;
  const f1s = present.map((m) => {
    const denom = m.precision + m.recall;
    return denom ? (2 * m.precision * m.recall) / denom : 0;
  });
  return f1s.reduce((a, b) => a + b, 0) / f1s.length;
}
