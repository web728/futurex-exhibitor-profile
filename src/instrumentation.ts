/**
 * Runs once when the Node.js server starts: applies pending idempotent data migrations so existing
 * databases pick up schema/content changes without a reset. Failures are logged, never fatal.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.SKIP_MIGRATIONS === "true" || !process.env.MONGODB_URI) return;
  try {
    const mongoose = (await import("mongoose")).default;
    const g = globalThis as { __mongooseConn?: Promise<typeof mongoose> };
    g.__mongooseConn ??= mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 20 });
    await g.__mongooseConn;
    const { runMigrations } = await import("./server/migrations");
    await runMigrations((m) => console.log(m));
  } catch (err) {
    console.error("[migrate] startup migration failed:", err instanceof Error ? err.message : err);
  }
}
