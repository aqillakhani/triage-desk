/**
 * retry.ts — exponential-backoff retry with an injectable sleep (so tests run instantly).
 * Returns the value AND the attempt count, which the UI surfaces as telemetry.
 */
export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Injectable for tests; defaults to a real setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (attempt: number, err: unknown) => void;
}

export interface RetryResult<T> {
  value: T;
  attempts: number;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Errors worth retrying: transient HTTP (429/5xx), connection blips, and our own
 *  output-validation failures (a re-ask often fixes a malformed structured output). */
export function isRetryableError(err: unknown): boolean {
  if (err instanceof OutputValidationError) return true;
  const status = (err as { status?: number })?.status;
  if (typeof status === "number") {
    return status === 408 || status === 409 || status === 429 || status >= 500;
  }
  const name = (err as { name?: string })?.name ?? "";
  return /connection|timeout|socket|network|ECONN|ETIMEDOUT/i.test(name);
}

/** Thrown when the model's output can't be parsed/validated against the schema. */
export class OutputValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutputValidationError";
  }
}

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  isRetryable: (err: unknown) => boolean = isRetryableError,
  opts: RetryOptions = {},
): Promise<RetryResult<T>> {
  const retries = opts.retries ?? 3;
  const base = opts.baseDelayMs ?? 300;
  const max = opts.maxDelayMs ?? 8000;
  const sleep = opts.sleep ?? defaultSleep;

  let lastErr: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const value = await fn(attempt);
      return { value, attempts: attempt };
    } catch (err) {
      lastErr = err;
      if (attempt >= retries || !isRetryable(err)) break;
      opts.onRetry?.(attempt, err);
      const delay = Math.min(max, base * 2 ** (attempt - 1));
      await sleep(delay);
    }
  }
  throw lastErr;
}
