import { describe, it, expect, vi } from "vitest";
import { classifyTicket, classifyBatch } from "@/lib/classify";
import type { ModelCaller, ModelResult } from "@/lib/anthropic";
import type { NormalizedTicket } from "@/lib/schema";

const noSleep = async () => {};

function ticket(overrides: Partial<NormalizedTicket> = {}): NormalizedTicket {
  return {
    id: "T-1",
    subject: "Double charged",
    body: "I was charged twice for the Pro plan.",
    sourceRow: 2,
    createdAtValid: false,
    normalizations: [],
    ...overrides,
  };
}

function jsonResult(obj: unknown, usage: Partial<ModelResult> = {}): ModelResult {
  return {
    text: JSON.stringify(obj),
    inputTokens: usage.inputTokens ?? 120,
    outputTokens: usage.outputTokens ?? 60,
    model: usage.model ?? "claude-haiku-4-5",
  };
}

const goodClassification = {
  category: "Billing",
  priority: "P1",
  sentiment: "Frustrated",
  confidence: 0.9,
  reasoning: "Mentions a duplicate charge.",
  draft_reply: "Sorry about the duplicate charge — we'll refund it today.",
};

describe("classifyTicket — happy path", () => {
  it("returns a validated classification with telemetry", async () => {
    const call: ModelCaller = vi.fn(async () => jsonResult(goodClassification));
    const r = await classifyTicket(ticket(), { call, sleep: noSleep });

    expect(r.classification.category).toBe("Billing");
    expect(r.classification.priority).toBe("P1");
    expect(r.needsReview).toBe(false);
    expect(r.telemetry.attempts).toBe(1);
    expect(r.telemetry.inputTokens).toBe(120);
    // 120 * $1/M + 60 * $5/M
    expect(r.telemetry.costUsd).toBeCloseTo((120 * 1 + 60 * 5) / 1_000_000, 9);
    expect(r.telemetry.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("flags low-confidence results for review", async () => {
    const call: ModelCaller = async () => jsonResult({ ...goodClassification, confidence: 0.3 });
    const r = await classifyTicket(ticket(), { call, sleep: noSleep });
    expect(r.needsReview).toBe(true);
  });

  it("clamps out-of-range confidence into [0,1]", async () => {
    const call: ModelCaller = async () => jsonResult({ ...goodClassification, confidence: 1.7 });
    const r = await classifyTicket(ticket(), { call, sleep: noSleep });
    expect(r.classification.confidence).toBe(1);
    expect(r.needsReview).toBe(false);
  });
});

describe("classifyTicket — resilience", () => {
  it("re-asks on a malformed (non-JSON) output, then succeeds", async () => {
    let n = 0;
    const call: ModelCaller = vi.fn(async () => {
      n++;
      if (n === 1) return { text: "not json at all", inputTokens: 10, outputTokens: 5, model: "claude-haiku-4-5" };
      return jsonResult(goodClassification);
    });
    const r = await classifyTicket(ticket(), { call, sleep: noSleep });
    expect(r.classification.category).toBe("Billing");
    expect(r.telemetry.attempts).toBe(2);
  });

  it("re-asks on a schema-invalid output (bad enum)", async () => {
    let n = 0;
    const call: ModelCaller = async () => {
      n++;
      if (n === 1) return jsonResult({ ...goodClassification, category: "Refunds" }); // invalid enum
      return jsonResult(goodClassification);
    };
    const r = await classifyTicket(ticket(), { call, sleep: noSleep });
    expect(r.classification.category).toBe("Billing");
    expect(r.telemetry.attempts).toBe(2);
  });

  it("falls back to a safe needs_review default after persistent API errors (never throws)", async () => {
    const call: ModelCaller = vi.fn(async () => {
      throw { status: 529, message: "overloaded" };
    });
    const r = await classifyTicket(ticket(), { call, retries: 3, sleep: noSleep });
    expect(r.classification.category).toBe("Other");
    expect(r.classification.confidence).toBe(0);
    expect(r.needsReview).toBe(true);
    expect(call).toHaveBeenCalledTimes(3);
    expect(r.classification.reasoning).toMatch(/failed/i);
  });
});

describe("classifyBatch", () => {
  it("classifies all tickets; one failing ticket does not break the others", async () => {
    const tickets = [ticket({ id: "A" }), ticket({ id: "B" }), ticket({ id: "C" })];
    const call: ModelCaller = async ({ user }) => {
      if (user.includes("Double charged") && tickets[1].id === "B") {
        // make exactly the second ticket fail by body marker
      }
      return jsonResult(goodClassification);
    };
    // Force ticket B to always error:
    const callMixed: ModelCaller = async (args) => {
      if (args.user.includes("FAIL")) throw { status: 500 };
      return call(args);
    };
    tickets[1] = ticket({ id: "B", body: "FAIL please" });
    const results = await classifyBatch(tickets, { call: callMixed, retries: 2, sleep: noSleep, concurrency: 2 });
    expect(results).toHaveLength(3);
    expect(results[0].classification.category).toBe("Billing");
    expect(results[1].needsReview).toBe(true); // the failing one fell back
    expect(results[2].classification.category).toBe("Billing");
  });
});
