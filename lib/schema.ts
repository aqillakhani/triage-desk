/**
 * schema.ts — the single source of truth for the domain model.
 *
 * Two parallel representations of the classification contract live here on purpose:
 *   1. `ClassificationSchema` (Zod)            — validates the model's output on our side.
 *   2. `CLASSIFICATION_JSON_SCHEMA` (raw JSON)  — constrains the model's output via the API
 *                                                 (`output_config.format`), which guarantees
 *                                                 valid JSON before it ever reaches us.
 * A unit test asserts the two never drift (same enums, same required keys).
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Enumerations — the controlled vocabulary the LLM must classify into.
// ---------------------------------------------------------------------------
export const CATEGORIES = [
  "Billing",
  "Bug",
  "How-To",
  "Account/Access",
  "Feature-Request",
  "Outage",
  "Other",
] as const;

/** P0 = production-down / urgent, P3 = trivial. */
export const PRIORITIES = ["P0", "P1", "P2", "P3"] as const;

export const SENTIMENTS = ["Angry", "Frustrated", "Neutral", "Happy"] as const;

export type Category = (typeof CATEGORIES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type Sentiment = (typeof SENTIMENTS)[number];

export const CategorySchema = z.enum(CATEGORIES);
export const PrioritySchema = z.enum(PRIORITIES);
export const SentimentSchema = z.enum(SENTIMENTS);

// ---------------------------------------------------------------------------
// Classification — what the LLM returns for a single ticket.
// ---------------------------------------------------------------------------
export const ClassificationSchema = z.object({
  category: CategorySchema,
  priority: PrioritySchema,
  sentiment: SentimentSchema,
  /** 0..1 — the model's self-reported confidence; drives the "needs review" flag. */
  confidence: z.number(),
  /** <= ~200 chars explaining the call, so a human reviewer is fast. */
  reasoning: z.string(),
  /** A short, ready-to-send first reply to the customer. */
  draft_reply: z.string(),
});
export type Classification = z.infer<typeof ClassificationSchema>;

/**
 * Raw JSON Schema handed to the Anthropic API via `output_config.format`.
 * NOTE: structured outputs do not support numeric bounds (min/max), so `confidence`
 * carries no range here — we clamp/validate it with Zod after the call instead.
 * Kept beside the Zod schema so drift is obvious; `schema.test.ts` enforces parity.
 */
export const CLASSIFICATION_JSON_SCHEMA = {
  type: "object",
  properties: {
    category: {
      type: "string",
      enum: [...CATEGORIES],
      description: "The single best category for this support ticket.",
    },
    priority: {
      type: "string",
      enum: [...PRIORITIES],
      description:
        "Urgency. P0 = production outage or data loss for the customer right now; " +
        "P1 = broken core workflow, no workaround; P2 = degraded but workable; P3 = minor/cosmetic/how-to.",
    },
    sentiment: {
      type: "string",
      enum: [...SENTIMENTS],
      description: "The customer's emotional tone in the message.",
    },
    confidence: {
      type: "number",
      description: "Your confidence in the category+priority, from 0.0 (guess) to 1.0 (certain).",
    },
    reasoning: {
      type: "string",
      description: "One sentence (<=200 chars) justifying the category and priority.",
    },
    draft_reply: {
      type: "string",
      description:
        "A concise, empathetic first reply to the customer (2-4 sentences). " +
        "Acknowledge the issue, give a concrete next step, never invent specifics you weren't told.",
    },
  },
  required: ["category", "priority", "sentiment", "confidence", "reasoning", "draft_reply"],
  additionalProperties: false,
} as const;

// ---------------------------------------------------------------------------
// Ingestion model — what comes out of the messy-data pipeline.
// ---------------------------------------------------------------------------

/** A ticket that survived ingestion and is ready to classify. */
export interface NormalizedTicket {
  /** Original id if present, otherwise a deterministic `gen_*` hash of the content. */
  id: string;
  subject: string;
  body: string;
  customer?: string;
  /** ISO-8601 if we could parse the source date, otherwise the original string. */
  createdAt?: string;
  createdAtValid: boolean;
  channel?: string;
  /** 1-based row number in the source file (header = row 1). */
  sourceRow: number;
  /** Human-readable notes about what we cleaned, e.g. "stripped HTML", "generated id". */
  normalizations: string[];
}

/** A row we refused to classify, with the reason — surfaced in the UI, never thrown. */
export interface QuarantinedRow {
  sourceRow: number;
  reason: QuarantineReason;
  detail: string;
  /** The raw row as parsed (object for CSV/JSON rows, string for unparseable lines). */
  raw: unknown;
}

export type QuarantineReason =
  | "empty_row"
  | "no_content"
  | "duplicate"
  | "malformed_row"
  | "parse_error";

export interface IngestStats {
  totalRows: number;
  accepted: number;
  quarantined: number;
  duplicatesRemoved: number;
  htmlStripped: number;
  truncated: number;
  idsGenerated: number;
  datesUnparseable: number;
}

export interface IngestResult {
  tickets: NormalizedTicket[];
  quarantined: QuarantinedRow[];
  stats: IngestStats;
  /** Non-fatal parser notices (e.g. delimiter guesses, field-count mismatches). */
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Telemetry + classified output — produced by the LLM layer (Phase 2).
// ---------------------------------------------------------------------------
export interface CallTelemetry {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  /** How many API attempts it took (1 = first try). */
  attempts: number;
}

export interface ClassifiedTicket {
  ticket: NormalizedTicket;
  classification: Classification;
  telemetry: CallTelemetry;
  /** True when confidence < threshold or we fell back to a safe default. */
  needsReview: boolean;
}

// ---------------------------------------------------------------------------
// API request validation — never trust an inbound request body.
// ---------------------------------------------------------------------------
export const NormalizedTicketSchema = z.object({
  id: z.string(),
  subject: z.string(),
  body: z.string(),
  customer: z.string().optional(),
  createdAt: z.string().optional(),
  createdAtValid: z.boolean(),
  channel: z.string().optional(),
  sourceRow: z.number(),
  normalizations: z.array(z.string()),
});

export const IngestRequestSchema = z.object({
  content: z.string().min(1).max(2_000_000), // ~2MB upload cap
  format: z.enum(["csv", "json", "auto"]).optional(),
});

export const ClassifyRequestSchema = z.object({
  tickets: z.array(NormalizedTicketSchema).min(1).max(25),
  model: z.string().optional(),
});
