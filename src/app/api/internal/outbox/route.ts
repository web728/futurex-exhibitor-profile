import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { connectDb } from "@/server/db";
import { processOutbox } from "@/server/messaging/outbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store, max-age=0" };
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: "Unavailable" }, { status: 503, headers });
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  try {
    await connectDb();
    const result = await processOutbox({ limit: 25, budgetMs: 30_000 });
    console.info("[outbox] scheduled summary", result);
    return NextResponse.json(result, { headers });
  } catch (error) {
    console.error("[outbox] scheduled processing failed", { errorType: error instanceof Error ? error.name : "UnknownError" });
    return NextResponse.json({ error: "Queue processing failed" }, { status: 503, headers });
  }
}
