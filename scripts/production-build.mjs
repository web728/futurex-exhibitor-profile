import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const result = spawnSync(process.execPath, [
  require.resolve("next/dist/bin/next"), "build", "--webpack", ...process.argv.slice(2),
], {
  stdio: "inherit",
  env: { ...process.env, NEXT_DEPLOYMENT_ID: process.env.NEXT_DEPLOYMENT_ID?.trim() || randomUUID() },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
