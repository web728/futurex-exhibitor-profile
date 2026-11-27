import { divRoundHalfUp, gstPaise, type Paise } from "./money";

// ---------------------------------------------------------------------------
// Furniture
// ---------------------------------------------------------------------------

export interface PricedLine {
  itemId: string;
  name: string;
  unitPricePaise: Paise;
  qty: number;
}

export interface FurnitureTotals {
  lines: (PricedLine & { lineTotalPaise: Paise })[];
  subtotalPaise: Paise;
  gstBps: number;
  gstPaise: Paise;
  totalPaise: Paise;
}

export function computeFurnitureTotals(lines: PricedLine[], gstBps: number): FurnitureTotals {
  const priced = lines
    .filter((l) => l.qty > 0)
    .map((l) => {
      if (!Number.isInteger(l.qty) || l.qty < 0) throw new Error("Quantity must be a whole number");
      if (!Number.isInteger(l.unitPricePaise) || l.unitPricePaise < 0) throw new Error("Unit price must be integer paise");
      return { ...l, lineTotalPaise: l.unitPricePaise * l.qty };
    });
  const subtotalPaise = priced.reduce((s, l) => s + l.lineTotalPaise, 0);
  const gst = gstPaise(subtotalPaise, gstBps);
  return { lines: priced, subtotalPaise, gstBps, gstPaise: gst, totalPaise: subtotalPaise + gst };
}

// ---------------------------------------------------------------------------
// Power — kW handled as integer hundredths ("centi-kW") to avoid float drift.
// ---------------------------------------------------------------------------

