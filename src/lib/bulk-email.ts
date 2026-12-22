export const BULK_EMAIL_ENDPOINT = "/api/admin/exhibitor-emails";
export type BulkEmailInput = { requestId: string; ids: string[] };
export type BulkEmailResult = { invited: number; reminded: number; skipped: string[]; failed: string[] };
export type BulkEmailReceipt =
  | { status: "complete"; result: BulkEmailResult }
  | { status: "processing" | "uncertain" };

export function parseBulkEmailInput(value: unknown): BulkEmailInput | null {
  if (!value || typeof value !== "object") return null;
  const { requestId, ids } = value as Partial<BulkEmailInput>;
  if (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return null;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 100 ||
      !ids.every(id => typeof id === "string" && /^[0-9a-f]{24}$/i.test(id))) return null;
  return { requestId: requestId.toLowerCase(), ids: [...new Set(ids.map(id => id.toLowerCase()))].sort() };
}

export function bulkEmailMessage(result: BulkEmailResult) {
  const message = `${result.invited} invitation(s) and ${result.reminded} login reminder(s) queued. Check Communications for delivery status.`;
  const problems = [result.skipped.length ? `Skipped (${result.skipped.length}): ${result.skipped.join(", ")}` : "",
    result.failed.length ? `Failed (${result.failed.length}): ${result.failed.join(", ")}` : ""].filter(Boolean).join(". ");
  return problems ? { ok: false, error: `${message} ${problems}` } : { ok: true, message };
}
