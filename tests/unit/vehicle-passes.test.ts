import { describe, expect, it } from "vitest";
import { vehicleInventory, validVehiclePassQuantity, vehiclePassKey } from "@/lib/vehicle-passes";
import { passDraftSchema } from "@/lib/schemas";
import { reconcilePassItems } from "@/lib/calc";

const item = (description: string, qty: string) => ({ description, qty, unit: "pcs", serial: "", remarks: "" });
const p = (id: string, status: string, items: ReturnType<typeof item>[]) => ({ _id: id, status, submitted: passDraftSchema.parse({ items }) });

describe("vehicle passes", () => {
  it("validates totals and preserves legacy slot key while assigning unique additional keys", () => {
    expect([0, 1, 3, 50, 51, 1.5, "3", NaN].map(validVehiclePassQuantity)).toEqual([false,true,true,true,false,false,false,false]);
    expect(vehiclePassKey("c", "material_entry", 1)).toBe("c:material_entry");
    expect(new Set([vehiclePassKey("c", "material_entry", 2), vehiclePassKey("c", "exit", 2), vehiclePassKey("c", "material_entry", 3)]).size).toBe(3);
  });
  it("sums split vehicle loads and excludes the current pass and invalid approvals", () => {
    const context = vehicleInventory(
      [p("e1", "approved", [item("Pump","2")]), p("e2","submitted",[item("Pump","3")]), p("e3","revoked",[item("Pump","7")])],
      [p("x1","approved",[item("Pump","2")]), p("x2","submitted",[item("Pump","99")]), p("x3","rejected",[item("Pump","4")])],
      "x2",
    );
    expect(context.entryItems.map(x => x.qty)).toEqual(["2","3"]);
    expect(context.otherExitItems.map(x => x.qty)).toEqual(["2"]);
    const numeric = (xs: typeof context.entryItems) => xs.map(x => ({ ...x, qty: Number(x.qty) }));
    expect(reconcilePassItems(numeric(context.entryItems), numeric([...context.otherExitItems, item("Pump","3")]))).toEqual([]);
    expect(reconcilePassItems(numeric(context.entryItems), numeric([...context.otherExitItems, item("Pump","4")]))[0]).toMatchObject({ entryQty: 5, exitQty: 6 });
  });
  it("keeps old vehicle-less drafts usable and records a vehicle type", () => {
    expect(passDraftSchema.parse({ items: [] }).vehicleType).toBe("");
    expect(passDraftSchema.parse({ vehicleType: "Truck" }).vehicleType).toBe("Truck");
  });
});
