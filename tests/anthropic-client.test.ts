import { afterEach, describe, expect, it, vi } from "vitest";

describe("getClient", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("turns off the SDK's own retries so withRetry is the only retry layer", async () => {
    // A placeholder value: the client is only constructed, never used to call the API.
    vi.stubEnv("ANTHROPIC_API_KEY", "test-placeholder");
    const { getClient } = await import("../lib/anthropic");
    // Two retry layers would multiply requests (3 x 3 = 9 on a 429) and make the
    // per-ticket "attempts" telemetry undercount what was really sent.
    expect(getClient().maxRetries).toBe(0);
  });
});
