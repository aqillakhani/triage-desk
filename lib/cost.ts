/**
 * cost.ts — token pricing so the dashboard can show real $ per run.
 * Prices are USD per 1,000,000 tokens (Anthropic public pricing, 2026).
 */
export interface ModelPricing {
  inputPerMTok: number;
  outputPerMTok: number;
}

export const PRICING: Record<string, ModelPricing> = {
  "claude-haiku-4-5": { inputPerMTok: 1.0, outputPerMTok: 5.0 },
  "claude-sonnet-4-6": { inputPerMTok: 3.0, outputPerMTok: 15.0 },
  "claude-opus-4-8": { inputPerMTok: 5.0, outputPerMTok: 25.0 },
};

/**
 * Compute the USD cost of a single call. Matches by prefix so dated model ids
 * (e.g. `claude-haiku-4-5-20251001`) resolve to their base price. Unknown models
 * cost 0 (and are surfaced as such) rather than throwing.
 */
export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const key = Object.keys(PRICING).find((k) => model.startsWith(k));
  const p = key ? PRICING[key] : { inputPerMTok: 0, outputPerMTok: 0 };
  return (inputTokens * p.inputPerMTok + outputTokens * p.outputPerMTok) / 1_000_000;
}

export function isKnownModel(model: string): boolean {
  return Object.keys(PRICING).some((k) => model.startsWith(k));
}
