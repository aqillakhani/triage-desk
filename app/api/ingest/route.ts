import { NextResponse } from "next/server";
import { ingest } from "@/lib/ingest";
import { IngestRequestSchema } from "@/lib/schema";
import { MAX_TICKETS } from "@/lib/config";

// Ingestion uses node:crypto, so it must run on the Node.js runtime (not Edge).
export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = IngestRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request.", detail: parsed.error.issues },
      { status: 400 },
    );
  }

  const result = ingest(parsed.data.content, parsed.data.format ?? "auto");

  // Enforce the demo cap loudly — never silently truncate.
  if (result.tickets.length > MAX_TICKETS) {
    const total = result.tickets.length;
    result.tickets = result.tickets.slice(0, MAX_TICKETS);
    result.warnings = [
      ...result.warnings,
      `Capped to the first ${MAX_TICKETS} of ${total} tickets for this demo (raise MAX_TICKETS to process the full file).`,
    ];
  }

  return NextResponse.json(result);
}
