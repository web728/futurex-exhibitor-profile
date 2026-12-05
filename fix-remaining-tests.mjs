
import fs from "node:fs";
import path from "node:path";

const project = path.resolve(process.argv[2] || process.cwd());
const apply = process.argv.includes("--apply");
const changes = new Map();

function read(rel) {
  return fs
    .readFileSync(path.join(project, rel), "utf8")
    .replace(/\r\n/g, "\n");
}

function replaceOnce(text, old, next, label) {
  if (text.includes(next) && !text.includes(old)) {
    return text;
  }

  if (text.split(old).length !== 2) {
    throw new Error(
      `Cannot safely match ${label}; inspect your local file.`
    );
  }

  return text.replace(old, next);
}

const pkg = JSON.parse(read("package.json"));

if (pkg.name !== "futurex-exhibitor-connect") {
  throw new Error("Wrong project directory.");
}

if (!/^[~^]?9\./.test(pkg.dependencies?.mongoose || "")) {
  throw new Error("Install and verify Mongoose 9 before applying.");
}

// FIX 1: Fascia unit test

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

unit = replaceOnce(
  unit,
  oldUnit,
  newUnit,
  "unit fascia test"
);

changes.set(unitPath, unit);

// FIX 2: Fascia integration test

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

modules = replaceOnce(
  modules,
  oldModules,
  newModules,
  "integration fascia test"
);

changes.set(modulesPath, modules);

// FIX 3: Furniture report currency columns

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

reports = replaceOnce(
  reports,
  oldReport,
  newReport,
  "furniture report columns"
);

changes.set(reportsPath, reports);

// Apply changes only when explicitly requested

console.log(
  `${apply ? "Applying" : "Dry run"}: ${changes.size} files in ${project}`
);

for (const [rel, content] of changes) {
  console.log(rel);

  if (apply) {
    const dest = path.join(project, rel);

    fs.mkdirSync(path.dirname(dest), {
      recursive: true,
    });

    fs.writeFileSync(dest, content, "utf8");
  }
}

if (!apply) {
  console.log(
    "No files modified. Run again with --apply after reviewing the listed files."
  );
}
