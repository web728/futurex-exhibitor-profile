import "server-only";
import mongoose from "mongoose";

declare global {
  var __mongooseConn: Promise<typeof mongoose> | undefined;
}

// Unknown filter keys are stripped. User input never reaches filters un-validated: every value is
// parsed by Zod (strings / ObjectId hex) first, so $-operator injection is not possible.
mongoose.set("strictQuery", true);

export async function connectDb(uri = process.env.MONGODB_URI): Promise<typeof mongoose> {
  if (!uri) throw new Error("MONGODB_URI is not configured. See .env.example.");
  if (!globalThis.__mongooseConn) {
    globalThis.__mongooseConn = mongoose
      .connect(uri, { serverSelectionTimeoutMS: 10_000, maxPoolSize: 20, autoIndex: true })
      .catch((err) => {
        globalThis.__mongooseConn = undefined;
        throw err;
      });
  }
  return globalThis.__mongooseConn;
}

export async function disconnectDb() {
  if (globalThis.__mongooseConn) {
    await mongoose.disconnect();
    globalThis.__mongooseConn = undefined;
  }
}
