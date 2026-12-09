// OpenNext generates this file at build time.
import handler from "./.open-next/worker.js";
import { createDbScope, runInDbScope, closeDbScope } from "./src/server/db-scope.ts";

const worker = {
  async fetch(request, env, ctx) {
    const scope = createDbScope();
    const pending = new Set();

    // OpenNext registers its streaming server handler and Next `after()` work
    // through waitUntil. Keep the request DB alive until those tasks settle.
    function track(promise) {
      const p = Promise.resolve(promise);
      pending.add(p);
      p.then(() => pending.delete(p), () => pending.delete(p));
      ctx.waitUntil(p);
    }
    const trackedCtx = new Proxy(ctx, {
      get(target, property) {
        if (property === "waitUntil") return track;
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    return runInDbScope(scope, async () => {
      try {
        // Keep the original Response (including cookies, headers and streams).
        return await handler.fetch(request, env, trackedCtx);
      } finally {
        // Register cleanup with the original context, not the tracked context.
        // Otherwise the cleanup would wait on itself.
        ctx.waitUntil((async () => {
          while (pending.size) await Promise.allSettled([...pending]);
          await closeDbScope(scope);
        })().catch((error) => {
          console.error("[db] request cleanup failed", {
            errorType: error instanceof Error ? error.name : "UnknownError",
          });
        }));
      }
    });
  },
};

export default worker;
