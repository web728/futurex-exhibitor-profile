import { Types } from "mongoose";
import { Outbox, type OutboxDoc } from "@/server/models";
import { emailAdapterFromEnv, whatsappAdapterFromEnv, type EmailAdapter, type WhatsAppAdapter } from "./adapters";

export interface EnqueueInput {
  channel: "email" | "whatsapp";
  to: string;
  subject?: string;
  text: string;
  html?: string;
  category?: "transactional" | "marketing";
  template: string;
  idempotencyKey: string;
  eventId?: string | Types.ObjectId | null;
  companyId?: string | Types.ObjectId | null;
  userId?: string | Types.ObjectId | null;
  announcementId?: string | Types.ObjectId | null;
}

const toOid = (v: string | Types.ObjectId | null | undefined) => (v ? new Types.ObjectId(String(v)) : null);

/** Insert once per idempotency key; a repeated enqueue is a no-op. Returns true when newly queued. */
export async function enqueue(input: EnqueueInput): Promise<boolean> {
  const res = await Outbox.updateOne(
    { idempotencyKey: input.idempotencyKey },
    {
      $setOnInsert: {
        channel: input.channel,
        to: input.to,
        subject: input.subject ?? "",
        text: input.text,
        html: input.html ?? "",
        category: input.category ?? "transactional",
        template: input.template,
        idempotencyKey: input.idempotencyKey,
        status: "pending",
        attempts: 0,
        nextAttemptAt: new Date(),
        eventId: toOid(input.eventId),
        companyId: toOid(input.companyId),
        userId: toOid(input.userId),
        announcementId: toOid(input.announcementId),
      },
    },
    { upsert: true },
  );
  return res.upsertedCount === 1;
}

const MAX_ATTEMPTS = 5;
const LOCK_MS = 2 * 60 * 1000;

function backoffMs(attempt: number) {
  return Math.min(60 * 60 * 1000, 30_000 * 2 ** (attempt - 1));
}

export interface ProcessResult {
  processed: number;
  sent: number;
  simulated: number;
  skipped: number;
  failed: number;
  retrying: number;
}

/**
 * Claim and deliver due messages. Each message is claimed atomically so concurrent workers never
 * double-send. Status is only set to `sent` when a real provider accepted the message.
 */
export async function processOutbox(
  opts: { limit?: number; email?: EmailAdapter; whatsapp?: WhatsAppAdapter } = {},
): Promise<ProcessResult> {
  const email = opts.email ?? emailAdapterFromEnv();
  const whatsapp = opts.whatsapp ?? whatsappAdapterFromEnv();
  const limit = opts.limit ?? 50;
  const result: ProcessResult = { processed: 0, sent: 0, simulated: 0, skipped: 0, failed: 0, retrying: 0 };

  for (let i = 0; i < limit; i++) {
    const now = new Date();
    const msg = await Outbox.findOneAndUpdate(
      {
        $or: [
          { status: "pending", nextAttemptAt: { $lte: now } },
          { status: "processing", lockedUntil: { $lte: now } }, // recover crashed workers
        ],
      },
      { $set: { status: "processing", lockedUntil: new Date(now.getTime() + LOCK_MS) }, $inc: { attempts: 1 } },
      { sort: { nextAttemptAt: 1 }, returnDocument: "after", lean: true },
    ).lean<OutboxDoc>();
    if (!msg) break;
    result.processed++;
    try {
      const r =
        msg.channel === "email"
          ? await email.send({ to: msg.to, subject: msg.subject, text: msg.text, html: msg.html, idempotencyKey: msg.idempotencyKey })
          : await whatsapp.send({ to: msg.to, text: msg.text, idempotencyKey: msg.idempotencyKey });
      if (r.status === "skipped") {
        await Outbox.updateOne({ _id: msg._id }, { $set: { status: "skipped", provider: r.provider, lastError: r.reason, lockedUntil: null } });
        result.skipped++;
      } else {
        await Outbox.updateOne(
          { _id: msg._id },
          { $set: { status: r.status, provider: r.provider, providerMessageId: r.providerMessageId, deliveredAt: new Date(), lastError: "", lockedUntil: null } },
        );
        if (r.status === "sent") result.sent++;
        else result.simulated++;
      }    
} catch (err) {
  const error = err as {
    message?: string;
    code?: number | string;
    response?: {
      statusCode?: number;
      body?: {
        errors?: Array<{
          message?: string;
          field?: string;
        }>;
      };
    };
  };

  const providerErrors = error.response?.body?.errors;

  const message = (
    providerErrors?.map((e) => e.message).filter(Boolean).join("; ") ||
    error.message ||
    "delivery error"
  ).slice(0, 500);

  console.error("[outbox] Delivery failed", {
    channel: msg.channel,
    messageId: String(msg._id),
    attempt: msg.attempts,
    code: error.code,
    statusCode: error.response?.statusCode,
    error: message,
  });

      if (msg.attempts >= MAX_ATTEMPTS) {
        await Outbox.updateOne({ _id: msg._id }, { $set: { status: "failed", lastError: message, lockedUntil: null } });
        result.failed++;
      } else {
        await Outbox.updateOne(
          { _id: msg._id },
          { $set: { status: "pending", lastError: message, lockedUntil: null, nextAttemptAt: new Date(Date.now() + backoffMs(msg.attempts)) } },
        );
        result.retrying++;
      }
    }
  }
  return result;
}

/** Admin retry of failed/skipped messages. */
export async function retryOutboxMessage(id: string): Promise<boolean> {
  const r = await Outbox.updateOne(
    { _id: new Types.ObjectId(id), status: { $in: ["failed", "skipped"] } },
    { $set: { status: "pending", nextAttemptAt: new Date(), attempts: 0, lastError: "" } },
  );
  return r.modifiedCount === 1;
}

/**
 * Process the queue after the current response is sent (Next.js `after`). Outside a request scope
 * (scripts/tests) or when OUTBOX_INLINE=false this does nothing; the worker script handles delivery.
 */
export async function kickOutbox() {
  if (process.env.OUTBOX_INLINE === "false") return;
  try {
    const { after } = await import("next/server");
    after(async () => {
      try {
        await processOutbox({ limit: 25 });
      } catch (err) {
        console.error("[outbox] inline processing failed", err instanceof Error ? err.message : "");
      }
    });
  } catch {
    // not in a request scope
  }
}
