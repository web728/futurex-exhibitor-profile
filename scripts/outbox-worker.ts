/**
 * Durable outbox worker. Run continuously (systemd / container) or from cron with --once.
 *   npm run outbox:worker            → polls every OUTBOX_POLL_SECONDS (default 30)
 *   npm run outbox:worker -- --once  → processes due messages once and exits
 * * Real email is sent when EMAIL_PROVIDER=smtp is configured with valid SMTP credentials.
 * as "simulated". WhatsApp (AI Sense) is "skipped" until the provider's API documentation is supplied.
 */
import { arg, connect, disconnect, loadEnv } from "./lib/connect";
import { processOutbox } from "../src/server/messaging/outbox";

async function tick() {
  const r = await processOutbox({ limit: 200, reuseSmtpConnection: true });
  if (r.processed) console.log(`[outbox] ${new Date().toISOString()} processed=${r.processed} sent=${r.sent} simulated=${r.simulated} skipped=${r.skipped} retrying=${r.retrying} failed=${r.failed}`);
}

async function main() {
  loadEnv();
  await connect();
  if (arg("once") === "true") {
    await tick();
    return;
  }
  const every = Math.max(5, Number(process.env.OUTBOX_POLL_SECONDS || 30)) * 1000;
  let stopping = false;
  const stop = () => {
    stopping = true;
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  console.log(`[outbox] worker started, polling every ${every / 1000}s`);
  while (!stopping) {
    try {
      await tick();
    } catch (e) {
      console.error("[outbox] tick failed", e instanceof Error ? e.message : e);
    }
    await new Promise((r) => setTimeout(r, every));
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => disconnect());
