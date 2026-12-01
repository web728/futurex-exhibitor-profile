import { describe, expect, it } from "vitest";
import { currencyForCountry, selectedRate, snapshotCurrency, formatMoney } from "@/lib/currency";
describe("dual currency", () => {
  it("uses INR for India and USD for international companies", () => {
    expect(currencyForCountry(" INDIA ")).toBe("INR");
    expect(currencyForCountry("United States")).toBe("USD");
  });
  it("does not substitute INR for missing USD prices", () => {
    expect(selectedRate(80000, undefined, "USD")).toBeNull();
    expect(selectedRate(80000, 0, "USD")).toBe(0);
    expect(selectedRate(80000, 1500, "USD")).toBe(1500);
  });
  it("preserves legacy INR snapshots and formats cents", () => {
    expect(snapshotCurrency(undefined)).toBe("INR");
    expect(snapshotCurrency("USD")).toBe("USD");
    expect(formatMoney(1500, "USD")).toBe("$15.00");
  });
});
