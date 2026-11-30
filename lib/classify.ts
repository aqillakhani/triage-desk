/**
 * classify.ts: turn a normalized ticket into a validated classification.
 *
 * Guarantees:
 *  - structured output is parsed + Zod-validated;
 *  - transient API errors and malformed outputs are retried with backoff;
 *  - a per-ticket failure NEVER throws: it returns a safe `needs_review` default so one
 *    bad ticket can't kill a batch. A rejected API key (401/403) is not per-ticket, so it
 *    stops the batch and rethrows instead;
 *  - low-confidence results are flagged for human review;
 *  - every call records tokens / cost / latency / attempts.
 */
import pLimit from "p-limit";
import {
  ClassificationSchema,
  type Classification,
  type ClassifiedTicket,
  type NormalizedTicket,
} from "./schema";
import { callAnthropic, isAuthError, type ModelCaller } from "./anthropic";
import { costUsd } from "./cost";
import { withoutClauseDashes } from "./style";
import { withRetry, isRetryableError, OutputValidationError, type RetryOptions } from "./retry";

export const DEFAULT_MODEL = "claude-haiku-4-5";
export const DEFAULT_CONFIDENCE_THRESHOLD = 0.55;
export const DEFAULT_CONCURRENCY = 5;
export const CLASSIFY_MAX_TOKENS = 600;

export interface ClassifyOptions {
  /** Override the model caller (tests pass a mock). */
  call?: ModelCaller;
  model?: string;
  confidenceThreshold?: number;
  concurrency?: number;
  retries?: number;
  /** Injectable sleep for deterministic tests. */
  sleep?: RetryOptions["sleep"];
  onRetry?: RetryOptions["onRetry"];
}

export const SYSTEM_PROMPT = `You are an expert customer-support triage assistant.
For each ticket, decide the single best CATEGORY, the PRIORITY, and the customer's SENTIMENT,
then write a short, helpful first reply.

PRIORITY rubric (be strict):
- P0: production outage, data loss, security breach, or a total inability to use the product RIGHT NOW for many users.
- P1: a core workflow is broken with no workaround, or a single customer is fully blocked (e.g. locked out, double-charged).
- P2: degraded or annoying but the customer can still work; billing disputes that aren't blocking.
- P3: how-to questions, minor/cosmetic issues, feature requests, and general praise or feedback.

Rules:
- Choose exactly one category from the allowed set.
- Base sentiment on the customer's tone, not the severity.
- Set "confidence" honestly: low when the ticket is vague or could fit multiple categories.
- The draft reply must be empathetic and concrete, 2-4 sentences. NEVER invent specifics
  (refund amounts, dates, account details) you were not given; offer the next step instead.
- Write the reply the way a person on the support team would type it. Never join two parts of
  a sentence with a dash (em dash, en dash or a spaced hyphen); use a period or a comma instead.`;

/** A safe, conservative result used only when all retries fail, so one ticket never throws the batch. */
function safeDefault(reason: string): Classification {
  return {
    category: "Other",
    priority: "P2",
    sentiment: "Neutral",
    confidence: 0,
    reasoning: reason,
    draft_reply:
      "Thanks for reaching out. We've received your message and a support specialist will follow up shortly.",
  };
}

function buildUserPrompt(t: NormalizedTicket): string {
  const lines = [`Subject: ${t.subject}`];
  if (t.channel) lines.push(`Channel: ${t.channel}`);
  lines.push("", "Body:", t.body || "(no body provided)");
  return lines.join("\n");
}

/** Parse + validate the model's JSON; throw a retryable error on any mismatch. */
function parseAndValidate(text: string): Classification {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new OutputValidationError("Model output was not valid JSON.");
  }
  const parsed = ClassificationSchema.safeParse(json);
  if (!parsed.success) {
    throw new OutputValidationError(`Schema validation failed: ${parsed.error.message}`);
  }
  // Clamp confidence into [0,1] regardless of what the model said.
  const c = parsed.data;
  return {
    ...c,
    confidence: Math.min(1, Math.max(0, c.confidence)),
    reasoning: withoutClauseDashes(c.reasoning),
    draft_reply: withoutClauseDashes(c.draft_reply),
  };
}

/**
 * Classify one ticket. Resolves for every per-ticket failure (retries spent, malformed output)
 * with a needs_review default. A rejected key (401/403) rethrows: it is not a ticket problem.
 */
export async function classifyTicket(
  ticket: NormalizedTicket,
  opts: ClassifyOptions = {},
): Promise<ClassifiedTicket> {
  const call = opts.call ?? callAnthropic;
  const model = opts.model ?? DEFAULT_MODEL;
  const threshold = opts.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD;
  const t0 = performance.now();
  // withRetry only returns its attempt count on success, so record it as each attempt starts.
  let attempts = 0;

  try {
    const { value } = await withRetry(
      async (attempt) => {
        attempts = attempt;
        const r = await call({
          system: SYSTEM_PROMPT,
          user: buildUserPrompt(ticket),
          model,
          maxTokens: CLASSIFY_MAX_TOKENS,
        });
        const classification = parseAndValidate(r.text);
        return { classification, usage: r };
      },
      isRetryableError,
      { retries: opts.retries ?? 3, sleep: opts.sleep, onRetry: opts.onRetry },
    );

    const latencyMs = Math.round(performance.now() - t0);
    return {
      ticket,
      classification: value.classification,
      telemetry: {
        model: value.usage.model,
        inputTokens: value.usage.inputTokens,
        outputTokens: value.usage.outputTokens,
        costUsd: costUsd(value.usage.model, value.usage.inputTokens, value.usage.outputTokens),
        latencyMs,
        attempts,
      },
      needsReview: value.classification.confidence < threshold,
    };
  } catch (err) {
    if (isAuthError(err)) throw err;
    // Total failure after retries: degrade gracefully and flag for a human.
    const latencyMs = Math.round(performance.now() - t0);
    return {
      ticket,
      classification: safeDefault(
        `Automatic classification failed (${(err as Error).message}); flagged for human review.`,
      ),
      telemetry: {
        model,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        latencyMs,
        attempts,
      },
      needsReview: true,
    };
  }
}

/**
 * Classify many tickets with bounded concurrency. Once the API key is rejected, the batch
 * stops: no queued ticket makes a model call, and the returned promise rejects with that error.
 */
export async function classifyBatch(
  tickets: NormalizedTicket[],
  opts: ClassifyOptions = {},
): Promise<ClassifiedTicket[]> {
  const limit = pLimit(opts.concurrency ?? DEFAULT_CONCURRENCY);
  const call = opts.call ?? callAnthropic;
  let keyRejection: unknown = null;
  const guardedCall: ModelCaller = async (args) => {
    if (keyRejection) throw keyRejection;
    try {
      return await call(args);
    } catch (err) {
      if (isAuthError(err)) keyRejection = err;
      throw err;
    }
  };
  return Promise.all(
    tickets.map((t) => limit(() => classifyTicket(t, { ...opts, call: guardedCall }))),
  );
}
