
import "server-only";

import mongoose from "mongoose";

declare global {
  var __mongooseConn:
    | Promise<typeof mongoose>
    | undefined;
}

mongoose.set("strictQuery", true);

export async function connectDb(
  uri = process.env.MONGODB_URI,
): Promise<typeof mongoose> {
  if (!uri?.trim()) {
    throw new Error(
      "MONGODB_URI is not configured. See .env.example.",
    );
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  if (globalThis.__mongooseConn) {
    const connection =
      await globalThis.__mongooseConn;

    if (
      connection.connection.readyState === 1
    ) {
      return connection;
    }

    globalThis.__mongooseConn = undefined;
  }

  if (!globalThis.__mongooseConn) {
    const connection = mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10_000,

      connectTimeoutMS: 10_000,

      maxPoolSize: 20,

      minPoolSize: 0,

      maxIdleTimeMS: 60_000,

      autoIndex: true,
    });

    globalThis.__mongooseConn =
      connection.catch((error) => {
        globalThis.__mongooseConn = undefined;

        throw error;
      });
  }

  return globalThis.__mongooseConn;
}

export async function disconnectDb() {
  try {
    if (globalThis.__mongooseConn) {
      await globalThis.__mongooseConn.catch(
        () => undefined,
      );
    }

    await mongoose.disconnect();
  } finally {
    globalThis.__mongooseConn = undefined;
  }
}
