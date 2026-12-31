import { describe, expect, it } from "vitest";
import { revisionHistory, revisionAssetIds, snapshotRows } from "@/lib/revision-history";
import { computeFurnitureTotals } from "@/lib/calc";

const chair = "aaaaaaaaaaaaaaaaaaaaaaaa";
const table = "bbbbbbbbbbbbbbbbbbbbbbbb";
const light = "cccccccccccccccccccccccc";

function furniture(revision: number, lines: { itemId: string; name: string; qty: number; unitPricePaise: number }[]) {
  return { revision, action: "submitted", data: { lines: lines.map(({ itemId, qty }) => ({ itemId, qty })) },
    totals: { ...computeFurnitureTotals(lines, 1800), currency: "INR", snapshotAt: "irrelevant" } };
}

describe("revision history", () => {
  it("shows saved furniture quantities and rates instead of current catalogue, with added, changed and removed items", () => {
    const v1 = furniture(1, [{ itemId: chair, name: "Chair", qty: 2, unitPricePaise: 50000 }, { itemId: table, name: "Table", qty: 1, unitPricePaise: 100000 }]);
    const v2 = furniture(2, [{ itemId: light, name: "Spotlight", qty: 3, unitPricePaise: 20000 }, { itemId: chair, name: "Chair", qty: 5, unitPricePaise: 50000 }]);
    const [latest, first] = revisionHistory("furniture", [v1, v2], { furniture: { [chair]: "New title" } });
    expect(latest.rows).toContainEqual(expect.objectContaining({ label: "Chair · Quantity", value: "5" }));
    expect(latest.rows).toContainEqual(expect.objectContaining({ label: "Chair · Unit Price", value: "₹500.00" }));
    expect(latest.changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "Chair · Quantity", kind: "Changed", before: "2", after: "5" }),
      expect.objectContaining({ label: "Table · Quantity", kind: "Removed", before: "1", after: null }),
      expect.objectContaining({ label: "Spotlight · Quantity", kind: "Added", before: null, after: "3" }),
      expect.objectContaining({ label: "Total", kind: "Changed" }),
    ]));
    expect(first.changes).toBeNull();
    expect(first.rows).toContainEqual(expect.objectContaining({ label: "Chair · Quantity", value: "2" }));
  });
  it("does not count changed order or timestamps as furniture changes", () => {
    const a = { itemId: chair, name: "Chair", qty: 1, unitPricePaise: 100 };
    const b = { itemId: table, name: "Table", qty: 2, unitPricePaise: 200 };
    expect(revisionHistory("furniture", [furniture(2, [b, a]), furniture(1, [a,b])])[0].changes).toEqual([]);
  });
  it("handles Not Required and unavailable or missing preceding revisions", () => {
    const v1 = furniture(1, [{ itemId: chair, name: "Chair", qty: 1, unitPricePaise: 100 }]);
    const v2 = { revision: 2, action: "not_required", data: null };
    expect(revisionHistory("furniture", [v2, v1])[0].changes).toContainEqual(expect.objectContaining({ kind: "Removed", label: "Chair · Quantity" }));
    expect(revisionHistory("furniture", [v2, { ...v1, data: null }])[0].changes).toBeNull();
    expect(revisionHistory("furniture", [{ ...v1, revision: 3 }, v1])[0].changes).toBeNull();
    expect(snapshotRows("furniture", v2)).toEqual([{ key: "status", label: "Selection", value: "Not Required" }]);
  });
  it("compares replacement files even when their original names match and does not show raw IDs", () => {
    const revisions = [{ revision: 2, action: "admin_edit", data: { logoAssetId: table } }, { revision: 1, action: "submitted", data: { logoAssetId: chair } }];
    const entries = revisionHistory("catalogue", revisions, { assets: { [chair]: "logo.png", [table]: "logo.png" } });
    expect(entries[0].changes).toContainEqual(expect.objectContaining({ label: "Company Logo", before: "logo.png", after: "logo.png (file replaced)" }));
    expect(snapshotRows("catalogue", revisions[0])?.[0].value).toBe("Attachment (filename unavailable)");
    expect(revisionAssetIds(revisions)).toEqual([table, chair]);
  });
  it("supports all other module and pass fields, omitting internal metadata", () => {
    const examples = [
      ["fascia", { name: "ABC" }, "Fascia Name", "ABC"],
      ["power", { single: { buildupKw: "2" } }, "Single Phase · Build-up", "2 kW"],
      ["design", { heightFeet: "10", declaration: { userId: "secret", termsVersion: "v1" } }, "Maximum Stand Height", "10 ft"],
      ["machinery", { items: [{ name: "Pump", quantity: "2" }] }, "Machine 1 · Name / Model", "Pump"],
      ["badges", { persons: [{ name: "Person", designation: "Manager" }] }, "Person 1 · Designation", "Manager"],
      ["possession", { representativeName: "Representative" }, "Representative Name", "Representative"],
      ["pass", { items: [{ description: "Pump", qty: "3" }] }, "Item 1 · Quantity", "3"],
    ] as const;
    for (const [subject, data, label, value] of examples) {
      const rows = snapshotRows(subject, { revision: 1, action: "submitted", data: { ...data, storageKey: "secret" } });
      expect(rows).toContainEqual(expect.objectContaining({ label, value }));
      expect(JSON.stringify(rows)).not.toContain("secret");
    }
  });
});
