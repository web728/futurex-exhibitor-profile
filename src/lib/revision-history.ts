import { REPRESENTATION_LABELS, type ModuleKey } from "./constants";
import { formatMoney, snapshotCurrency } from "./currency";
import { formatIST } from "./dates";

export type HistorySubject = ModuleKey | "pass";
export interface RevisionSnapshot {
  revision: number;
  action: string;
  data?: Record<string, unknown> | null;
  totals?: Record<string, unknown> | null;
}
export interface HistoryLabels {
  furniture?: Record<string, string>;
  assets?: Record<string, string>;
}
export interface HistoryRow {
  key: string;
  label: string;
  value: string;
  // Compare underlying identity, not just a display name (e.g. replaced files with the same filename).
  identity?: string;
}
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === "object" && !Array.isArray(v) ? v as Obj : {};
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const str = (v: unknown): string => typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
const title = (v: unknown) => str(v).replace(/_/g, " ").replace(/^./, c => c.toUpperCase());
const present = (v: unknown) => v !== undefined && v !== null && v !== "";

export function revisionAssetIds(revisions: RevisionSnapshot[]): string[] {
  return [...new Set(revisions.flatMap(r => {
    const d = obj(r.data);
    return [d.logoAssetId, d.brochureAssetId, d.videoAssetId, d.designPdfAssetId, ...list(d.productPhotoAssetIds)]
      .filter((id): id is string => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id));
  }))];
}

/** Render only known submitted form fields; never render internal identifiers or live drafts. */
export function snapshotRows(subject: HistorySubject, revision: RevisionSnapshot, labels: HistoryLabels = {}): HistoryRow[] | null {
  if (revision.action === "not_required") return [{ key: "status", label: "Selection", value: "Not Required" }];
  if (!revision.data || typeof revision.data !== "object" || Array.isArray(revision.data)) return null;
  const d = obj(revision.data);
  const t = obj(revision.totals);
  const rows: HistoryRow[] = [];
  const add = (key: string, label: string, value: unknown, identity?: string) => {
    if (!present(value)) return;
    const display = typeof value === "boolean" ? (value ? "Yes" : "No") : str(value);
    if (display) rows.push({ key, label, value: display, identity });
  };
  const fields = (prefix: string, label: string, source: Obj, pairs: [string, string][]) => {
    for (const [key, name] of pairs) add(prefix + key, label + name, source[key]);
  };
  const money = (key: string, label: string, val: unknown) => {
    if (typeof val === "number" && Number.isFinite(val)) add(key, label, formatMoney(val, snapshotCurrency(t.currency)));
  };
  const asset = (key: string, label: string, value: unknown) => {
    if (typeof value !== "string" || !value) return;
    add(key, label, labels.assets?.[value] || "Attachment (filename unavailable)", value);
  };
  const contact: [string, string][] = [["companyName", "Company"], ["contactName", "Contact Name"], ["phone", "Phone"], ["email", "Email"], ["address", "Address"]];
  switch (subject) {
    case "furniture": {
      const priced = new Map(list(t.lines).map(v => { const l = obj(v); return [str(l.itemId), l] as const; }));
      // Some older snapshots have only priced lines. Never use current rates.
      const lines = Array.isArray(d.lines) ? d.lines : list(t.lines);
      for (const raw of lines) {
        const l = obj(raw);
        const id = str(l.itemId);
        if (!id || Number(l.qty) <= 0 || !present(l.qty)) continue;
        const p = priced.get(id) ?? {};
        const name = str(p.name) || str(l.name) || (labels.furniture?.[id] ? labels.furniture[id] + " (current name)" : "Furniture item (name unavailable)");
        const key = "item:" + id;
        add(key + ":qty", name + " · Quantity", l.qty);
        money(key + ":rate", name + " · Unit Price", p.unitPricePaise);
        money(key + ":amount", name + " · Line Total", p.lineTotalPaise);
      }
      break;
    }
    case "power":
      for (const [key, label] of [["single", "Single Phase"], ["three", "Three Phase"]] as const) {
        const phase = obj(d[key]);
        for (const [name, period] of [["buildupKw", "Build-up"], ["showKw", "Show Days"]] as const) {
          if (present(phase[name])) add(key + name, label + " · " + period, str(phase[name]) + " kW");
        }
        money(key + ":rate", label + " · Rate per kW", obj(t[key]).ratePaisePerKw);
        money(key + ":amount", label + " · Amount", obj(t[key]).amountPaise);
      }
      break;
    case "fascia":
      add("name", "Fascia Name", d.name);
      break;
    case "catalogue":
      add("representation", "Representation", REPRESENTATION_LABELS[d.representation as keyof typeof REPRESENTATION_LABELS] ?? title(d.representation));
      fields("represented.", "Represented Company · ", obj(d.represented), [...contact, ["country", "Country"], ["website", "Website"]]);
      fields("", "", d, [["productsDescription", "Products / Services Description"], ["productsDisplayed", "Products Displayed"], ["targetBuyers", "Target Buyers"], ["videoLink", "Video Link"]]);
      asset("logo", "Company Logo", d.logoAssetId);
      asset("brochure", "Brochure", d.brochureAssetId);
      asset("video", "Video File", d.videoAssetId);
      list(d.productPhotoAssetIds).forEach((id, i) => asset("photo:" + i, "Product Photo " + (i + 1), id));
      break;
    case "design": {
      add("fabricatorType", "Fabricator Type", d.fabricatorType === "self" ? "Self" : d.fabricatorType === "external" ? "External Fabricator" : title(d.fabricatorType));
      fields("fabricator.", "Fabricator · ", obj(d.fabricator), contact);
      if (present(d.heightFeet)) add("heightFeet", "Maximum Stand Height", str(d.heightFeet) + " ft");
      add("notes", "Notes", d.notes);
      asset("designPdf", "Stall Design PDF", d.designPdfAssetId);
      add("declarationAccepted", "Fabrication Declaration Accepted", d.declarationAccepted);
      const declaration = obj(d.declaration);
      add("termsVersion", "Declaration Terms Version", declaration.termsVersion ?? d.declarationTermsVersion);
      if (typeof declaration.acceptedAt === "string" || declaration.acceptedAt instanceof Date) add("acceptedAt", "Declaration Accepted At", formatIST(declaration.acceptedAt));
      break;
    }
    case "machinery":
      list(d.items).forEach((raw, i) => {
        const item = obj(raw);
        const prefix = "item:" + i + ".";
        const label = "Machine " + (i + 1) + " · ";
        fields(prefix, label, item, [["name", "Name / Model"], ["type", "Type"], ["quantity", "Quantity"], ["length", "Length"], ["width", "Width"], ["height", "Height"], ["dimensionUnit", "Dimension Unit"], ["weight", "Weight"], ["weightUnit", "Weight Unit"], ["arrivalDate", "Arrival Date"], ["arrivalTime", "Arrival Time"], ["transport", "Transport"], ["remarks", "Remarks"]]);
        add(prefix + "placement", label + "Placement", title(item.placement));
        add(prefix + "unloading", label + "Unloading", title(item.unloading));
        add(prefix + "handlingDetails", label + "Handling Details", item.handlingDetails ?? item.unloadingOther);
        if (!item.arrivalDate && !item.arrivalTime) add(prefix + "arrivalAt", label + "Arrival", item.arrivalAt);
      });
      break;
    case "badges":
      list(d.persons).forEach((person, i) => fields("person:" + i + ".", "Person " + (i + 1) + " · ", obj(person), [["name", "Name"], ["designation", "Designation"]]));
      break;
    case "possession":
      fields("", "", d, [["representativeName", "Representative Name"], ["designation", "Designation"], ["phone", "Phone"], ["email", "Email"]]);
      break;
    case "pass":
      list(d.items).forEach((item, i) => fields("item:" + i + ".", "Item " + (i + 1) + " · ", obj(item), [["description", "Description"], ["qty", "Quantity"], ["unit", "Unit"], ["serial", "Serial Number"], ["remarks", "Remarks"]]));
      fields("", "", d, [["vehicleType", "Vehicle Type"], ["driverName", "Driver Name"], ["driverPhone", "Driver Phone"], ["vehicleNumber", "Vehicle Number"], ["reason", "Reason"], ["remarks", "Remarks"]]);
      break;
  }
  if (subject === "furniture" || subject === "power") {
    money("subtotal", "Subtotal", t.subtotalPaise);
    if (typeof t.gstBps === "number") add("gstRate", "GST Rate", (t.gstBps / 100) + "%");
    money("gst", "GST Amount", t.gstPaise);
    money("total", "Total", t.totalPaise);
    if (present(t.totalPaise)) add("currency", "Currency", snapshotCurrency(t.currency));
  }
  return rows;
}

