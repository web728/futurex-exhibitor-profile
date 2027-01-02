import { describe, expect, it } from "vitest";
import { DEFAULT_COURIER_SERVICE, withDefaultCourier } from "@/lib/courier-service";
import { serviceEntrySchema } from "@/lib/schemas";

describe("editable courier service", () => {
  it("seeds a valid published row for legacy configs without replacing logistics", () => {
    const current = { ...DEFAULT_COURIER_SERVICE, category: "logistics" as const, name: "Freight" };
    const result = withDefaultCourier([current]);
    expect(result).toEqual([current, DEFAULT_COURIER_SERVICE]);
    expect(serviceEntrySchema.safeParse(result[1]).success).toBe(true);
  });
  it("preserves edited and unpublished entries and does not resurrect deleted entries", () => {
    const edited = { ...DEFAULT_COURIER_SERVICE, published: false, contactName: "New Contact" };
    expect(withDefaultCourier([edited])).toEqual([edited]);
    expect(withDefaultCourier([], true)).toEqual([]);
  });
});
