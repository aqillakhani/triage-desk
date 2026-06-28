/**
 * judge.ts — an LLM-as-judge that grades a drafted reply against the customer's message.
 *
 * Uses a stronger model (Sonnet) than the one that wrote the reply (Haiku), with a fixed
 * rubric and structured output, so the grade is reproducible and cheap to aggregate.
 */
import Anthropic from "@anthropic-ai/sdk";
import { getClient } from "../lib/anthropic";
import { costUsd } from "../lib/cost";

export const JUDGE_MODEL = "claude-sonnet-4-6";

export interface JudgeScores {
  helpfulness: number; // 1-5: concrete, moves toward resolution
  accuracy: number; // 1-5: invents no facts not in the ticket
  tone: number; // 1-5: empathetic, professional, matched to sentiment
  rationale: string;
}

export interface JudgeResult extends JudgeScores {
  /** mean of the three sub-scores, 1-5 */
  overall: number;
  costUsd: number;
}

const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    helpfulness: {
      type: "integer",
      description:
        "1-5. Does the reply give a concrete, correct next step that moves the customer toward resolution? 5 = clearly actionable, 1 = generic or unhelpful.",
    },
    accuracy: {
      type: "integer",
      description:
        "1-5. Does the reply avoid inventing specifics (refund amounts, dates, account details, promises) that were NOT in the ticket? 5 = invents nothing, 1 = fabricates facts.",
    },
    tone: {
      type: "integer",
      description:
        "1-5. Is the reply empathetic and professional, matched to the customer's emotional state? 5 = well-matched, 1 = tone-deaf.",
    },
    rationale: {
      type: "string",
      description: "One sentence (<=200 chars) explaining the scores.",
    },
  },
  required: ["helpfulness", "accuracy", "tone", "rationale"],
  additionalProperties: false,
} as const;

const SYSTEM = `You are a meticulous QA reviewer for a customer-support team.
You grade a DRAFTED first reply against the customer's original message using a strict rubric.
Be critical: reserve 5s for genuinely excellent replies. The single most important failure mode
is HALLUCINATION — penalize accuracy hard if the reply states specifics (amounts, dates, causes,
guarantees) that the ticket did not contain.`;

function clamp15(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return 1;
  return Math.min(5, Math.max(1, Math.round(v)));
}

export async function judgeReply(args: {
  subject: string;
  body: string;
  draftReply: string;
}): Promise<JudgeResult> {
  const client = getClient();
  const user = [
    "ORIGINAL TICKET",
    `Subject: ${args.subject}`,
    `Body: ${args.body || "(no body)"}`,
    "",
    "DRAFTED REPLY",
    args.draftReply,
    "",
    "Grade the drafted reply on helpfulness, accuracy (no hallucinations), and tone.",
  ].join("\n");

  const params = {
    model: JUDGE_MODEL,
    max_tokens: 400,
    system: SYSTEM,
    messages: [{ role: "user" as const, content: user }],
    output_config: { format: { type: "json_schema" as const, schema: JUDGE_SCHEMA } },
  };
  const resp = await client.messages.create(
    params as unknown as Anthropic.MessageCreateParamsNonStreaming,
  );
  const block = resp.content.find((b) => b.type === "text");
  const raw = block && "text" in block ? block.text : "{}";
  const parsed = JSON.parse(raw) as JudgeScores;

  const helpfulness = clamp15(parsed.helpfulness);
  const accuracy = clamp15(parsed.accuracy);
  const tone = clamp15(parsed.tone);
  const overall = (helpfulness + accuracy + tone) / 3;

  return {
    helpfulness,
    accuracy,
    tone,
    rationale: typeof parsed.rationale === "string" ? parsed.rationale : "",
    overall,
    costUsd: costUsd(resp.model, resp.usage.input_tokens, resp.usage.output_tokens),
  };
}
