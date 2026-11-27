/**
 * Apply pending data migrations (idempotent; each runs once per database).
 *   npm run migrate
 * The app also applies pending migrations at server start (src/instrumentation.ts).
 */
import { connect, disconnect, loadEnv } from "./lib/connect";
import { runMigrations } from "../src/server/migrations";

async function main() {
  loadEnv();
  await connect();
  const applied = await runMigrations((m) => console.log(m));
  console.log(applied.length ? `${applied.length} migration(s) applied.` : "No pending migrations.");
}

main()
  .catch((e) => {
    console.error(`Migration failed: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  })
  .finally(() => disconnect());
