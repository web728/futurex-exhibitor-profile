import "server-only";
import mongoose, { type ConnectOptions } from "mongoose";
import { closeDbScope, currentDbScope, isWorkerDbRuntime, type RequestDbScope } from "./db-scope";
import { registerRequestModels } from "./models/request-model";
import "./models"; // Register all schemas before connecting, including population targets.

declare global {
  var __mongooseConn: Promise<typeof mongoose> | undefined;
}

mongoose.set("strictQuery", true);

const workerOptions: ConnectOptions = {
  serverSelectionTimeoutMS: 10_000,
  connectTimeoutMS: 10_000,
  socketTimeoutMS: 30_000,
  waitQueueTimeoutMS: 10_000,
  maxPoolSize: 1,
  minPoolSize: 0,
  maxIdleTimeMS: 20_000,
  serverMonitoringMode: "poll",
  autoIndex: false,
  autoCreate: false,
  bufferCommands: false,
};

function connectScoped(scope: RequestDbScope, uri: string): Promise<typeof mongoose> {
  if (scope.closed) throw new Error("Request DB scope already closed");
  if (scope.connecting) {
    if (scope.uri !== uri) throw new Error("Cannot change database inside a request");
    return scope.connecting;
  }

  // mongoose.Mongoose creates a separate instance (and default connection).
  // Its instance API is the same API used by connectDb callers.
  const base = new mongoose.Mongoose() as typeof mongoose;
  base.set("strictQuery", true);
  base.set("autoIndex", false);
  base.set("autoCreate", false);
  base.set("bufferCommands", false);
  scope.base = base;
  scope.uri = uri;

  scope.connecting = (async () => {
    console.info("[db] request connect:start");
    try {
      await base.connect(uri, workerOptions);
      registerRequestModels(base);
      console.info("[db] request connect:ok");
      return base;
    } catch (error) {
      console.error("[db] request connect:failed", {
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      await base.disconnect().catch(() => undefined);
      scope.base = undefined;
      scope.connecting = undefined;
      scope.uri = undefined;
      throw error;
    }
  })();
  return scope.connecting;
}

export async function connectDb(uri = process.env.MONGODB_URI): Promise<typeof mongoose> {
  if (!uri?.trim()) throw new Error("MONGODB_URI is not configured. See .env.example.");
  const scope = currentDbScope();
  if (scope) return connectScoped(scope, uri.trim());
  if (isWorkerDbRuntime()) {
    // Do not silently fall back to a cross-request pool if the Worker wrapper is missing.
    throw new Error("Worker DB scope unavailable. Check wrangler main / worker-entry.mjs.");
  }

  // Ordinary Node.js development and maintenance retain their original pool.
  if (mongoose.connection.readyState === 1) return mongoose;
  if (globalThis.__mongooseConn) {
    const existing = await globalThis.__mongooseConn;
    if (existing.connection.readyState === 1) return existing;
    globalThis.__mongooseConn = undefined;
  }
  globalThis.__mongooseConn ??= mongoose.connect(uri.trim(), {
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
    maxPoolSize: 20,
    minPoolSize: 0,
    maxIdleTimeMS: 60_000,
    autoIndex: true,
  }).catch((error) => {
    globalThis.__mongooseConn = undefined;
    throw error;
  });
  return globalThis.__mongooseConn;
}

export async function disconnectDb(): Promise<void> {
  const scope = currentDbScope();
  if (scope) return closeDbScope(scope);
  if (isWorkerDbRuntime()) throw new Error("Missing request DB scope");
  try {
    await globalThis.__mongooseConn?.catch(() => undefined);
    await mongoose.disconnect();
  } finally {
    globalThis.__mongooseConn = undefined;
  }
}
