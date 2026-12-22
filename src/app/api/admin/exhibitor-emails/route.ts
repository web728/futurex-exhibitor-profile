import { NextResponse } from "next/server";
import { routeHandler } from "@/server/route";
import { assertAdmin } from "@/server/actor";
import { badRequest } from "@/server/errors";
import { startBackgroundOutbox } from "@/server/messaging/background";
import { submitBulkEmail } from "@/server/services/bulk-email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = routeHandler(async (request, actor) => {
  assertAdmin(actor);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw badRequest("JSON required.");
  const body = await request.text();
  if (body.length > 10_000) throw badRequest("Request is too large.");
  let data: unknown;
  try { data = JSON.parse(body); } catch { throw badRequest("Invalid JSON request."); }
  // Opt-in durable worker also starts lazily on hosts that skip startup instrumentation.
  startBackgroundOutbox();
  const receipt = await submitBulkEmail(actor, data);
  return NextResponse.json(receipt, { status: receipt.status === "processing" ? 202 : 200, headers: { "Cache-Control": "private, no-store" } });
}, { sameOrigin: true });
