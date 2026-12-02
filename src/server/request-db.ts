
import "server-only";

import mongoose, {
  type Connection,
} from "mongoose";

export async function withRequestDb<T>(
  operation: (connection: Connection) => Promise<T>,
  uri = process.env.MONGODB_URI,
): Promise<T> {
  if (!uri?.trim()) {
    throw new Error(
      "MONGODB_URI is not configured.",
    );
  }

  console.info("[DB] Opening request connection");

  const connection = mongoose.createConnection(
    uri.trim(),
    {
      serverSelectionTimeoutMS: 10_000,
      connectTimeoutMS: 10_000,
      socketTimeoutMS: 20_000,

      maxPoolSize: 1,
      minPoolSize: 0,
      maxIdleTimeMS: 20_000,

      autoIndex: false,
      autoCreate: false,
      bufferCommands: false,
    },
  );

  try {
    await connection.asPromise();

    console.info("[DB] Connection established");

    const result = await operation(connection);

    console.info("[DB] Operation completed");

    return result;
  } finally {
    await connection.destroy();

    console.info("[DB] Connection closed");
  }
}
