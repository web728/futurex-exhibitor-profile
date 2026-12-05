import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const bundle = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(process.argv[2] || process.cwd());
const apply = process.argv.includes("--apply");
const changes = new Map();
const runtime = [
  "worker-entry.mjs", "src/server/db-scope.ts", "src/server/db.ts",
  "src/server/models/request-model.ts", "src/server/models/core.ts",
  "src/server/models/forms.ts", "src/server/models/ops.ts",
  "src/instrumentation.ts", "src/app/api/health/route.ts",
  "src/auth.ts", "src/server/services/accounts.ts",
];
function read(rel) {
  return fs.readFileSync(path.join(project, rel), "utf8").replace(/\r\n/g, "\n");
}
function replaceOnce(text, old, next, label) {
  if (text.includes(next) && !text.includes(old)) return text;
  if (text.split(old).length !== 2) throw new Error(`Cannot safely match ${label}; inspect your local file.`);
  return text.replace(old, next);
}
const pkg = JSON.parse(read("package.json"));
if (pkg.name !== "futurex-exhibitor-connect") throw new Error("Wrong project directory.");
if (!/^[~^]?9\./.test(pkg.dependencies?.mongoose || "")) throw new Error("Install and verify Mongoose 9 before applying.");
for (const rel of runtime) {
  const content = fs.readFileSync(path.join(bundle, "files", rel), "utf8");
  // Guard against blindly overwriting the user's edited source snapshots.
  const baseline = path.join(bundle, "baseline", rel);
  if (fs.existsSync(baseline)) {
    const clean = (s) => s.replace(/\r\n/g, "\n").replace(/^\uFEFF/, "").trim();
    const current = read(rel);
    if (clean(current) !== clean(fs.readFileSync(baseline, "utf8")) && clean(current) !== clean(content)) {
      throw new Error(`${rel} differs from supplied source; merge the replacement manually.`);
    }
  } else if (fs.existsSync(path.join(project, rel)) && read(rel).trim() !== content.trim()) {
    throw new Error(`${rel} already exists and differs; merge manually.`);
  }
  changes.set(rel, content);
}
let wrangler = read("wrangler.jsonc");
wrangler = replaceOnce(wrangler, '"main": ".open-next/worker.js"', '"main": "./worker-entry.mjs"', "wrangler main");
if (!/"CF_REQUEST_DB"\s*:\s*"true"/.test(wrangler)) {
  if (/"CF_REQUEST_DB"\s*:/.test(wrangler)) throw new Error("CF_REQUEST_DB already exists with another value.");
  wrangler = replaceOnce(wrangler, '"vars": {', '"vars": {\n    "CF_REQUEST_DB": "true",', "wrangler vars");
}
changes.set("wrangler.jsonc", wrangler);
const authPath = "tests/integration/auth.test.ts";
let auth = read(authPath);
const filter = /const filter = \{\s*role: "admin",\s*status: \{\s*\$ne: "deactivated",?\s*\},?\s*\}(?!\s*as const)\s*;/g;
if (!/const filter = \{\s*role: "admin",\s*status: \{\s*\$ne: "deactivated",?\s*\},?\s*\}\s+as const;/.test(auth)) {
  if ([...auth.matchAll(filter)].length !== 1) throw new Error("Cannot safely locate the admin-cap filter.");
  auth = auth.replace(filter, (m) => m.replace(/\s*;$/, " as const;"));
}
changes.set(authPath, auth);
const unitPath = "tests/unit/text-sanitize.test.ts";
let unit = read(unitPath);
const oldUnit = `  it("accepts exactly 30 non-space characters and rejects 31", () => {
    const thirty = "ABCDEFGHIJ KLMNOPQRST UVWXYZ1234"; // 30 non-space
    expect(validateFascia(thirty).ok).toBe(true);
    const thirtyOne = thirty + "5";
    const r = validateFascia(thirtyOne);
    expect(r.ok).toBe(false);
  });`;
const newUnit = `  it("accepts exactly 60 non-space characters and rejects 61", () => {
    const sixty = "ABCDEFGHIJ KLMNOPQRST UVWXYZ1234 ".repeat(2).trim();
    expect(sixty.replace(/\\s/g, "")).toHaveLength(60);
    expect(validateFascia(sixty).ok).toBe(true);
    expect(validateFascia(sixty + "5").ok).toBe(false);
  });`;
unit = replaceOnce(unit, oldUnit, newUnit, "unit fascia test");
changes.set(unitPath, unit);
const modulesPath = "tests/integration/modules.test.ts";
let modules = read(modulesPath);
const oldModules = `  it("accepts 30 non-space characters and rejects 31", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_shell" });
    await save(e, "fascia", { name: "abcdefghij klmnopqrst uvwxyz1234" });
    await submit(e, "fascia");
    const v = await getModuleView(e, "fascia");
    expect(v.status).toBe("submitted");
    expect(v.submitted?.name).toBe("abcdefghij klmnopqrst uvwxyz1234");
    await save(e, "fascia", { name: "abcdefghij klmnopqrst uvwxyz12345" });
    await expect(submit(e, "fascia")).rejects.toMatchObject({ code: "validation" });
  });`;
const newModules = `  it("accepts 60 non-space characters and rejects 61", async () => {
    const e = await makeExhibitor(admin, { scheme: "indoor_shell" });
    const sixty = "abcdefghij klmnopqrst uvwxyz1234 ".repeat(2).trim();
    expect(sixty.replace(/\\s/g, "")).toHaveLength(60);
    await save(e, "fascia", { name: sixty });
    await submit(e, "fascia");
    const v = await getModuleView(e, "fascia");
    expect(v.status).toBe("submitted");
    expect(v.submitted?.name).toBe(sixty);
    await save(e, "fascia", { name: sixty + "5" });
    await expect(submit(e, "fascia")).rejects.toMatchObject({ code: "validation" });
  });`;
modules = replaceOnce(modules, oldModules, newModules, "integration fascia test");
changes.set(modulesPath, modules);
const reportsPath = "tests/integration/reports-comms.test.ts";
let reports = read(reportsPath);
const oldReport = `    expect(totals[1]).toBe("Black Leather Chair");
    expect(totals[3]).toBe(4);
    expect(totals[4]).toBe("3200.00");`;
const newReport = `    expect(totals[1]).toBe("INR");
    expect(totals[2]).toBe("Black Leather Chair");
    expect(totals[3]).toBe("800.00");
    expect(totals[4]).toBe(4);
    expect(totals[5]).toBe("3200.00");`;
reports = replaceOnce(reports, oldReport, newReport, "furniture report columns");
changes.set(reportsPath, reports);
const scopeTestPath = "tests/integration/request-db.test.ts";
const scopeTest = fs.readFileSync(path.join(bundle, "files", scopeTestPath), "utf8");
if (fs.existsSync(path.join(project, scopeTestPath)) && read(scopeTestPath).trim() !== scopeTest.trim()) {
  throw new Error(`${scopeTestPath} already exists; merge manually.`);
}
changes.set(scopeTestPath, scopeTest);
console.log(`${apply ? "Applying" : "Dry run"}: ${changes.size} files in ${project}`);
for (const [rel, content] of changes) {
  console.log(rel);
  if (apply) {
    const dest = path.join(project, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, "utf8");
  }
}
if (!apply) console.log("No files modified. Run again with --apply after reviewing the listed files.");
