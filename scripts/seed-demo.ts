/**
 * DEVELOPMENT ONLY: loads synthetic demo users and exhibitors.
 *   npm run seed:demo
 * Refuses to run when NODE_ENV=production or against a non-local database (override with --allow-remote
 * only for disposable staging databases). Demo password comes from DEMO_PASSWORD or is generated.
 */
import { randomBytes } from "node:crypto";
import { arg, connect, disconnect, loadEnv } from "./lib/connect";
import { DEMO, seedDemo } from "./lib/seed";

async function main() {
  loadEnv();
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed demo data with NODE_ENV=production.");
  const uri = process.env.MONGODB_URI ?? "";
  const local = /mongodb:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(uri);
  if (!local && arg("allow-remote") !== "true") throw new Error("Refusing to seed a non-local database. Use --allow-remote for a disposable staging database.");
  const password = process.env.DEMO_PASSWORD || `Demo-${randomBytes(6).toString("base64url")}-27`;
  await connect();
  await seedDemo(password);
  console.log(`\nSynthetic demo data loaded (development only). All accounts use password: ${password}`);
  console.log(`  Super admin : ${DEMO.superEmail}`);
  console.log(`  Limited admin: ${DEMO.adminEmail}`);
  console.log(`  Shell exhibitor: ${DEMO.shellEmail}`);
  console.log(`  Bare exhibitor : ${DEMO.bareEmail}`);
  console.log(`  Outdoor exhibitor: ${DEMO.outdoorEmail}\n`);
}

main()
  .catch((e) => {
    console.error(`Seed failed: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  })
  .finally(() => disconnect());
