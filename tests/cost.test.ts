import { describe, it, expect } from "vitest";
import { costUsd, isKnownModel } from "@/lib/cost";

describe("costUsd", () => {
  it("prices Haiku 4.5 correctly ($1/$5 per MTok)", () => {
    // 1,000,000 input + 1,000,000 output -> $1 + $5 = $6
    expect(costUsd("claude-haiku-4-5", 1_000_000, 1_000_000)).toBeCloseTo(6, 6);
  });

  it("prices Sonnet 4.6 correctly ($3/$15 per MTok)", () => {
    expect(costUsd("claude-sonnet-4-6", 1_000_000, 1_000_000)).toBeCloseTo(18, 6);
  });

  it("resolves dated model ids by prefix", () => {
    expect(costUsd("claude-haiku-4-5-20251001", 200, 100)).toBeCloseTo(
      (200 * 1 + 100 * 5) / 1_000_000,
      9,
    );
  });

  it("returns 0 for unknown models instead of throwing", () => {
    expect(costUsd("some-other-model", 1000, 1000)).toBe(0);
    expect(isKnownModel("some-other-model")).toBe(false);
    expect(isKnownModel("claude-haiku-4-5")).toBe(true);
  });
});
