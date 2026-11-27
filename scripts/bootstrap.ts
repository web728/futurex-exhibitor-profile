/**
 * Production-safe bootstrap. Creates the 2027 event, its configuration (from CONFIG.json-derived
 * defaults, deadlines unpublished, historical contacts as unpublished drafts) and the first super admin.
 *
 *   npm run bootstrap -- --email ops@example.com --name "Ops Lead"
 *       → prints a single-use 72-hour activation link (no default password)
 *   echo "S0me-Strong-Pass" | npm run bootstrap -- --email ops@example.com --name "Ops Lead" --password-stdin
 *       → sets the password from stdin (never from argv, so it stays out of shell history)
 *   npm run bootstrap -- --no-drafts   → do not load historical 2025 contacts as drafts
 */
import { arg, connect, disconnect, loadEnv } from "./lib/connect";
import { ensureEventSetup } from "../src/server/services/event";
import { bootstrapSuperAdmin } from "../src/server/services/accounts";
import { User } from "../src/server/models";
import { runMigrations } from "../src/server/migrations";

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks).toString("utf8").trim();
}

async function main() {
  loadEnv();
  await connect();
  const { event, created } = await ensureEventSetup({ withHistoricalDrafts: arg("no-drafts") !== "true" });
  console.log(`${created ? "Created" : "Found"} event: ${event.shortName} (${event._id})`);
  await runMigrations((m) => console.log(m));

  const email = arg("email");
  const name = arg("name") ?? "Super Admin";
  if (!email) {
    const supers = await User.countDocuments({ role: "super_admin" });
    console.log(supers ? `${supers} super admin(s) already exist. Pass --email to add another.` : "No super admin yet. Re-run with --email futurex@super.admin --name Futurex Admin.");
    return;
  }
  const password = arg("password-stdin") === "true" ? await readStdin() : undefined;
  const res = await bootstrapSuperAdmin({ email, name, password });
  if (res.activationPath) {
    const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
    console.log(`\nSuper admin created: ${email}\nActivation link (single use, expires in 72 hours – do not share):\n  ${base}${res.activationPath}\n`);
  } else {
    console.log(`\nSuper admin created and activated: ${email}\n`);
  }
}

main()
  .catch((e) => {
    console.error(`Bootstrap failed: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  })
  .finally(() => disconnect());
