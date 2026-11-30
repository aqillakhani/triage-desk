/**
 * anthropic.ts — the single place that talks to the Claude API.
 *
 * Structured output is enforced server-side via `output_config.format` (a JSON Schema),
 * so the first text block of the response is guaranteed valid JSON. We still validate
 * it with Zod in classify.ts (defense in depth + the `needs_review` fallback).
 */
import Anthropic from "@anthropic-ai/sdk";
import { CLASSIFICATION_JSON_SCHEMA } from "./schema";

/** What the classifier needs back from any model call (real or mocked). */
export interface ModelResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface ModelCallArgs {
  system: string;
  user: string;
  model: string;
  maxTokens: number;
}

/** Injectable seam: classify.ts depends on this type, not on the SDK directly. */
export type ModelCaller = (args: ModelCallArgs) => Promise<ModelResult>;

let client: Anthropic | null = null;

export function getClient(): Anthropic {
  if (client) return client;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local (local) or the Vercel project env (prod).",
    );
  }
  // maxRetries: 0 leaves retrying to withRetry (lib/retry.ts). With the SDK's default of 2
  // on top, one ticket could send 9 requests on a 429 while telemetry reported 3 attempts.
  client = new Anthropic({ apiKey, maxRetries: 0 });
  return client;
}

/** A rejected key (401) or a key without permission (403). Every later call fails the same way. */
export function isAuthError(err: unknown): boolean {
  const status = (err as { status?: number } | null)?.status;
  return status === 401 || status === 403;
}

/**
 * Real Claude call with structured output. The SDK's `MessageCreateParams` type in this
 * version doesn't yet surface `output_config`, so we attach it via a typed extension.
 */
export const callAnthropic: ModelCaller = async ({ system, user, model, maxTokens }) => {
  const c = getClient();
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user" as const, content: user }],
    output_config: {
      format: { type: "json_schema" as const, schema: CLASSIFICATION_JSON_SCHEMA },
    },
  };
  // `output_config` is a current API field not yet in the SDK's param typings.
  const resp = await c.messages.create(params as unknown as Anthropic.MessageCreateParamsNonStreaming);

  const text = resp.content.find((b) => b.type === "text");
  return {
    text: text && "text" in text ? text.text : "",
    inputTokens: resp.usage.input_tokens,
    outputTokens: resp.usage.output_tokens,
    model: resp.model,
  };
};
