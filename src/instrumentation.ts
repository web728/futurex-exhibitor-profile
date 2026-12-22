/**
 * Keep startup migrations on ordinary Node.js only. A plain Worker must not
 * initialize a process-wide MongoDB connection. Run migrations separately
 * through the project's existing maintenance command before deployment.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" ||
      process.env.NEXT_PHASE === "phase-production-build" ||
      process.env.CF_REQUEST_DB === "true" ||
      (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") ||
      !process.env.MONGODB_URI) return;
  const { startBackgroundOutbox } = await import("./server/messaging/background");
  if (process.env.SKIP_MIGRATIONS === "true") { startBackgroundOutbox(); return; }
  try {
    const mongoose = (await import("mongoose")).default;
    const g = globalThis as { __mongooseConn?: Promise<typeof mongoose> };
    g.__mongooseConn ??= mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 20,
    }).catch((error) => {
      g.__mongooseConn = undefined;
      throw error;
    });
    await g.__mongooseConn;
    const { runMigrations } = await import("./server/migrations");
    await runMigrations((m) => console.log(m));
  } catch (err) {
    console.error("[migrate] startup migration failed:", err instanceof Error ? err.name : "UnknownError");
  } finally {
    startBackgroundOutbox();
  }
}
