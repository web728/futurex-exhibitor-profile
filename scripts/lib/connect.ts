import fs from "node:fs";
import mongoose from "mongoose";
import "../../src/server/models";

/** Load .env (if present) without overriding variables already set in the environment. */
export function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    if (fs.existsSync(f)) {
      try {
        process.loadEnvFile(f);
      } catch {
        /* ignore malformed env files; explicit env vars still apply */
      }
    }
  }
}

export async function connect(uri = process.env.MONGODB_URI) {
  if (!uri) throw new Error("MONGODB_URI is not set. Copy .env.example to .env (or run `npm run db:dev` for a local database).");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}

export async function disconnect() {
  await mongoose.disconnect();
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : "true";
}
