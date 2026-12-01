import { describe, expect, it } from "vitest";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { connectDb } from "@/server/db";
import { closeDbScope, createDbScope, runInDbScope } from "@/server/db-scope";
import { User } from "@/server/models";

// Explicitly start an isolated test database. Never read the production URI.
describe("request-scoped MongoDB", () => {
  it("isolates concurrent requests, reuses only within one request, and closes safely", async () => {
    const memory = await MongoMemoryServer.create();
    const testUri = memory.getUri("request_scope_test");
    const defaultState = mongoose.connection.readyState;
    const a = createDbScope();
    const b = createDbScope();
    try {
      const [ra, rb] = await Promise.all([
        runInDbScope(a, async () => {
          const [first, second] = await Promise.all([connectDb(testUri), connectDb(testUri)]);
          expect(first).toBe(second);
          expect(User.db).toBe(first.connection);
          await User.countDocuments({});
          return first;
        }),
        runInDbScope(b, async () => {
          const first = await connectDb(testUri);
          expect(User.db).toBe(first.connection);
          await User.countDocuments({});
          return first;
        }),
      ]);
      expect(ra).not.toBe(rb);
      expect(ra.connection).not.toBe(rb.connection);
      await runInDbScope(a, () => closeDbScope(a));
      expect(ra.connection.readyState).toBe(0);
      await runInDbScope(b, async () => {
        expect(User.db).toBe(rb.connection);
        await User.countDocuments({});
      });
      expect(mongoose.connection.readyState).toBe(defaultState);
    } finally {
      await Promise.allSettled([
        runInDbScope(a, () => closeDbScope(a)),
        runInDbScope(b, () => closeDbScope(b)),
      ]);
      await memory.stop();
    }
  }, 120_000);
});
