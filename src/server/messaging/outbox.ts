
import { Types } from "mongoose";
import { isBackgroundOutboxRunning, startBackgroundOutbox } from "./background";
import { AuthToken, Outbox, User, Visitor, type OutboxDoc } from "@/server/models";
import {
  emailAdapterFromEnv,
  whatsappAdapterFromEnv,
  type EmailAdapter,
  type WhatsAppAdapter,
} from "./adapters";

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
  documentKind?: "possession" | "bonafide";
  documentIssuedAt?: Date;
}

const toOid = (
  v: string | Types.ObjectId | null | undefined,
) => (v ? new Types.ObjectId(String(v)) : null);

/**
 * Insert once per idempotency key.
 * A repeated enqueue is a no-op.
 * Returns true when newly queued.
 */
export async function enqueue(
  input: EnqueueInput,
): Promise<boolean> {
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
        documentKind: input.documentKind ?? null,
        documentIssuedAt: input.documentIssuedAt ?? null,
      },
    },
    { upsert: true },
  );

  return res.upsertedCount === 1;
}

const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;

// The idempotency key contains a token hash, never the raw link.
async function unusableAuthLink(
  msg: OutboxDoc,
): Promise<boolean> {
  if (msg.template === "visitor-external-access") {
    const match = /^visitor-external-access:([a-f0-9]{24}):([a-f0-9]{64})$/i.exec(msg.idempotencyKey);
    if (!match || !msg.eventId) return true;
    return !(await Visitor.exists({ _id: match[1], eventId: msg.eventId, email: msg.to, source: "warpbay", status: "approved", accessHash: match[2] }));
  }
  if (
    msg.template !== "invite" &&
    msg.template !== "reset"
  ) {
    return false;
  }

  const prefix = `${msg.template}:`;
  const tokenHash = msg.idempotencyKey.slice(prefix.length);

  if (
    !msg.userId ||
    !msg.idempotencyKey.startsWith(prefix) ||
    !/^[a-f0-9]{64}$/i.test(tokenHash)
  ) {
    return true;
  }

  const [token, user] = await Promise.all([
    AuthToken.exists({
      userId: msg.userId,
      type: msg.template,
      tokenHash,
      usedAt: null,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }),

    User.exists({
      _id: msg.userId,
      email: msg.to,
      status:
        msg.template === "reset"
          ? "active"
          : { $in: ["active", "invited"] },
    }),
  ]);

  return !token || !user;
}

