import { describe, it, expect } from "vitest";
import {
  CATEGORIES,
  PRIORITIES,
  SENTIMENTS,
  ClassificationSchema,
  CLASSIFICATION_JSON_SCHEMA,
} from "@/lib/schema";

describe("classification schema parity", () => {
  it("JSON schema enums match the Zod/TS enums (no drift)", () => {
    expect(CLASSIFICATION_JSON_SCHEMA.properties.category.enum).toEqual([...CATEGORIES]);
    expect(CLASSIFICATION_JSON_SCHEMA.properties.priority.enum).toEqual([...PRIORITIES]);
    expect(CLASSIFICATION_JSON_SCHEMA.properties.sentiment.enum).toEqual([...SENTIMENTS]);
  });

  it("JSON schema required keys match the Zod object keys", () => {
    const zodKeys = Object.keys(ClassificationSchema.shape).sort();
    const jsonRequired = [...CLASSIFICATION_JSON_SCHEMA.required].sort();
    expect(jsonRequired).toEqual(zodKeys);
  });

  it("accepts a well-formed classification", () => {
    const ok = ClassificationSchema.safeParse({
      category: "Billing",
      priority: "P1",
      sentiment: "Frustrated",
      confidence: 0.82,
      reasoning: "Duplicate charge mentioned.",
      draft_reply: "Sorry about that — we'll refund the duplicate charge today.",
    });
    expect(ok.success).toBe(true);
  });

  it("rejects an out-of-vocabulary category", () => {
    const bad = ClassificationSchema.safeParse({
      category: "Refunds", // not in CATEGORIES
      priority: "P1",
      sentiment: "Frustrated",
      confidence: 0.82,
      reasoning: "x",
      draft_reply: "y",
    });
    expect(bad.success).toBe(false);
  });
});
