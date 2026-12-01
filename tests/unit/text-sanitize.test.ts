import { describe, expect, it } from "vitest";
import { normalizeFascia, validateFascia, wordCount } from "@/lib/text";
import { contentDisposition, escapeSpreadsheetCell, redact, safeHttpsUrl, sanitizeFilename } from "@/lib/sanitize";
import { parseISTLocal, toISTLocalInput, formatIST } from "@/lib/dates";
import { validateSubmit, parseDraft, emptyModuleData } from "@/lib/schemas";

describe("fascia", () => {
  it("accepts exactly 60 non-space characters and rejects 61", () => {
    const sixty = "ABCDEFGHIJ KLMNOPQRST UVWXYZ1234 ".repeat(2).trim();
    expect(sixty.replace(/\s/g, "")).toHaveLength(60);
    expect(validateFascia(sixty).ok).toBe(true);
    expect(validateFascia(sixty + "5").ok).toBe(false);
  });
  it("uppercases and collapses whitespace", () => {
    expect(normalizeFascia("  fluido   sense pvt ltd ")).toBe("FLUIDO SENSE PVT LTD");
    const r = validateFascia("acme & sons (india)");
    expect(r.ok && r.value).toBe("ACME & SONS (INDIA)");
  });
  it("rejects empty and symbols/emoji", () => {
    expect(validateFascia("   ").ok).toBe(false);
    expect(validateFascia("ACME ★").ok).toBe(false);
  });
});

describe("word count", () => {
  it("counts words separated by any whitespace", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("  one two\nthree\tfour ")).toBe(4);
  });
});

describe("spreadsheet injection", () => {
  it("prefixes formula triggers", () => {
    expect(escapeSpreadsheetCell("=HYPERLINK(\"http://x\",\"y\")")).toBe("'=HYPERLINK(\"http://x\",\"y\")");
    expect(escapeSpreadsheetCell("+91 98100")).toBe("'+91 98100");
    expect(escapeSpreadsheetCell("-5")).toBe("'-5");
    expect(escapeSpreadsheetCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeSpreadsheetCell("\tcmd")).toBe("'\tcmd");
    expect(escapeSpreadsheetCell("Normal text")).toBe("Normal text");
    expect(escapeSpreadsheetCell(42)).toBe(42);
  });
});

describe("filenames and urls", () => {
  it("sanitizes path traversal and odd characters", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("..\\..\\boot.ini")).toBe("boot.ini");
    expect(sanitizeFilename("my\"design<>.pdf")).toBe("my_design__.pdf");
    expect(sanitizeFilename("")).toBe("file");
    expect(contentDisposition("a b.pdf")).toContain("filename*=UTF-8''a%20b.pdf");
  });
  it("accepts https links only", () => {
    expect(safeHttpsUrl("https://youtu.be/abc")).toBe("https://youtu.be/abc");
    expect(safeHttpsUrl("http://example.com")).toBeNull();
    expect(safeHttpsUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpsUrl("https://user:pw@example.com")).toBeNull();
    expect(safeHttpsUrl("https://localhost/x")).toBeNull();
  });
  it("redacts secrets", () => {
    expect(redact({ email: "a@b.c", password: "x", nested: { tokenHash: "y" } })).toEqual({ email: "a@b.c", password: "[redacted]", nested: { tokenHash: "[redacted]" } });
  });
});

describe("IST dates", () => {
  it("round-trips datetime-local values entered in IST", () => {
    const d = parseISTLocal("2027-01-07T10:30");
    expect(d?.toISOString()).toBe("2027-01-07T05:00:00.000Z");
    expect(toISTLocalInput(d)).toBe("2027-01-07T10:30");
    expect(formatIST(d)).toContain("IST");
  });
});

describe("module submit validation", () => {
  const ctx = { scheme: "indoor_bare" as const, badgeCap: 2, indoorMaxHeightFeet: 10 };
  it("enforces indoor 10 ft height", () => {
    const d = { ...emptyModuleData("design"), fabricatorType: "self" as const, designPdfAssetId: "a".repeat(24), heightFeet: "10.5", declarationAccepted: true };
    expect(validateSubmit("design", d, ctx).some((e) => e.path === "heightFeet")).toBe(true);
    expect(validateSubmit("design", { ...d, heightFeet: "10" }, ctx)).toEqual([]);
    expect(validateSubmit("design", { ...d, heightFeet: "14" }, { ...ctx, scheme: "outdoor_bare" })).toEqual([]);
  });
  it("enforces badge cap", () => {
    const d = { persons: [1, 2, 3].map((i) => ({ name: `P${i}`, designation: "Engineer" })) };
    expect(validateSubmit("badges", d, ctx).length).toBeGreaterThan(0);
    expect(validateSubmit("badges", { persons: d.persons.slice(0, 2) }, ctx)).toEqual([]);
  });
  it("enforces 50 word limit on catalogue text", () => {
    const words = Array.from({ length: 51 }, (_, i) => `w${i}`).join(" ");
    const d = { ...emptyModuleData("catalogue"), representation: "principal" as const, productsDescription: words, productsDisplayed: "Pumps", logoAssetId: "b".repeat(24) };
    expect(validateSubmit("catalogue", d, ctx).some((e) => e.path === "productsDescription")).toBe(true);
  });
  it("machinery has no Live Demonstration fields and legacy records validate cleanly", () => {
    // Pre-Phase 2 record: live demo selected with empty demo details, single arrivalAt, unloadingOther.
    const parsed = parseDraft("machinery", {
      items: [
        { name: "Drill", quantity: "1", length: "2", width: "1", height: "2", weight: "500", arrivalAt: "2027-01-03T10:00", unloading: "other", unloadingOther: "Hydra crane", liveDemo: true, demo: { movingParts: "" } },
      ],
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const item = parsed.data.items[0] as Record<string, unknown>;
    expect(item.liveDemo).toBeUndefined();
    expect(item.demo).toBeUndefined();
    expect(item.arrivalAt).toBeUndefined();
    expect(item).toMatchObject({ arrivalDate: "2027-01-03", arrivalTime: "10:00", handlingDetails: "Hydra crane" });
    expect(validateSubmit("machinery", parsed.data, ctx)).toEqual([]);
  });

  it("machinery requires an arrival date; time is optional but must be valid", () => {
    const base = { name: "Pump", quantity: "2", length: "1", width: "1", height: "1", weight: "200" };
    const missing = parseDraft("machinery", { items: [base] });
    expect(missing.ok && validateSubmit("machinery", missing.data, ctx).some((e) => e.path === "items.0.arrivalDate")).toBe(true);
    const badTime = parseDraft("machinery", { items: [{ ...base, arrivalDate: "2027-01-03", arrivalTime: "25:00" }] });
    expect(badTime.ok && validateSubmit("machinery", badTime.data, ctx).some((e) => e.path === "items.0.arrivalTime")).toBe(true);
    const ok = parseDraft("machinery", { items: [{ ...base, arrivalDate: "2027-01-03" }] });
    expect(ok.ok && validateSubmit("machinery", ok.data, ctx)).toEqual([]);
  });
});
