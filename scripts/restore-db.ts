/**
 * Restore a logical backup produced by scripts/backup-db.ts. Replaces the contents of each backed-up collection.
 *   npm run db:restore -- --from backups/db-<timestamp> --yes
 * Refuses to run without --yes. Stop the app first to avoid concurrent writes.
 */
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { arg, loadEnv } from "./lib/connect";

async function main() {
  loadEnv();
  const from = arg("from");
  if (!from || !fs.existsSync(path.join(from, "_manifest.json"))) throw new Error("Pass --from <backup folder> containing _manifest.json.");
  if (arg("yes") !== "true") throw new Error("Restoring replaces data. Re-run with --yes to confirm.");
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set.");
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const { EJSON } = mongoose.mongo.BSON;
  for (const file of fs.readdirSync(from).filter((f) => f.endsWith(".json") && f !== "_manifest.json")) {
    const name = file.replace(/\.json$/, "");
    const docs = EJSON.parse(fs.readFileSync(path.join(from, file), "utf8"), { relaxed: false }) as Record<string, unknown>[];
    await db.collection(name).deleteMany({});
    if (docs.length) await db.collection(name).insertMany(docs);
    console.log(`${name}: ${docs.length}`);
  }
  await mongoose.disconnect();
  console.log("Restore complete.");
}

main().catch((e) => {
  console.error(`Restore failed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
