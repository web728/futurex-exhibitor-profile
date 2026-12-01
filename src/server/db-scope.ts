import { AsyncLocalStorage } from "node:async_hooks";
import type mongoose from "mongoose";

// Only the AsyncLocalStorage controller is shared, never a MongoDB socket.
// The global key lets the custom Worker and separately bundled Next server
// access the same request-local store.
export interface RequestDbScope {
  base?: typeof mongoose;
  connecting?: Promise<typeof mongoose>;
  uri?: string;
  closed: boolean;
  closing?: Promise<void>;
}

const root = globalThis as typeof globalThis & {
  __futurexRequestDbStorageV1?: AsyncLocalStorage<RequestDbScope>;
};
const storage = (root.__futurexRequestDbStorageV1 ??= new AsyncLocalStorage<RequestDbScope>());

export function isWorkerDbRuntime(): boolean {
  return process.env.CF_REQUEST_DB === "true" ||
    (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers");
}

export function createDbScope(): RequestDbScope {
  return { closed: false };
}

export function runInDbScope<T>(scope: RequestDbScope, operation: () => T): T {
  return storage.run(scope, operation);
}

export function currentDbScope(): RequestDbScope | undefined {
  return storage.getStore();
}

export function closeDbScope(scope: RequestDbScope): Promise<void> {
  if (!scope.closing) {
    scope.closed = true;
    const base = scope.base;
    scope.closing = (async () => {
      try {
        await scope.connecting?.catch(() => undefined);
        if (base) await base.disconnect();
      } finally {
        scope.base = undefined;
        scope.connecting = undefined;
        scope.uri = undefined;
      }
    })();
  }
  return scope.closing;
}
