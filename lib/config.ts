/** Tunable limits shared by the API routes and the UI. */

/** Demo cap: process at most this many tickets per upload so a run stays a few cents. */
export const MAX_TICKETS = 50;

/** Tickets per /api/classify request — small enough to stay well under the function timeout. */
export const CHUNK_SIZE = 8;

/** Concurrent in-flight model calls per chunk. */
export const CLASSIFY_CONCURRENCY = 5;

/** The bulk classification model. */
export const CLASSIFY_MODEL = "claude-haiku-4-5";

/** Below this confidence a ticket is flagged for human review. */
export const CONFIDENCE_THRESHOLD = 0.55;
