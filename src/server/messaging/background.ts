import { isWorkerDbRuntime } from "@/server/db-scope";

export function backgroundOutboxEnabled(e = process.env): boolean {
  return e.OUTBOX_BACKGROUND_WORKER === "true" && e.NODE_ENV === "production" &&
    e.NEXT_PHASE !== "phase-production-build" && e.CF_REQUEST_DB !== "true" &&
    !isWorkerDbRuntime();
}

export function outboxPollMs(value?: string): number {
  const seconds = Number(value || "10");
  return Number.isFinite(seconds) && seconds >= 5 && seconds <= 300 ? seconds * 1000 : 10_000;
}

const root = globalThis as typeof globalThis & { __futurexOutboxWorkerStarted?: boolean };

export function isBackgroundOutboxRunning(): boolean {
  return backgroundOutboxEnabled() && root.__futurexOutboxWorkerStarted === true;
}

/** Opt-in for a persistent Node.js host. Atomic Mongo leases remain authoritative
 * across replicas, old hosts and the optional authenticated cron endpoint. */
export function startBackgroundOutbox() {
  if (!backgroundOutboxEnabled() || root.__futurexOutboxWorkerStarted) return;
  root.__futurexOutboxWorkerStarted = true;
  const poll = outboxPollMs(process.env.OUTBOX_POLL_SECONDS);
  async function tick() {
    let delay = poll;
    try {
      const { connectDb } = await import("@/server/db");
      const { processOutbox } = await import("./outbox");
      await connectDb();
      const result = await processOutbox({ limit: 50, budgetMs: 45_000, reuseSmtpConnection: true });
      if (result.processed) {
        console.info("[outbox] background summary", result);
        // Continue promptly if the prior tick drained a full batch or hit its budget.
        delay = 1000;
      }
    } catch (error) {
      console.error("[outbox] background tick failed", { errorType: error instanceof Error ? error.name : "UnknownError" });
    } finally {
      setTimeout(() => void tick(), delay).unref();
    }
  }
  console.info("[outbox] background worker enabled", { pollMs: poll });
  setTimeout(() => void tick(), 1000).unref();
}
