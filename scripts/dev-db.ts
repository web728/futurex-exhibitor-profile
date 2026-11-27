/**
 * Local development MongoDB (no installation needed). Data persists in .data/mongo.
 *   npm run db:dev            → mongodb://127.0.0.1:27017
 * Not for production: use a managed MongoDB (e.g. Atlas) or a proper replica set.
 */
import fs from "node:fs";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";

async function main() {
  const dbPath = path.resolve(process.env.DEV_DB_PATH || ".data/mongo");
  fs.mkdirSync(dbPath, { recursive: true });
  const port = Number(process.env.DEV_DB_PORT || 27017);
  const server = await MongoMemoryServer.create({ instance: { dbPath, port, storageEngine: "wiredTiger", ip: "127.0.0.1" } });
  const uri = `mongodb://127.0.0.1:${port}/futurex_exhibitor_connect`;
  console.log(`\nLocal MongoDB running.\n  MONGODB_URI=${uri}\n  data: ${dbPath}\nPress Ctrl+C to stop.\n`);
  const stop = async () => {
    console.log("\nStopping local MongoDB…");
    await server.stop({ doCleanup: false, force: false });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  setInterval(() => undefined, 1 << 30);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
