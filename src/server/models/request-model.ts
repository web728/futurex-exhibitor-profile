import mongoose, { type Model, type Schema } from "mongoose";
import { currentDbScope, isWorkerDbRuntime } from "../db-scope";

// Registry contains schema definitions only; no request-specific models or sockets.
const registrations = new Map<string, (base: typeof mongoose) => void>();

export function registerRequestModels(base: typeof mongoose): void {
  for (const register of registrations.values()) register(base);
}

export function requestModel<T>(name: string, schema: Schema<T>): Model<T> {
  function modelOn(base: typeof mongoose): Model<T> {
    const existing = base.models[name] as Model<T> | undefined;
    return existing ?? base.model<T>(name, base === mongoose ? schema : schema.clone());
  }
  registrations.set(name, (base) => { modelOn(base); });

  // Keep CLI, Node development, tests and existing index/migration scripts
  // on the original default connection. A Worker must use a scoped model.
  if (!isWorkerDbRuntime() && !currentDbScope()) modelOn(mongoose);

  function resolve(): Model<T> {
    const scope = currentDbScope();
    if (!scope) {
      if (isWorkerDbRuntime()) throw new Error("Missing request DB scope");
      return modelOn(mongoose);
    }
    if (scope.closed || !scope.base || scope.base.connection.readyState !== 1) {
      throw new Error("Request DB not connected; await connectDb() first");
    }
    // Register all known schemas, including string-ref population targets.
    registerRequestModels(scope.base);
    return modelOn(scope.base);
  }

  // Preserve the existing named Model exports and query/constructor call sites.
  // Resolve the actual model at use time, not at module import time.
  const target = function RequestModel() {};
  return new Proxy(target, {
    get(_target, property) {
      if (property === "then") return undefined;
      const actual = resolve();
      const value: unknown = Reflect.get(actual, property, actual);
      return typeof value === "function" && property !== "prototype"
        ? value.bind(actual) : value;
    },
    construct(_target, args) {
      return Reflect.construct(resolve(), args);
    },
    apply(_target, _thisArg, args) {
      const actual = resolve();
      return Reflect.apply(actual, actual, args);
    },
  }) as unknown as Model<T>;
}
