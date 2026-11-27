import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const ROOT = path.resolve(__dirname, "../..");
const SHIPPED = ["src", "public", "scripts"];
const TEXT = /\.(ts|tsx|js|mjs|css|json|svg|md|txt|html)$/i;

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (TEXT.test(e.name)) out.push(p);
  }
  return out;
}

describe("no bank details in shipped code or assets", () => {
  const files = SHIPPED.flatMap((d) => walk(path.join(ROOT, d)));
  it("scans a meaningful number of files", () => {
    expect(files.length).toBeGreaterThan(50);
  });
  it("contains no IFSC codes, SWIFT/BIC codes, account-number labels or long digit runs", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const t = fs.readFileSync(f, "utf8");
      if (/\b[A-Z]{4}0[A-Z0-9]{6}\b/.test(t))
        offenders.push(`${f}: IFSC-like code`);
      if (/\b[A-Z]{4}IN[A-Z0-9]{2}(?:[A-Z0-9]{3})?\b/.test(t))
        offenders.push(`${f}: SWIFT-like code`);
      if (/A\/C\s*No|account\s*no\.?\s*[:\-]|swift\s*code|RTGS\/NEFT/i.test(t))
        offenders.push(`${f}: bank label`);
      if (/(?<![\w.])\d{11,18}(?![\w.])/.test(t))
        offenders.push(`${f}: long digit run`);
    }
    expect(offenders).toEqual([]);
  });
});

describe("official logos are the supplied files, unchanged", () => {
  const hash = (p: string) =>
    createHash("sha256")
      .update(fs.readFileSync(path.join(ROOT, p)))
      .digest("hex")
      .toUpperCase();
  it("event logo", () => {
    expect(hash("public/brand/5th-Odisha-mining.png")).toBe(
      "B3C87F7CC9CBE81E5F7DBB2B90541DD80E7C2DDB9FC6340811FDC5BD53EFECA1",
    );
  });
  it("organiser logo", () => {
    expect(hash("public/brand/organizer-logo.png")).toBe(
      "B5331A1A09632B120D9FA3640F1756346E0B58418DD8F033E407CD6B130B5406",
    );
  });
  it("private reference documents are not inside public/", () => {
    const pub = walk(path.join(ROOT, "public")).concat(
      fs.readdirSync(path.join(ROOT, "public")),
    );
    expect(
      pub.some(
        (f) => /\.(pdf|docx)$/i.test(f) || /5th mining|futurex\.png/i.test(f),
      ),
    ).toBe(false);
  });
});
