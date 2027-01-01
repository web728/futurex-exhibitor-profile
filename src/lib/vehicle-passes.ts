import type { PassDraft } from "./schemas";

export const MAX_VEHICLE_PASSES = 50;
export type VehiclePassType = "material_entry" | "exit";

export function validVehiclePassQuantity(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_VEHICLE_PASSES;
}

/** Keep existing slot 1 keys so legacy pass numbers and QR approvals are never replaced. */
export function vehiclePassKey(companyId: string, type: VehiclePassType, slot: number) {
  return slot === 1 ? `${companyId}:${type}` : `${companyId}:${type}:vehicle:${slot}`;
}

interface InventoryPass {
  _id: { toString(): string } | string;
  status: string;
  submitted: PassDraft | null;
}

/** Compare company totals rather than comparing one outgoing truck with all incoming trucks. */
export function vehicleInventory(entries: InventoryPass[], exits: InventoryPass[], currentExitId: string) {
  const active = (p: InventoryPass) => p.status === "approved" || p.status === "submitted";
  return {
    entryItems: entries.filter(active).flatMap(p => p.submitted?.items ?? []),
    otherExitItems: exits.filter(p => p._id.toString() !== currentExitId && active(p)).flatMap(p => p.submitted?.items ?? []),
  };
}
