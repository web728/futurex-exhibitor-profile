import { describe, expect, it } from "vitest";
import {
  badgeCap,
  computeFurnitureTotals,
  computePowerTotals,
  defaultBadgeCap,
  needsTechnicalReview,
  parseKwToCentis,
  reconcilePassItems,
  shellFacilities,
  type ShellBand,
} from "@/lib/calc";
import { divRoundHalfUp, formatINR, gstPaise, rupeesToPaise } from "@/lib/money";

const rates = { singlePhasePaisePerKw: rupeesToPaise(3000), threePhasePaisePerKw: rupeesToPaise(4000) };

describe("money", () => {
  it("converts rupees to paise without float drift", () => {
    expect(rupeesToPaise(800)).toBe(80000);
    expect(rupeesToPaise("0.1")).toBe(10);
    expect(rupeesToPaise("2500.55")).toBe(250055);
  });
  it("rounds GST half-up to the paisa", () => {
    expect(gstPaise(410000, 1800)).toBe(73800);
    // 0.18 * 25 paise = 4.5 → 5
    expect(gstPaise(25, 1800)).toBe(5);
    // 0.18 * 2 paise = 0.36 → 0
    expect(gstPaise(2, 1800)).toBe(0);
    expect(divRoundHalfUp(15, 10)).toBe(2);
    expect(divRoundHalfUp(14, 10)).toBe(1);
  });
  it("formats INR", () => {
    expect(formatINR(483800)).toContain("4,838.00");
  });
});

describe("furniture", () => {
  it("2 chairs + glass round table = 4100 + GST 738 = 4838", () => {
    const t = computeFurnitureTotals(
      [
        { itemId: "a", name: "Black Leather Chair", unitPricePaise: rupeesToPaise(800), qty: 2 },
        { itemId: "b", name: "Glass Round Table", unitPricePaise: rupeesToPaise(2500), qty: 1 },
        { itemId: "c", name: "Shelf", unitPricePaise: rupeesToPaise(1000), qty: 0 },
      ],
      1800,
    );
    expect(t.subtotalPaise).toBe(410000);
    expect(t.gstPaise).toBe(73800);
    expect(t.totalPaise).toBe(483800);
    expect(t.lines).toHaveLength(2);
  });
  it("rejects fractional quantities", () => {
    expect(() => computeFurnitureTotals([{ itemId: "a", name: "x", unitPricePaise: 100, qty: 1.5 }], 1800)).toThrow();
  });
});

describe("power", () => {
  it("single phase 1 buildup + 7 show = 24000 + GST 4320 = 28320, no day multiplier", () => {
    const t = computePowerTotals({ single: { buildupKw: "1", showKw: "7" } }, rates, 1800);
    expect(t.single.totalCentiKw).toBe(800);
    expect(t.single.amountPaise).toBe(rupeesToPaise(24000));
    expect(t.subtotalPaise).toBe(rupeesToPaise(24000));
    expect(t.gstPaise).toBe(rupeesToPaise(4320));
    expect(t.totalPaise).toBe(rupeesToPaise(28320));
  });
  it("mixed phases with decimals: sums each phase then multiplies once", () => {
    const t = computePowerTotals({ single: { buildupKw: "2.5", showKw: "1.25" }, three: { buildupKw: "4", showKw: "6.5" } }, rates, 1800);
    expect(t.single.amountPaise).toBe(rupeesToPaise(11250));
    expect(t.three.amountPaise).toBe(rupeesToPaise(42000));
    expect(t.subtotalPaise).toBe(rupeesToPaise(53250));
    expect(t.gstPaise).toBe(rupeesToPaise(9585));
    expect(t.totalPaise).toBe(rupeesToPaise(62835));
  });
  it("rounds fractional rupee rates half-up", () => {
    const t = computePowerTotals({ single: { buildupKw: "0.01", showKw: "0" } }, { singlePhasePaisePerKw: 50, threePhasePaisePerKw: 0 }, 1800);
    expect(t.single.amountPaise).toBe(1); // 0.5 paise → 1
  });
  it("rejects more than 2 decimals or negatives", () => {
    expect(() => parseKwToCentis("1.234")).toThrow();
    expect(() => parseKwToCentis("-1")).toThrow();
    expect(parseKwToCentis("")).toBe(0);
  });
});

describe("badges", () => {
  it("ceil(area*2/9)", () => {
    expect(defaultBadgeCap(9)).toBe(2);
    expect(defaultBadgeCap(12)).toBe(3);
    expect(defaultBadgeCap(18)).toBe(4);
    expect(defaultBadgeCap(36)).toBe(8);
    expect(defaultBadgeCap(13.5)).toBe(3);
    expect(defaultBadgeCap(0)).toBe(0);
  });
  it("admin override wins", () => {
    expect(badgeCap(9, 5)).toBe(5);
    expect(badgeCap(9, null)).toBe(2);
    expect(badgeCap(9, 0)).toBe(0);
  });
});

describe("shell facilities", () => {
  const bands: ShellBand[] = [
    { minArea: 9, maxArea: 12, table: 1, chair: 2, spotlight: 3, dustbin: 1, socket: 1, provisional: false },
    { minArea: 15, maxArea: 18, table: 2, chair: 4, spotlight: 6, dustbin: 2, socket: 2, provisional: false },
    { minArea: 20, maxArea: 36, table: 3, chair: 6, spotlight: 12, dustbin: 3, socket: 3, provisional: false },
    { minArea: 45, maxArea: 45, table: 4, chair: 8, spotlight: 15, dustbin: 4, socket: 4, provisional: true },
  ];
  it("matches bands inclusively", () => {
    const r = shellFacilities(12, bands);
    expect(r.status).toBe("matched");
    if (r.status === "matched") expect(r.allocation.chair).toBe(2);
    const p = shellFacilities(45, bands);
    expect(p.status === "matched" && p.provisional).toBe(true);
  });
  it("unmatched sizes require admin allocation; override wins", () => {
    expect(shellFacilities(13, bands).status).toBe("unmatched");
    expect(shellFacilities(19, bands).status).toBe("unmatched");
    expect(shellFacilities(13, bands, { table: 1, chair: 2, spotlight: 4, dustbin: 1, socket: 1 }).status).toBe("override");
  });
});

describe("machinery technical review", () => {
  it("flags indoor items above 3 m in any unit", () => {
    expect(needsTechnicalReview({ placement: "indoor", height: 3.1, dimensionUnit: "m" })).toBe(true);
    expect(needsTechnicalReview({ placement: "indoor", height: 3, dimensionUnit: "m" })).toBe(false);
    expect(needsTechnicalReview({ placement: "indoor", height: 3500, dimensionUnit: "mm" })).toBe(true);
    expect(needsTechnicalReview({ placement: "indoor", height: 10, dimensionUnit: "ft" })).toBe(true);
    expect(needsTechnicalReview({ placement: "outdoor", height: 8, dimensionUnit: "m" })).toBe(false);
  });
});

describe("pass reconciliation", () => {
  it("reports missing, quantity differences and extras", () => {
    const w = reconcilePassItems(
      [
        { description: "Pump", qty: 2, unit: "pcs" },
        { description: "Brochures", qty: 10, unit: "box" },
        { description: "Banner", qty: 1, unit: "pcs" },
      ],
      [
        { description: "pump", qty: 2, unit: "PCS" },
        { description: "Brochures", qty: 4, unit: "box" },
        { description: "Sample kit", qty: 1, unit: "pcs" },
      ],
    );
    expect(w.map((x) => x.kind).sort()).toEqual(["missing_on_exit", "not_on_entry", "quantity_differs"]);
  });
});
