// Read-only inventory: never changes MongoDB or uploads/deletes an object.
import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { once } from "node:events";
import { finished } from "node:stream/promises";
import path from "node:path";
import { loadEnv, arg } from "./lib/connect";
import { Asset, Company } from "../src/server/models";
import { getStorage, LocalStorage, isMissingStorageObject, type StorageAdapter } from "../src/server/storage";
import { escapeSpreadsheetCell } from "../src/lib/sanitize";

type Status = "available" | "missing" | "size_mismatch" | "storage_error";
async function check(storage: StorageAdapter, key: string, size: number): Promise<Status> {
  try { const actual = await storage.size(key); return actual > 0 && actual === size ? "available" : "size_mismatch"; }
  catch (error) { return isMissingStorageObject(error) ? "missing" : "storage_error"; }
}
const csv = (values: unknown[]) => values.map(value => '"' + escapeSpreadsheetCell(String(value ?? "")).replace(/"/g, '""') + '"').join(",");
async function main() {
  loadEnv();
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not configured.");
  if (!process.env.STORAGE_PROVIDER) throw new Error("Set STORAGE_PROVIDER to the same value as the deployed portal.");
  const localDir = arg("local-dir");
  if (localDir && !path.isAbsolute(localDir)) throw new Error("--local-dir must be an absolute path.");
  const local = localDir ? new LocalStorage(localDir) : null;
  const storage = getStorage();
  const output = arg("output") || "storage-audit.csv";
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
  const writer = createWriteStream(output, { flags: "wx", mode: 0o600 });
  // Observe asynchronous filesystem errors even while awaiting database/storage calls.
  const completion = finished(writer);
  void completion.catch(() => {});
  const write = async (line: string) => { if (!writer.write(line + "\n")) await once(writer, "drain"); };
  const counts: Record<Status, number> = { available: 0, missing: 0, size_mismatch: 0, storage_error: 0 };
  try {
    await once(writer, "open");
    await write(csv(["company", "asset_id", "kind", "original_name", "storage_key", "expected_bytes", "provider", "status", "local_backup"]));
    const names = new Map<string, string>();
    const companies = await Company.find({}, { legalName: 1 }).lean();
    for (const company of companies) names.set(String(company._id), company.legalName);
    for await (const asset of Asset.find({ deletedAt: null, scanStatus: { $ne: "infected" } }).lean().cursor()) {
      const status = await check(storage, asset.storageKey, asset.size);
      counts[status]++;
      let backup = "not_checked";
      if (local && status !== "available") {
        backup = await check(local, asset.storageKey, asset.size);
        if (backup === "available") {
          try {
            const hash = createHash("sha256");
            for await (const chunk of await local.getStream(asset.storageKey)) hash.update(chunk);
            backup = hash.digest("hex") === asset.sha256 ? "verified_original" : "hash_mismatch";
          } catch { backup = "storage_error"; }
        }
      }
      await write(csv([names.get(String(asset.companyId)) || "", asset._id, asset.kind, asset.originalName, asset.storageKey, asset.size, storage.name, status, backup]));
    }
    writer.end();
    await completion;
    console.log("Storage audit complete:", counts, "Private report:", output);
    if (counts.storage_error) process.exitCode = 2;
  } catch (error) {
    writer.destroy();
    await completion.catch(() => {});
    throw error;
  }
}
main().catch((error: unknown) => {
  console.error("Storage audit failed:", (error as { name?: string })?.name || "Unknown error");
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
