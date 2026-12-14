/**
 * Starts an isolated stack for Playwright: in-memory MongoDB + synthetic seed + `next start` on port 3100.
 * Requires a prior `npm run build`. Nothing here touches real data or sends real messages.
 */
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { spawn } from "node:child_process";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connect, disconnect } from "./lib/connect";
import { seedDemo } from "./lib/seed";

async function main() {
  const E2E_PASSWORD = process.env.E2E_PASSWORD;
  if (!E2E_PASSWORD) throw new Error("E2E_PASSWORD is not set (playwright.config.ts generates one per run).");
  const mongo = await MongoMemoryServer.create();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fec-e2e-"));
  const port = Number(process.env.E2E_PORT || 3100);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    MONGODB_URI: `${mongo.getUri()}fec_e2e`,
    AUTH_SECRET: "e2e-only-secret-e2e-only-secret-e2e-only-0001",
    APP_URL: `http://localhost:${port}`,
    AUTH_URL: `http://localhost:${port}`,
    STORAGE_PROVIDER: "local",
    STORAGE_LOCAL_DIR: path.join(tmp, "storage"),
    EMAIL_PROVIDER: "local",
    WHATSAPP_PROVIDER: "local",
    MAIL_LOCAL_DIR: path.join(tmp, "mail"),
    OUTBOX_INLINE: "true",
    NEXT_TELEMETRY_DISABLED: "1",
    EVENT_ENGAGEMENT_ENABLED: "true",
    WARP_BAY_CAPTURE_ENABLED: "true",
    VISITOR_NEW_REGISTRATION_ENABLED: "false",
    VISITOR_ALLOW_TEST_SCANS: "true",
  };
  Object.assign(process.env, { MONGODB_URI: env.MONGODB_URI, AUTH_SECRET: env.AUTH_SECRET });
  await connect(env.MONGODB_URI);
  await seedDemo(E2E_PASSWORD);
  await disconnect();
  const child = spawn(process.execPath, [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { env, stdio: "inherit" });
  const stop = async () => {
    child.kill();
    await mongo.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  child.on("exit", async (code) => {
    await mongo.stop();
    process.exit(code ?? 0);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