function backoffMs(attempt: number) {
  return Math.min(
    60 * 60 * 1000,
    30_000 * 2 ** (attempt - 1),
  );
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
 * Claim and deliver due messages with atomic leases.
 *
 * SMTP cannot guarantee exactly-once delivery if the process
 * crashes after provider acceptance but before persistence.
 *
 * Status is only set to `sent` when a real provider
 * accepted the message.
 */
export async function processOutbox(
  opts: {
    limit?: number;
    email?: EmailAdapter;
    whatsapp?: WhatsAppAdapter;
    budgetMs?: number;
    reuseSmtpConnection?: boolean;
  } = {},
): Promise<ProcessResult> {
  // Initialize only when a message of this channel is claimed. A bad SMTP
  // configuration must not prevent unrelated channels from processing.
  let email = opts.email;
  let whatsapp = opts.whatsapp;

  const limit = opts.limit ?? 50;
  const deadline =
    Date.now() + (opts.budgetMs ?? Infinity);

  const result: ProcessResult = {
    processed: 0,
    sent: 0,
    simulated: 0,
    skipped: 0,
    failed: 0,
    retrying: 0,
  };

  try {
    for (
      let i = 0;
      i < limit && Date.now() < deadline;
      i++
    ) {
      const now = new Date();

      const due = {
          $or: [
            {
              status: "pending" as const,
              nextAttemptAt: { $lte: now },
            },
            {
              status: "processing" as const,
              lockedUntil: { $lte: now },
            },
          ],
        };
      const claimMessage = (urgent: boolean) => Outbox.findOneAndUpdate(
        urgent ? { ...due, channel: "email" as const, template: "reset" } : due,
        {
          $set: {
            status: "processing",
            lockedUntil: new Date(
              now.getTime() + LOCK_MS,
            ),
          },
          $inc: { attempts: 1 },
        },
        {
          sort: { nextAttemptAt: 1 },
          returnDocument: "after",
          lean: true,
        },
      ).lean<OutboxDoc>();

      // Password reset links are time-sensitive. Every fifth claim remains FIFO
      // to avoid starving ordinary notifications or bulk invitations.
      const msg = ((i % 5 !== 4) ? await claimMessage(true) : null) ?? await claimMessage(false);
      if (!msg) break;

      result.processed++;

      // A worker whose lease was reclaimed must not
      // overwrite the new owner's result.
      const claim = {
        _id: msg._id,
        status: "processing" as const,
        attempts: msg.attempts,
        lockedUntil: msg.lockedUntil,
      };

      try {
        if (await unusableAuthLink(msg)) {
          await Outbox.updateOne(claim, {
            $set: {
              status: "failed",
              lastError:
                msg.template === "visitor-external-access" ? "Visitor access was revoked or replaced. Queue fresh access from the verified roster." : "Account link expired, used or replaced. Request a fresh invitation or password reset.",
              lockedUntil: null,
            },
          });

          result.failed++;
          continue;
        }

        if (msg.attempts > MAX_ATTEMPTS) {
          await Outbox.updateOne(claim, {
            $set: {
              status: "failed",
              lastError:
                "Previous delivery attempts did not finish. Review before retrying.",
              lockedUntil: null,
            },
          });

          result.failed++;
          continue;
        }

        if (msg.template === "file-recovery" && !(await (await import("@/server/services/file-recovery")).recoveryRequestStillNeeded(msg))) {
          await Outbox.updateOne(claim, { $set: { status: "skipped", lastError: "Missing file request is no longer current. Run Missing Files Recovery again if needed.", lockedUntil: null } });
          result.skipped++;
          continue;
        }

        const r =
          msg.channel === "email"
            ? await (email ??= emailAdapterFromEnv(process.env, opts.reuseSmtpConnection === true)).send({
                to: msg.to,
                subject: msg.subject,
                text: msg.text,
                html: msg.html,
                attachments: msg.documentKind
                  ? await (await import("@/server/services/official-documents")).documentEmailAttachment(msg)
                  : undefined,
                idempotencyKey: msg.idempotencyKey,
              })
            : await (whatsapp ??= whatsappAdapterFromEnv()).send({
                to: msg.to,
                text: msg.text,
                idempotencyKey: msg.idempotencyKey,
              });

        if (r.status === "skipped") {
          await Outbox.updateOne(claim, {
            $set: {
              status: "skipped",
              provider: r.provider,
              lastError: r.reason,
              lockedUntil: null,
            },
          });

          result.skipped++;
        } else {
          await Outbox.updateOne(claim, {
            $set: {
              status: r.status,
              provider: r.provider,
              providerMessageId: r.providerMessageId,
              deliveredAt: new Date(),
              lastError: "",
              lockedUntil: null,
            },
          });

          if (r.status === "sent") {
            result.sent++;
          } else {
            result.simulated++;
          }
        }
      } catch (err) {
        const error = err as {
          message?: string;
          code?: string | number;
          responseCode?: number;
          response?:
            | string
            | { statusCode?: number };
        } | null;

        const statusCode =
          error?.responseCode ??
          (typeof error?.response === "object"
            ? error.response?.statusCode
            : undefined);

        const details =
          typeof error?.response === "string"
            ? error.response
            : error?.message || "delivery error";

        // Do not persist account links or multiline
        // message content in delivery error logs.
        const message = [
          error?.code,
          statusCode,
          details
            .split(/\r?\n/)[0]
            .replace(
              /https?:\/\/\S+/gi,
              "[url redacted]",
            ),
        ]
          .filter(Boolean)
          .join(" ")
          .slice(0, 500);

        console.error("[outbox] Delivery failed", {
          channel: msg.channel,
          messageId: String(msg._id),
          template: msg.template,
          attempt: msg.attempts,
          code: error?.code,
          statusCode,
          error: message,
        });

        if (msg.attempts >= MAX_ATTEMPTS) {
          await Outbox.updateOne(claim, {
            $set: {
              status: "failed",
              lastError: message,
              lockedUntil: null,
            },
          });

          result.failed++;
        } else {
          await Outbox.updateOne(claim, {
            $set: {
              status: "pending",
              lastError: message,
              lockedUntil: null,
              nextAttemptAt: new Date(
                Date.now() + backoffMs(msg.attempts),
              ),
            },
          });

          result.retrying++;
        }
      }
    }

    return result;
  } finally {
    if (!opts.email) email?.close?.();
  }
}

/** Admin retry of failed/skipped messages. */
export async function retryOutboxMessage(
  id: string,
): Promise<boolean> {
  const message = await Outbox.findById(id).lean<OutboxDoc>();
  if (!message || await unusableAuthLink(message)) return false;
  const r = await Outbox.updateOne(
    {
      _id: new Types.ObjectId(id),
      status: { $in: ["failed", "skipped"] },
    },
    {
      $set: {
        status: "pending",
        nextAttemptAt: new Date(),
        attempts: 0,
        lastError: "",
      },
    },
  );

  return r.modifiedCount === 1;
}

/**
 * Process the queue after the current response is sent.
 *
 * Outside a request scope (scripts/tests) or when
 * OUTBOX_INLINE=false, the durable worker handles delivery.
 */
export async function kickOutbox() {
  startBackgroundOutbox();
  if (isBackgroundOutboxRunning()) return;
  if (process.env.OUTBOX_INLINE === "false") {
    return;
  }

  try {
    const { after } = await import("next/server");

    after(async () => {
      try {
        const result = await processOutbox({
          limit: 25,
          budgetMs: 20_000,
        });

        if (result.processed) {
          console.info(
            "[outbox] inline summary",
            result,
          );
        }
      } catch (err) {
        console.error(
          "[outbox] inline processing failed",
          {
            errorType:
              err instanceof Error
                ? err.name
                : "UnknownError",
          },
        );
      }
    });
  } catch {
    // Scripts/tests use the durable worker.
    // Production still needs a scheduled drain.
    if (process.env.NODE_ENV === "production") {
      console.warn(
        "[outbox] inline scheduling unavailable; queued messages need scheduled processing",
      );
    }
  }
}
