import { MongoMemoryServer } from "mongodb-memory-server";
import type { TestProject } from "vitest/node";

let server: MongoMemoryServer | undefined;

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

export async function setup(project: TestProject) {
  server = await MongoMemoryServer.create();
  project.provide("mongoUri", server.getUri());
}

export async function teardown() {
  await server?.stop();
}