/** Parse a kW value with at most 2 decimals into integer hundredths. Empty → 0. */
export function parseKwToCentis(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const s = typeof value === "number" ? String(value) : value.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error("kW must be a non-negative number with at most 2 decimals");
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function centisToKwString(centis: number): string {
  const whole = Math.floor(centis / 100);
  const frac = centis % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}`;
}

export interface PhaseInput {
  buildupKw: string | number | null | undefined;
  showKw: string | number | null | undefined;
}

export interface PhaseTotals {
  buildupCentiKw: number;
  showCentiKw: number;
  totalCentiKw: number;
  ratePaisePerKw: Paise;
  amountPaise: Paise;
}

export interface PowerTotals {
  single: PhaseTotals;
  three: PhaseTotals;
  subtotalPaise: Paise;
  gstBps: number;
  gstPaise: Paise;
  totalPaise: Paise;
}

function phase(input: PhaseInput | undefined, ratePaisePerKw: Paise): PhaseTotals {
  const buildup = parseKwToCentis(input?.buildupKw);
  const show = parseKwToCentis(input?.showKw);
  const total = buildup + show;
  // Sum buildup + show for the phase, then multiply by the rate ONCE (no day multiplier).
  const amount = divRoundHalfUp(total * ratePaisePerKw, 100);
  return { buildupCentiKw: buildup, showCentiKw: show, totalCentiKw: total, ratePaisePerKw, amountPaise: amount };
}

export function computePowerTotals(
  input: { single?: PhaseInput; three?: PhaseInput },
  rates: { singlePhasePaisePerKw: Paise; threePhasePaisePerKw: Paise },
  gstBps: number,
): PowerTotals {
  const single = phase(input.single, rates.singlePhasePaisePerKw);
  const three = phase(input.three, rates.threePhasePaisePerKw);
  const subtotalPaise = single.amountPaise + three.amountPaise;
  const gst = gstPaise(subtotalPaise, gstBps);
  return { single, three, subtotalPaise, gstBps, gstPaise: gst, totalPaise: subtotalPaise + gst };
}

// ---------------------------------------------------------------------------
// Area, badges, shell facilities
// ---------------------------------------------------------------------------

/** Area (m², max 2 decimals) to integer hundredths. */
export function areaToCentis(area: number | string): number {
  const s = typeof area === "number" ? String(area) : area.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error("Area must be a positive number with at most 2 decimals");
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Default badge entitlement: ceil(area × 2 / 9). 9 m² → 2, 12 m² → 3, 18 m² → 4. */
export function defaultBadgeCap(areaSqm: number | null | undefined): number {
  if (!areaSqm || areaSqm <= 0) return 0;
  const c = areaToCentis(areaSqm);
  // ceil(c*2 / 900) using integer maths
  return Math.floor((c * 2 + 899) / 900);
}

export function badgeCap(areaSqm: number | null | undefined, override: number | null | undefined): number {
  if (override !== null && override !== undefined && Number.isInteger(override) && override >= 0) return override;
  return defaultBadgeCap(areaSqm);
}

export interface ShellBand {
  minArea: number;
  maxArea: number;
  table: number;
  chair: number;
  spotlight: number;
  dustbin: number;
  socket: number;
  provisional: boolean;
}

export interface ShellAllocation {
  table: number;
  chair: number;
  spotlight: number;
  dustbin: number;
  socket: number;
}

export type ShellFacilitiesResult =
  | { status: "override"; allocation: ShellAllocation }
  | { status: "matched"; allocation: ShellAllocation; provisional: boolean; band: { minArea: number; maxArea: number } }
  | { status: "unmatched" }
  | { status: "no_area" };

export function shellFacilities(
  areaSqm: number | null | undefined,
  bands: ShellBand[],
  override?: ShellAllocation | null,
): ShellFacilitiesResult {
  if (override) return { status: "override", allocation: override };
  if (!areaSqm || areaSqm <= 0) return { status: "no_area" };
  const a = areaToCentis(areaSqm);
  const band = bands.find((b) => a >= areaToCentis(b.minArea) && a <= areaToCentis(b.maxArea));
  if (!band) return { status: "unmatched" };
  return {
    status: "matched",
    provisional: band.provisional,
    band: { minArea: band.minArea, maxArea: band.maxArea },
    allocation: { table: band.table, chair: band.chair, spotlight: band.spotlight, dustbin: band.dustbin, socket: band.socket },
  };
}

// ---------------------------------------------------------------------------
// Machinery
// ---------------------------------------------------------------------------

export function toMetres(value: number, unit: "m" | "mm" | "ft"): number {
  if (unit === "m") return value;
  if (unit === "mm") return value / 1000;
  return value * 0.3048;
}

export const INDOOR_MACHINERY_REVIEW_HEIGHT_M = 3;

export function needsTechnicalReview(item: { placement: "indoor" | "outdoor"; height?: number | null; dimensionUnit: "m" | "mm" | "ft" }): boolean {
  if (item.placement !== "indoor" || item.height === null || item.height === undefined) return false;
  return toMetres(item.height, item.dimensionUnit) > INDOOR_MACHINERY_REVIEW_HEIGHT_M;
}

// ---------------------------------------------------------------------------
// Pass reconciliation
// ---------------------------------------------------------------------------

export interface PassItem {
  description: string;
  qty: number;
  unit: string;
  serial?: string | null;
  remarks?: string | null;
}

export interface ReconciliationWarning {
  kind: "missing_on_exit" | "quantity_differs" | "not_on_entry";
  description: string;
  entryQty?: number;
  exitQty?: number;
}

function itemKey(i: PassItem): string {
  return `${i.description.trim().toLowerCase().replace(/\s+/g, " ")}|${(i.serial ?? "").trim().toLowerCase()}|${i.unit.trim().toLowerCase()}`;
}

export function reconcilePassItems(entry: PassItem[], exit: PassItem[]): ReconciliationWarning[] {
  const sum = (items: PassItem[]) => {
    const m = new Map<string, { qty: number; description: string }>();
    for (const i of items) {
      const k = itemKey(i);
      const cur = m.get(k);
      m.set(k, { qty: (cur?.qty ?? 0) + i.qty, description: i.description.trim() });
    }
    return m;
  };
  const e = sum(entry);
  const x = sum(exit);
  const warnings: ReconciliationWarning[] = [];
  for (const [k, v] of e) {
    const out = x.get(k);
    if (!out) warnings.push({ kind: "missing_on_exit", description: v.description, entryQty: v.qty });
    else if (out.qty !== v.qty) warnings.push({ kind: "quantity_differs", description: v.description, entryQty: v.qty, exitQty: out.qty });
  }
  for (const [k, v] of x) {
    if (!e.has(k)) warnings.push({ kind: "not_on_entry", description: v.description, exitQty: v.qty });
  }
  return warnings;
}
