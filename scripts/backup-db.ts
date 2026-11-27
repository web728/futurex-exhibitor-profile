/**
 * Logical backup of every collection to Extended JSON (types such as ObjectId and Date are preserved).
 *   npm run db:backup                     → backups/db-<timestamp>/
 *   npm run db:backup -- --out <folder>
 * For production use mongodump / managed backups (see docs/BACKUP.md); this is for local recovery points.
 */
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { arg, loadEnv } from "./lib/connect";

async function main() {
  loadEnv();
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set.");
  const out = path.resolve(arg("out") ?? path.join("backups", `db-${new Date().toISOString().replace(/[:.]/g, "-")}`));
  fs.mkdirSync(out, { recursive: true });
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  const { EJSON } = mongoose.mongo.BSON;
  const cols = await db.listCollections({}, { nameOnly: true }).toArray();
  const summary: Record<string, number> = {};
  for (const c of cols) {
    if (c.name.startsWith("system.")) continue;
    const docs = await db.collection(c.name).find({}).toArray();
    fs.writeFileSync(path.join(out, `${c.name}.json`), EJSON.stringify(docs, undefined, 0, { relaxed: false }));
    summary[c.name] = docs.length;
  }
  fs.writeFileSync(path.join(out, "_manifest.json"), JSON.stringify({ createdAt: new Date().toISOString(), database: db.databaseName, collections: summary }, null, 2));
  console.log(`Backup written to ${out}`);
  console.log(summary);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(`Backup failed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
