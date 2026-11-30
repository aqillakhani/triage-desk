import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// The route's real classifyBatch runs against this stub instead of the Anthropic SDK.
const mocks = vi.hoisted(() => ({ callAnthropic: vi.fn() }));
vi.mock("@/lib/anthropic", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/anthropic")>()),
  callAnthropic: mocks.callAnthropic,
}));

import { POST } from "@/app/api/classify/route";

const ticket = {
  id: "T-1",
  subject: "Double charged",
  body: "I was charged twice for the Pro plan.",
  sourceRow: 2,
  createdAtValid: false,
  normalizations: [],
};

const goodClassification = {
  category: "Billing",
  priority: "P1",
  sentiment: "Frustrated",
  confidence: 0.9,
  reasoning: "Mentions a duplicate charge.",
  draft_reply: "Sorry about the duplicate charge. We will look into it today.",
};

function classifyRequest(): Request {
  return new Request("http://localhost/api/classify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ tickets: [ticket] }),
  });
}

describe("POST /api/classify", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mocks.callAnthropic.mockReset();
    vi.stubEnv("ANTHROPIC_API_KEY", "test-placeholder-key");
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("returns 503 with code ai_key_missing when no key is configured", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const res = await POST(classifyRequest());
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "ai_key_missing" });
    expect(mocks.callAnthropic).not.toHaveBeenCalled();
  });

  it("returns a 503 JSON error, never fake results, when Anthropic rejects the key", async () => {
    mocks.callAnthropic.mockRejectedValue(
      Object.assign(new Error("401 request_id req_abc123 invalid x-api-key"), { status: 401 }),
    );
    const res = await POST(classifyRequest());
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.code).toBe("ai_key_rejected");
    expect(body.error).toBe("The demo's AI key was rejected, so tickets cannot be classified right now.");
    expect(body.results).toBeUndefined();
    // The client-facing message must not leak the provider's request id or key details.
    expect(JSON.stringify(body)).not.toMatch(/req_abc123|x-api-key|401/);
  });

  it("returns classified results on the happy path", async () => {
    mocks.callAnthropic.mockResolvedValue({
      text: JSON.stringify(goodClassification),
      inputTokens: 100,
      outputTokens: 40,
      model: "claude-haiku-4-5",
    });
    const res = await POST(classifyRequest());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results).toHaveLength(1);
    expect(body.results[0].classification.category).toBe("Billing");
    expect(body.results[0].needsReview).toBe(false);
  });
});
