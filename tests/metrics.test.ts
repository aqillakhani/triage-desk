import { describe, it, expect } from "vitest";
import { buildFieldMetrics, macroF1, type LabelPair } from "@/lib/metrics";

const LABELS = ["A", "B", "C"] as const;

// A hand-computed fixture:
//   A→A, A→A, A→B, B→B, B→C, C→C, C→A
// confusion (rows=actual A,B,C; cols=predicted A,B,C):
//   A: [2,1,0]   B: [0,1,1]   C: [1,0,1]
const PAIRS: LabelPair[] = [
  { actual: "A", predicted: "A" },
  { actual: "A", predicted: "A" },
  { actual: "A", predicted: "B" },
  { actual: "B", predicted: "B" },
  { actual: "B", predicted: "C" },
  { actual: "C", predicted: "C" },
  { actual: "C", predicted: "A" },
];

describe("buildFieldMetrics", () => {
  const m = buildFieldMetrics(LABELS, PAIRS);

  it("computes accuracy from the diagonal", () => {
    expect(m.total).toBe(7);
    expect(m.correct).toBe(4);
    expect(m.accuracy).toBeCloseTo(4 / 7, 6);
  });

  it("builds the confusion matrix with rows=actual, cols=predicted", () => {
    expect(m.confusion.labels).toEqual(["A", "B", "C"]);
    expect(m.confusion.matrix).toEqual([
      [2, 1, 0],
      [0, 1, 1],
      [1, 0, 1],
    ]);
  });

  it("computes per-class precision, recall, and support", () => {
    expect(m.perClass.A.precision).toBeCloseTo(2 / 3, 6); // 2 correct of 3 predicted-A
    expect(m.perClass.A.recall).toBeCloseTo(2 / 3, 6); // 2 correct of 3 actual-A
    expect(m.perClass.A.support).toBe(3);

    expect(m.perClass.B.precision).toBeCloseTo(1 / 2, 6);
    expect(m.perClass.B.recall).toBeCloseTo(1 / 2, 6);
    expect(m.perClass.B.support).toBe(2);

    expect(m.perClass.C.precision).toBeCloseTo(1 / 2, 6);
    expect(m.perClass.C.recall).toBeCloseTo(1 / 2, 6);
    expect(m.perClass.C.support).toBe(2);
  });

  it("macro-F1 averages per-class F1 over classes with support", () => {
    // F1_A=2/3, F1_B=1/2, F1_C=1/2 → mean ≈ 0.5556
    expect(macroF1(m)).toBeCloseTo((2 / 3 + 1 / 2 + 1 / 2) / 3, 6);
  });

  it("ignores labels outside the label set", () => {
    const withJunk = buildFieldMetrics(LABELS, [
      ...PAIRS,
      { actual: "Z", predicted: "A" },
      { actual: "A", predicted: "Q" },
    ]);
    expect(withJunk.total).toBe(7); // junk pairs not counted
  });

  it("handles an empty set without dividing by zero", () => {
    const empty = buildFieldMetrics(LABELS, []);
    expect(empty.accuracy).toBe(0);
    expect(empty.total).toBe(0);
    expect(empty.perClass.A.precision).toBe(0);
    expect(empty.perClass.A.recall).toBe(0);
    expect(macroF1(empty)).toBe(0);
  });
});