export interface HistoryChange { key: string; label: string; before: string | null; after: string | null; kind: "Added" | "Removed" | "Changed" }
export function compareRows(before: HistoryRow[], after: HistoryRow[]): HistoryChange[] {
  const old = new Map(before.map(r => [r.key, r]));
  const next = new Map(after.map(r => [r.key, r]));
  const result: HistoryChange[] = [];
  for (const key of new Set([...old.keys(), ...next.keys()])) {
    const a = old.get(key), b = next.get(key);
    if (a && b && a.value === b.value && a.identity === b.identity && a.label === b.label) continue;
    const replacedSameName = a && b && a.value === b.value && a.identity !== b.identity;
    result.push({ key, label: b?.label ?? a!.label, before: a ? (a.label !== b?.label && b ? a.label + ": " + a.value : a.value) : null, after: b ? b.value + (replacedSameName ? " (file replaced)" : "") : null, kind: !a ? "Added" : !b ? "Removed" : "Changed" });
  }
  return result;
}

export function revisionHistory<T extends RevisionSnapshot>(subject: HistorySubject, revisions: T[], labels: HistoryLabels = {}) {
  const sorted = [...revisions].sort((a, b) => b.revision - a.revision);
  const entries = sorted.map(revision => ({ revision, rows: snapshotRows(subject, revision, labels) }));
  return entries.map((entry, i) => {
    const prev = entries[i + 1];
    const previousAvailable = !!prev && prev.revision.revision === entry.revision.revision - 1 && prev.rows !== null;
    return { ...entry, previousRevision: previousAvailable ? prev.revision.revision : null, changes: previousAvailable && entry.rows !== null ? compareRows(prev.rows!, entry.rows) : null };
  });
}
