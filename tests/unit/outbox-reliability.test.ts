import { afterEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";

const db = vi.hoisted(() => ({ claim: vi.fn(), update: vi.fn(), token: vi.fn(), user: vi.fn(), recovery: vi.fn() }));
vi.mock("@/server/models", () => ({
  Outbox: { findOneAndUpdate: db.claim, updateOne: db.update },
  AuthToken: { exists: db.token },
  User: { exists: db.user },
  Visitor: { exists: vi.fn() },
}));

vi.mock("@/server/services/file-recovery", () => ({ recoveryRequestStillNeeded: db.recovery }));
import { processOutbox } from "@/server/messaging/outbox";
import type { EmailAdapter, WhatsAppAdapter } from "@/server/messaging/adapters";

function message(template: string, channel: "email" | "whatsapp" = "email") {
  return {
    _id: new Types.ObjectId(), userId: new Types.ObjectId(), channel, template,
    to: channel === "email" ? "test@example.test" : "+919000000000",
    idempotencyKey: template === "reset" ? "reset:" + "a".repeat(64) : "bulk-1",
    text: "test", subject: "test", html: "", attempts: 1, lockedUntil: new Date(),
  };
}

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe("outbox dispatch regression", () => {
  it("claims a valid password reset first and only marks provider-accepted mail sent", async () => {
    const reset = message("reset");
    db.claim.mockReturnValue({ lean: async () => reset });
    db.token.mockResolvedValue(true);
    db.user.mockResolvedValue(true);
    const send = vi.fn<EmailAdapter["send"]>().mockResolvedValue({ status: "sent", provider: "test", providerMessageId: "accepted-1" });
    const result = await processOutbox({ email: { name: "test", send }, limit: 1 });
    expect(db.claim).toHaveBeenCalledWith(expect.objectContaining({ template: "reset", channel: "email", $or: expect.any(Array) }), expect.anything(), expect.anything());
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: reset.idempotencyKey }));
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ _id: reset._id, status: "processing" }), expect.objectContaining({ $set: expect.objectContaining({ status: "sent", providerMessageId: "accepted-1" }) }));
    expect(result).toMatchObject({ processed: 1, sent: 1, retrying: 0 });
  });

  it("falls back to the ordinary queue and preserves backoff after SMTP failure", async () => {
    const bulk = message("announcement");
    db.claim.mockReturnValueOnce({ lean: async () => null }).mockReturnValueOnce({ lean: async () => bulk });
    const send = vi.fn<EmailAdapter["send"]>().mockRejectedValue(new Error("SMTP temporary failure"));
    const result = await processOutbox({ email: { name: "test", send }, limit: 1 });
    expect(db.claim.mock.calls[1][0]).not.toHaveProperty("template");
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ _id: bulk._id }), expect.objectContaining({ $set: expect.objectContaining({ status: "pending", nextAttemptAt: expect.any(Date), lockedUntil: null }) }));
    expect(result).toMatchObject({ processed: 1, sent: 0, retrying: 1 });
  });

  it("skips stale recovery emails before calling the SMTP provider", async () => {
    const recovery = message("file-recovery");
    db.claim.mockReturnValueOnce({ lean: async () => null }).mockReturnValueOnce({ lean: async () => recovery });
    db.recovery.mockResolvedValue(false);
    const send = vi.fn<EmailAdapter["send"]>();
    const result = await processOutbox({ email: { name: "test", send }, limit: 1 });
    expect(send).not.toHaveBeenCalled();
    expect(result).toMatchObject({ processed: 1, skipped: 1, sent: 0 });
    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({ _id: recovery._id }), expect.objectContaining({ $set: expect.objectContaining({ status: "skipped" }) }));
  });

  it("does not let a broken SMTP configuration block WhatsApp status processing", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "unconfigured");
    db.claim.mockReturnValueOnce({ lean: async () => null }).mockReturnValueOnce({ lean: async () => message("announcement", "whatsapp") });
    const send = vi.fn<WhatsAppAdapter["send"]>().mockResolvedValue({ status: "skipped", provider: "disabled", reason: "disabled" });
    const result = await processOutbox({ whatsapp: { name: "disabled", send }, limit: 1 });
    expect(result).toMatchObject({ processed: 1, skipped: 1, sent: 0 });
    expect(send).toHaveBeenCalledOnce();
  });
});
