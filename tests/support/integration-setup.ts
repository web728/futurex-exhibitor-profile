import { afterAll, beforeAll, inject } from "vitest";
import mongoose from "mongoose";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setStorageForTests, type StorageAdapter } from "@/server/storage";
import { Readable } from "node:stream";

process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-0123456789";
process.env.OUTBOX_INLINE = "false";
process.env.EMAIL_PROVIDER = "local";
process.env.WHATSAPP_PROVIDER = "local";
process.env.MAIL_LOCAL_DIR = path.join(os.tmpdir(), "fec-test-mail");
process.env.APP_URL = "https://portal.test";

/** In-memory storage so tests never touch the real disk storage. */
export class MemoryStorage implements StorageAdapter {
  name = "local" as const;
  files = new Map<string, Buffer>();
  async put(key: string, data: Buffer) {
    this.files.set(key, data);
  }
  async size(key: string) {
    const b = this.files.get(key);
    if (!b) throw Object.assign(new Error("missing"), { code: "ENOENT" });
    return b.length;
  }
  async getStream(key: string) {
    const b = this.files.get(key);
    if (!b) throw new Error("missing");
    return Readable.from(b);
  }
  async getBuffer(key: string) {
    const b = this.files.get(key);
    if (!b) throw new Error("missing");
    return b;
  }
  async delete(key: string) {
    this.files.delete(key);
  }
  async signedDownloadUrl() {
    return null;
  }
}

export const memoryStorage = new MemoryStorage();
setStorageForTests(memoryStorage);

beforeAll(async () => {
  const uri = inject("mongoUri");
  const dbName = `fec_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  process.env.MONGODB_URI = `${uri.replace(/\/$/, "")}/${dbName}`;
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
