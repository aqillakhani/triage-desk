import { describe, it, expect, vi } from "vitest";
import { withRetry, isRetryableError, OutputValidationError } from "@/lib/retry";

const noSleep = async () => {};

describe("isRetryableError", () => {
  it("retries 429 and 5xx, not 400/401", () => {
    expect(isRetryableError({ status: 429 })).toBe(true);
    expect(isRetryableError({ status: 503 })).toBe(true);
    expect(isRetryableError({ status: 400 })).toBe(false);
    expect(isRetryableError({ status: 401 })).toBe(false);
  });

  it("retries output-validation failures", () => {
    expect(isRetryableError(new OutputValidationError("bad"))).toBe(true);
  });

  it("retries connection-ish errors by name", () => {
    expect(isRetryableError({ name: "ECONNRESET" })).toBe(true);
  });
});

describe("withRetry", () => {
  it("succeeds on the first attempt", async () => {
    const fn = vi.fn(async () => "ok");
    const r = await withRetry(fn, isRetryableError, { sleep: noSleep });
    expect(r.value).toBe("ok");
    expect(r.attempts).toBe(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries a transient error then succeeds", async () => {
    let n = 0;
    const fn = vi.fn(async () => {
      n++;
      if (n < 3) throw { status: 503 };
      return "recovered";
    });
    const r = await withRetry(fn, isRetryableError, { retries: 3, sleep: noSleep });
    expect(r.value).toBe("recovered");
    expect(r.attempts).toBe(3);
  });

  it("gives up after the retry budget and throws the last error", async () => {
    const fn = vi.fn(async () => {
      throw { status: 500, message: "boom" };
    });
    await expect(withRetry(fn, isRetryableError, { retries: 3, sleep: noSleep })).rejects.toMatchObject({
      status: 500,
    });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not retry a non-retryable error", async () => {
    const fn = vi.fn(async () => {
      throw { status: 400 };
    });
    await expect(withRetry(fn, isRetryableError, { retries: 3, sleep: noSleep })).rejects.toMatchObject({
      status: 400,
    });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
