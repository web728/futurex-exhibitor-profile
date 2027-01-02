import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { parseBadgeWorkbook } from "@/server/services/badge-import";
import { mergeBadgePersons } from "@/lib/badge-import";
import { badgeCap } from "@/lib/calc";
import { badgesDraft, validateSubmit } from "@/lib/schemas";

describe("badge allocation and Excel import", () => {
  it("accepts 5 after increasing entitlement from 2, but rejects a sixth", () => {
    const data = badgesDraft.parse({ persons: Array.from({ length: 5 }, (_, i) => ({ name: `Person ${i}`, designation: "Manager" })) });
    const input = { scheme: "indoor_shell" as const, badgeCap: badgeCap(9, null), indoorMaxHeightFeet: 10 };
    expect(input.badgeCap).toBe(2);
    expect(validateSubmit("badges", data, input)).not.toHaveLength(0);
    expect(validateSubmit("badges", data, { ...input, badgeCap: badgeCap(9, 5) })).toEqual([]);
    data.persons.push({ name: "Sixth", designation: "Manager" });
    expect(validateSubmit("badges", data, { ...input, badgeCap: 5 })).not.toHaveLength(0);
  });
  it("reads headerless data, rich text company cells and grouped rows", async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Badges");
    sheet.addRow(["Company A", "First", "Manager"]);
    sheet.addRow([{ richText: [{ text: "Company " }, { text: "B" }] }, "Second", "Sales"]);
    sheet.addRow(["Company B", "Third", "Sales"]);
    const groups = await parseBadgeWorkbook(Buffer.from(await book.xlsx.writeBuffer()));
    expect(groups.map(g => [g.company, g.persons.length])).toEqual([["Company A", 1], ["Company B", 2]]);
    expect(groups[1].persons[0]).toEqual({ name: "Second", designation: "Sales" });
    const existing = [{ name: "Existing", designation: "Manager" }, { name: " second ", designation: "Sales" }, { name: "", designation: "" }];
    const merged = mergeBadgePersons(existing, groups[1].persons);
    expect(merged).toHaveLength(3);
    expect(merged[0]).toEqual(existing[0]);
    expect(merged[2].name).toBe("Third");
  });
  it("rejects incomplete rows instead of silently skipping them", async () => {
    const book = new ExcelJS.Workbook(); book.addWorksheet("Badges").addRow(["Company", "Name", ""]);
    await expect(parseBadgeWorkbook(Buffer.from(await book.xlsx.writeBuffer()))).rejects.toThrow(/Row 1/);
  });
});
