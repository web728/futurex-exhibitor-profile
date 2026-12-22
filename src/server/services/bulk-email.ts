import "server-only";
import { BulkEmailBatch } from "@/server/models";
import { assertAdmin, type Actor } from "@/server/actor";
import { badRequest, conflict } from "@/server/errors";
import { sha256Hex } from "@/server/security/crypto";
import { resendExhibitorEmails } from "./accounts";
import { parseBulkEmailInput, type BulkEmailReceipt } from "@/lib/bulk-email";

function duplicateKey(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && error.code === 11000;
}

/** Process one explicitly confirmed batch at most once, even when a response is
 * lost or a server restarts. An interrupted/partial batch is never auto-replayed. */
export async function submitBulkEmail(actor: Actor, raw: unknown): Promise<BulkEmailReceipt> {
  assertAdmin(actor);
  const input = parseBulkEmailInput(raw);
  if (!input) throw badRequest("Select 1–100 valid exhibitors and provide a valid request ID.");
  const key = sha256Hex(`bulk-email-v1:${actor.eventId}:${actor.userId}:${input.requestId}`);
  const fingerprint = sha256Hex(input.ids.join(","));
  try {
    await BulkEmailBatch.create({ _id: key, fingerprint, status: "processing" });
  } catch (error) {
    if (!duplicateKey(error)) throw error;
    const existing = await BulkEmailBatch.findById(key).lean();
    if (!existing || existing.fingerprint !== fingerprint) throw conflict("This request ID belongs to a different selection. No new emails were queued.");
    if (existing.status === "complete" && existing.result) return { status: "complete", result: existing.result };
    if (existing.status === "uncertain" || Date.now() - existing.createdAt.getTime() > 5 * 60_000) {
      return { status: "uncertain" };
    }
    return { status: "processing" };
  }
  try {
    const result = await resendExhibitorEmails(actor, input.ids);
    await BulkEmailBatch.updateOne({ _id: key }, { $set: { status: "complete", result } });
    return { status: "complete", result };
  } catch (error) {
    // Existing queue entries may already be present. Do not replay this request.
    console.error("[bulk-email] batch interrupted", { errorType: error instanceof Error ? error.name : "UnknownError" });
    await BulkEmailBatch.updateOne({ _id: key }, { $set: { status: "uncertain" } }).catch(() => undefined);
    return { status: "uncertain" };
  }
}
