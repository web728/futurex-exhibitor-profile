import { Types } from "mongoose";
import {
  Asset,
  AuditEvent,
  CatalogueItem,
  Clearance,
  Company,
  EventConfig,
  Membership,
  ModuleSubmission,
  Outbox,
  Pass,
  Stall,
  User,
  type AssetDoc,
  type CatalogueItemDoc,
  type ClearanceDoc,
  type CompanyDoc,
  type EventConfigDoc,
  type ModuleSubmissionDoc,
  type PassDoc,
  type StallDoc,
  type UserDoc,
} from "@/server/models";
import { MODULE_KEYS, MODULE_LABELS, PASS_TYPE_LABELS, REPRESENTATION_LABELS, SCHEME_LABELS, STATUS_LABELS, type ModuleKey } from "@/lib/constants";
import { badgeCap, centisToKwString, fasciaNonSpaceLengthSafe, type FurnitureTotals, type PowerTotals } from "./helpers";
import { formatIST } from "@/lib/dates";
import { snapshotCurrency } from "@/lib/currency";
import { paiseToFixed } from "@/lib/money";
import { parseDraft, type BadgesData, type CatalogueData, type DesignData, type MachineryData, type PassDraft, type PossessionData } from "@/lib/schemas";
import type { TableColumn } from "@/server/pdf/kit";
import { applicability, requiresApproval } from "@/server/services/modules";
import { isProfileComplete } from "@/server/services/profile";

export interface ReportSection {
  title: string;
  columns: (TableColumn & { xlsxWidth?: number })[];
  rows: Record<string, string | number | null>[];
}

export interface ReportData {
  config: EventConfigDoc;
  companies: CompanyDoc[];
  stallBy: Map<string, StallDoc>;
  subBy: Map<string, ModuleSubmissionDoc>;
  userBy: Map<string, UserDoc>;
  clearanceBy: Map<string, ClearanceDoc>;
  passes: PassDoc[];
  assets: AssetDoc[];
  catalogue: CatalogueItemDoc[];
  eventId: Types.ObjectId;
  companyIds: Types.ObjectId[] | null;
}

export async function loadReportData(eventId: Types.ObjectId, companyIds: Types.ObjectId[] | null): Promise<ReportData> {
  const cq: Record<string, unknown> = { eventId };
  if (companyIds) cq._id = { $in: companyIds };
  const companies = await Company.find(cq).sort({ legalName: 1 }).lean<CompanyDoc[]>();
  const ids = companies.map((c) => c._id);
  const [config, stalls, subs, members, clearances, passes, assets, catalogue] = await Promise.all([
    EventConfig.findOne({ eventId }).lean<EventConfigDoc>(),
    Stall.find({ eventId, companyId: { $in: ids } }).lean<StallDoc[]>(),
    ModuleSubmission.find({ eventId, companyId: { $in: ids } }, { draft: 0 }).lean<ModuleSubmissionDoc[]>(),
    Membership.find({ eventId, companyId: { $in: ids } }).lean(),
    Clearance.find({ eventId, companyId: { $in: ids } }).lean<ClearanceDoc[]>(),
    Pass.find({ eventId, companyId: { $in: ids } }).sort({ passNumber: 1 }).lean<PassDoc[]>(),
    Asset.find({ eventId, companyId: { $in: ids }, deletedAt: null }).lean<AssetDoc[]>(),
    CatalogueItem.find({ eventId }).sort({ order: 1 }).lean<CatalogueItemDoc[]>(),
  ]);
  const users = await User.find({ _id: { $in: members.map((m) => m.userId) } }).lean<UserDoc[]>();
  const subBy = new Map<string, ModuleSubmissionDoc>();
  for (const s of subs) subBy.set(`${s.companyId}:${s.module}`, s);
  return {
    config: config!,
    companies,
    stallBy: new Map(stalls.map((s) => [s.companyId.toString(), s])),
    subBy,
    userBy: new Map(members.map((m) => [m.companyId.toString(), users.find((u) => u._id.equals(m.userId))!]).filter(([, u]) => !!u) as [string, UserDoc][]),
    clearanceBy: new Map(clearances.map((c) => [c.companyId.toString(), c])),
    passes,
    assets,
    catalogue,
    eventId,
    companyIds,
  };
}

const UNLOADING: Record<string, string> = { crane: "Crane", forklift: "Forklift", other: "Other", none: "Not Required" };
const name = (c: CompanyDoc) => c.displayName || c.legalName;
const stallNo = (s?: StallDoc | null) => (s ? s.stallNumber : "");
const hall = (s?: StallDoc | null) => (s ? s.hall : "");
const yn = (b: unknown) => (b ? "Yes" : "No");
const money = (p: number | undefined | null) => (typeof p === "number" ? paiseToFixed(p) : "");

function sub(d: ReportData, c: CompanyDoc, m: ModuleKey) {
  return d.subBy.get(`${c._id}:${m}`);
}
function statusLabel(d: ReportData, c: CompanyDoc, m: ModuleKey) {
  const s = sub(d, c, m);
  const a = applicability(m, d.stallBy.get(c._id.toString()) ?? null);
  if (a === "not_applicable") return STATUS_LABELS.not_applicable;
  if (s?.status === "submitted" && requiresApproval(m, s.submitted)) return STATUS_LABELS.pending_review;
  return STATUS_LABELS[s?.status ?? "not_started"];
}
const companyCols = [
  { key: "company", header: "Company", width: 2.2, xlsxWidth: 34 },
  { key: "hall", header: "Hall", width: 0.6, xlsxWidth: 8 },
  { key: "stall", header: "Stall", width: 0.6, xlsxWidth: 9 },
];
const companyCells = (d: ReportData, c: CompanyDoc) => ({ company: name(c), hall: hall(d.stallBy.get(c._id.toString())), stall: stallNo(d.stallBy.get(c._id.toString())) });

type Builder = (d: ReportData, extra: { auditLimit?: number }) => Promise<ReportSection[]> | ReportSection[];

export interface ReportDefinition {
  key: string;
  title: string;
  description: string;
  landscape: boolean;
  companyScoped: boolean;
  build: Builder;
}

export const REPORTS: ReportDefinition[] = [
  {
    key: "master",
    title: "Master company & stall list",
    description: "Company profile, account, stall, scheme and progress.",
    landscape: true,
    companyScoped: true,
    build: (d) => [
      {
        title: "Companies",
        columns: [
          { key: "legal", header: "Legal name", width: 2, xlsxWidth: 34 },
          { key: "display", header: "Display name", width: 1.6, xlsxWidth: 26 },
          { key: "email", header: "Account email", width: 1.8, xlsxWidth: 30 },
          { key: "account", header: "Account", width: 0.8 },
          { key: "hall", header: "Hall", width: 0.5 },
          { key: "stall", header: "Stall", width: 0.6 },
          { key: "area", header: "Area m²", width: 0.6, align: "right" },
          { key: "scheme", header: "Scheme", width: 0.9 },
          { key: "dup", header: "Dup. stall", width: 0.6 },
          { key: "contact", header: "Contact", width: 1.6, xlsxWidth: 30 },
          { key: "phone", header: "Phone", width: 1.1 },
          { key: "city", header: "City / country", width: 1.2 },
          { key: "gstin", header: "GSTIN", width: 1.1 },
          { key: "iec", header: "IEC", width: 0.9 },
          { key: "profile", header: "Profile complete", width: 0.7 },
          { key: "status", header: "Status", width: 0.7 },
        ],
        rows: d.companies.map((c) => {
          const s = d.stallBy.get(c._id.toString());
          const dup = s ? [...d.stallBy.values()].filter((x) => x.stallKey === s.stallKey).length > 1 : false;
          return {
            legal: c.legalName,
            display: c.displayName,
            email: c.accountEmail,
            account: d.userBy.get(c._id.toString())?.status ?? "",
            hall: hall(s),
            stall: stallNo(s),
            area: s?.areaSqm ?? null,
            scheme: s ? SCHEME_LABELS[s.scheme] : "",
            dup: dup ? "DUPLICATE" : "",
            contact: [c.contact?.name, c.contact?.designation].filter(Boolean).join(", "),
            phone: c.contact?.phone ?? "",
            city: [c.address?.city, c.country].filter(Boolean).join(", "),
            gstin: c.gstin,
            iec: c.iec,
            profile: yn(isProfileComplete(c)),
            status: c.status,
          };
        }),
      },
    ],
  },
  {
    key: "catalogue",
    title: "Catalogue / directory entries",
    description: "Submitted directory entries with representation and asset presence.",
    landscape: true,
    companyScoped: true,
    build: (d) => [
      {
        title: "Directory entries",
        columns: [
          ...companyCols,
          { key: "website", header: "Website", width: 1.3 },
          { key: "representation", header: "Representation", width: 1.3 },
          { key: "represented", header: "Represented company", width: 1.5 },
          { key: "description", header: "Products / services (≤50 words)", width: 3, xlsxWidth: 60 },
          { key: "displayed", header: "Products displayed (≤50 words)", width: 2.5, xlsxWidth: 50 },
          { key: "assets", header: "Logo / brochure / video / photos", width: 1.2 },
          { key: "consent", header: "Marketing consent", width: 0.8 },
          { key: "status", header: "Status", width: 0.8 },
        ],
        rows: d.companies.map((c) => {
          const s = sub(d, c, "catalogue");
          const v = (s?.submitted ?? null) as CatalogueData | null;
          return {
            ...companyCells(d, c),
            website: c.website,
            representation: v?.representation ? REPRESENTATION_LABELS[v.representation] : "",
            represented: v && v.representation !== "principal" ? [v.represented?.companyName, v.represented?.country].filter(Boolean).join(", ") : "",
            description: v?.productsDescription ?? "",
            displayed: v?.productsDisplayed ?? "",
            assets: v ? `${yn(v.logoAssetId)} / ${yn(v.brochureAssetId)} / ${yn(v.videoAssetId || v.videoLink)} / ${v.productPhotoAssetIds?.length ?? 0}` : "",
            consent: c.marketing?.publishConsent ? "Given" : c.marketing?.withdrawnAt ? "Withdrawn" : "Not given",
            status: statusLabel(d, c, "catalogue"),
          };
        }),
      },
    ],
  },
  {
    key: "marketing_assets",
    title: "Marketing assets",
    description: "One row per uploaded file or video link, with consent status.",
    landscape: true,
    companyScoped: true,
    build: (d) => {
      const byCompany = new Map(d.companies.map((c) => [c._id.toString(), c]));
      const rows: ReportSection["rows"] = d.assets
        .filter((a) => ["logo", "brochure", "video", "product_photo"].includes(a.kind))
        .map((a) => {
          const c = byCompany.get(a.companyId!.toString())!;
          const s = sub(d, c, "catalogue");
          const v = (s?.submitted ?? s?.draft ?? null) as CatalogueData | null;
          const attached = !!v && [v.logoAssetId, v.brochureAssetId, v.videoAssetId, ...(v.productPhotoAssetIds ?? [])].includes(a._id.toString());
          return { ...companyCells(d, c), kind: a.kind.replace("_", " "), file: a.originalName, size: `${(a.size / 1024 / 1024).toFixed(2)} MB`, uploaded: formatIST(a.createdAt), attached: yn(attached), consent: c.marketing?.publishConsent ? "Given" : "Not given" };
        });
      for (const c of d.companies) {
        const v = sub(d, c, "catalogue")?.submitted as CatalogueData | undefined;
        if (v?.videoLink) rows.push({ ...companyCells(d, c), kind: "video link", file: v.videoLink, size: "", uploaded: "", attached: "Yes", consent: c.marketing?.publishConsent ? "Given" : "Not given" });
      }
      return [
        {
          title: "Assets",
          columns: [...companyCols, { key: "kind", header: "Type", width: 0.9 }, { key: "file", header: "File / link", width: 3, xlsxWidth: 50 }, { key: "size", header: "Size", width: 0.7 }, { key: "uploaded", header: "Uploaded", width: 1.3 }, { key: "attached", header: "In submission", width: 0.7 }, { key: "consent", header: "Consent", width: 0.7 }],
          rows,
        },
      ];
    },
  },
  {
    key: "target_buyers",
    title: "Target buyers",
    description: "Free-text target buyer descriptions.",
    landscape: false,
    companyScoped: true,
    build: (d) => [
      {
        title: "Target buyers",
        columns: [...companyCols, { key: "buyers", header: "Target buyers", width: 5, xlsxWidth: 80 }],
        rows: d.companies
          .map((c) => ({ ...companyCells(d, c), buyers: ((sub(d, c, "catalogue")?.submitted as CatalogueData | undefined)?.targetBuyers ?? "").trim() }))
          .filter((r) => r.buyers),
      },
    ],
  },
  {
    key: "fascia",
    title: "Fascia printing list",
    description: "Shell scheme fascia names in hall/stall order for printing.",
    landscape: false,
    companyScoped: true,
    build: (d) => [
      {
        title: "Fascia names",
        columns: [
          { key: "hall", header: "Hall", width: 0.6 },
          { key: "stall", header: "Stall", width: 0.7 },
          { key: "fascia", header: "Fascia name (print exactly)", width: 3.2, xlsxWidth: 40 },
          { key: "chars", header: "Chars", width: 0.5, align: "right" },
          { key: "company", header: "Company", width: 2.4, xlsxWidth: 34 },
          { key: "status", header: "Status", width: 0.9 },
          { key: "rev", header: "Rev.", width: 0.4, align: "right" },
        ],
        rows: d.companies
          .filter((c) => d.stallBy.get(c._id.toString())?.scheme === "indoor_shell")
          .map((c) => {
            const s = sub(d, c, "fascia");
            const fascia = ((s?.submitted as { name?: string } | null)?.name ?? "").toUpperCase();
            return { ...companyCells(d, c), fascia, chars: fascia ? fasciaNonSpaceLengthSafe(fascia) : null, status: statusLabel(d, c, "fascia"), rev: s?.revision ?? 0 };
          })
          .sort((a, b) => `${a.hall}|${a.stall}`.localeCompare(`${b.hall}|${b.stall}`, undefined, { numeric: true })),
      },
    ],
  },
  {
    key: "furniture",
    title: "Furniture & fittings",
    description: "Procurement totals per item and company orders (rate snapshots, GST).",
    landscape: true,
    companyScoped: true,
    build: (d) => {
      const totalsByItem = new Map<string, { name: string; qty: number; amount: number; unit: number; currency: string }>();
      const orders: ReportSection["rows"] = [];
      const companyTotals: ReportSection["rows"] = [];
      for (const c of d.companies) {
        const s = sub(d, c, "furniture");
        const t = s?.totals as unknown as FurnitureTotals | undefined;
        if (s && (s.status === "submitted" || s.status === "approved") && t) {
          for (const l of t.lines) {
            const currency = snapshotCurrency(s.totals?.currency);
            const k = `${currency}|${l.itemId}|${l.unitPricePaise}`;
            const cur = totalsByItem.get(k) ?? { name: l.name, qty: 0, amount: 0, unit: l.unitPricePaise, currency };
            cur.qty += l.qty;
            cur.amount += l.lineTotalPaise;
            totalsByItem.set(k, cur);
            orders.push({ ...companyCells(d, c), item: l.name, currency, qty: l.qty, unit: money(l.unitPricePaise), line: money(l.lineTotalPaise), rev: s.revision });
          }
        }
        companyTotals.push({ ...companyCells(d, c), status: statusLabel(d, c, "furniture"), currency: t ? snapshotCurrency(s?.totals?.currency) : "", subtotal: money(t?.subtotalPaise), gst: money(t?.gstPaise), total: money(t?.totalPaise), rev: s?.revision ?? 0, submitted: formatIST(s?.submittedAt) });
      }
      return [
        {
          title: "Procurement totals (all included companies)",
          columns: [{ key: "currency", header: "Currency", width: 0.8 }, { key: "item", header: "Item", width: 3 }, { key: "unit", header: "Unit price", width: 1.2, align: "right" }, { key: "qty", header: "Total qty", width: 1, align: "right" }, { key: "amount", header: "Amount excl. GST", width: 1.5, align: "right" }],
          rows: [...totalsByItem.values()].map((v) => ({ item: v.name, currency: v.currency, unit: money(v.unit), qty: v.qty, amount: money(v.amount) })),
        },
        {
          title: "Company orders",
          columns: [...companyCols, { key: "currency", header: "Currency", width: 0.8 }, { key: "item", header: "Item", width: 2 }, { key: "qty", header: "Qty", width: 0.5, align: "right" }, { key: "unit", header: "Unit", width: 0.9, align: "right" }, { key: "line", header: "Line total", width: 1, align: "right" }, { key: "rev", header: "Rev.", width: 0.4, align: "right" }],
          rows: orders,
        },
        {
          title: "Company totals",
          columns: [...companyCols, { key: "currency", header: "Currency", width: 0.8 }, { key: "status", header: "Status", width: 1 }, { key: "subtotal", header: "Subtotal", width: 0.9, align: "right" }, { key: "gst", header: "GST", width: 0.8, align: "right" }, { key: "total", header: "Total", width: 0.9, align: "right" }, { key: "rev", header: "Rev.", width: 0.4, align: "right" }, { key: "submitted", header: "Submitted", width: 1.4 }],
          rows: companyTotals,
        },
      ];
    },
  },
  {
    key: "power",
    title: "Power load",
    description: "kW by phase, build-up and show separately, amounts at snapshot rates.",
    landscape: true,
    companyScoped: true,
    build: (d) => {
      const sum = { sb: 0, ss: 0, tb: 0, ts: 0 };
      const amounts = { INR: { sub: 0, gst: 0, tot: 0 }, USD: { sub: 0, gst: 0, tot: 0 } };
      const rows = d.companies.map((c) => {
        const s = sub(d, c, "power");
        const t = s?.totals as unknown as PowerTotals | undefined;
        const counted = !!t && (s?.status === "submitted" || s?.status === "approved");
        if (counted) {
          sum.sb += t!.single.buildupCentiKw;
          sum.ss += t!.single.showCentiKw;
          sum.tb += t!.three.buildupCentiKw;
          sum.ts += t!.three.showCentiKw;
          const a = amounts[snapshotCurrency(s?.totals?.currency)];
          a.sub += t!.subtotalPaise;
          a.gst += t!.gstPaise;
          a.tot += t!.totalPaise;
        }
        return {
          ...companyCells(d, c),
          scheme: d.stallBy.get(c._id.toString()) ? SCHEME_LABELS[d.stallBy.get(c._id.toString())!.scheme] : "",
          sb: counted ? centisToKwString(t!.single.buildupCentiKw) : "",
          ss: counted ? centisToKwString(t!.single.showCentiKw) : "",
          st: counted ? centisToKwString(t!.single.totalCentiKw) : "",
          tb: counted ? centisToKwString(t!.three.buildupCentiKw) : "",
          ts: counted ? centisToKwString(t!.three.showCentiKw) : "",
          tt: counted ? centisToKwString(t!.three.totalCentiKw) : "",
          currency: counted ? snapshotCurrency(s?.totals?.currency) : "",
          subtotal: counted ? money(t!.subtotalPaise) : "",
          gst: counted ? money(t!.gstPaise) : "",
          total: counted ? money(t!.totalPaise) : "",
          status: statusLabel(d, c, "power"),
          rev: s?.revision ?? 0,
        };
      });
      return [
        {
          title: "Power by company (kW)",
          columns: [
            ...companyCols,
            { key: "scheme", header: "Scheme", width: 0.9 },
            { key: "sb", header: "1-ph build-up", width: 0.7, align: "right" },
            { key: "ss", header: "1-ph show", width: 0.7, align: "right" },
            { key: "st", header: "1-ph total", width: 0.7, align: "right" },
            { key: "tb", header: "3-ph build-up", width: 0.7, align: "right" },
            { key: "ts", header: "3-ph show", width: 0.7, align: "right" },
            { key: "tt", header: "3-ph total", width: 0.7, align: "right" },
            { key: "currency", header: "Currency", width: 0.8 },
            { key: "subtotal", header: "Subtotal", width: 0.9, align: "right" },
            { key: "gst", header: "GST", width: 0.8, align: "right" },
            { key: "total", header: "Total", width: 0.9, align: "right" },
            { key: "status", header: "Status", width: 0.9 },
            { key: "rev", header: "Rev.", width: 0.4, align: "right" },
          ],
          rows,
        },
        {
          title: "Load summary",
          columns: [{ key: "phase", header: "Phase", width: 1.5 }, { key: "buildup", header: "Build-up kW", width: 1, align: "right" }, { key: "show", header: "Show kW", width: 1, align: "right" }],
          rows: [
            { phase: "Single phase", buildup: centisToKwString(sum.sb), show: centisToKwString(sum.ss) },
            { phase: "Three phase", buildup: centisToKwString(sum.tb), show: centisToKwString(sum.ts) },
            ...Object.entries(amounts).map(([currency, a]) => ({ phase: `Amount (${currency}): subtotal ${money(a.sub)}, GST ${money(a.gst)}, total ${money(a.tot)}`, buildup: "", show: "" })),
          ],
        },
      ];
    },
  },
  {
    key: "design",
    title: "Stall Design and Fabricator Registration",
    description: "Bare stalls: fabricator, height, design file, declaration and approval.",
    landscape: true,
    companyScoped: true,
    build: (d) => [
      {
        title: "Design submissions",
        columns: [
          ...companyCols,
          { key: "scheme", header: "Scheme", width: 0.8 },
          { key: "fab", header: "Fabricator", width: 0.6 },
          { key: "fabDetails", header: "Fabricator details", width: 2.6, xlsxWidth: 50 },
          { key: "height", header: "Height ft", width: 0.5, align: "right" },
          { key: "file", header: "Design file", width: 1.2 },
          { key: "decl", header: "Declaration", width: 1.6 },
          { key: "status", header: "Status", width: 0.9 },
          { key: "review", header: "Review", width: 1.5 },
          { key: "rev", header: "Rev.", width: 0.4, align: "right" },
        ],
        rows: d.companies
          .filter((c) => applicability("design", d.stallBy.get(c._id.toString()) ?? null) === "applicable")
          .map((c) => {
            const s = sub(d, c, "design");
            const v = (s?.submitted ?? null) as (DesignData & { declaration?: { termsVersion: string; acceptedAt: string; userEmail: string } }) | null;
            const asset = v?.designPdfAssetId ? d.assets.find((a) => a._id.toString() === v.designPdfAssetId) : null;
            return {
              ...companyCells(d, c),
              scheme: SCHEME_LABELS[d.stallBy.get(c._id.toString())!.scheme],
              fab: v?.fabricatorType ?? "",
              fabDetails: v?.fabricatorType === "external" ? [v.fabricator.companyName, v.fabricator.contactName, v.fabricator.phone, v.fabricator.email, v.fabricator.address].filter(Boolean).join(" · ") : v?.fabricatorType === "self" ? "Self (exhibitor profile)" : "",
              height: v?.heightFeet ?? "",
              file: asset ? `${asset.originalName} (${(asset.size / 1024 / 1024).toFixed(2)} MB)` : "",
              decl: v?.declaration ? `v${v.declaration.termsVersion} · ${formatIST(v.declaration.acceptedAt)} · ${v.declaration.userEmail}` : "",
              status: statusLabel(d, c, "design"),
              review: s?.review ? `${s.review.decision} r${s.review.revision} by ${s.review.byName}${s.review.reason ? `: ${s.review.reason}` : ""}` : "",
              rev: s?.revision ?? 0,
            };
          }),
      },
    ],
  },
  {
    key: "machinery",
    title: "Machinery & Equipment",
    description: "One row per item with dimensions, arrival and handling requirements.",
    landscape: true,
    companyScoped: true,
    build: (d) => {
      const rows: ReportSection["rows"] = [];
      for (const c of d.companies) {
        const s = sub(d, c, "machinery");
        if (s?.status === "not_required") {
          rows.push({ ...companyCells(d, c), machine: "Not Required", type: "", qty: null, dims: "", weight: "", place: "", arrival: "", unload: "", transport: "", remarks: "", review: "", status: statusLabel(d, c, "machinery") });
          continue;
        }
        // Normalise through the schema so legacy records (pre-Phase 2 fields) render consistently.
        const parsed = s?.submitted ? parseDraft("machinery", s.submitted) : null;
        const v = parsed?.ok ? (parsed.data as MachineryData) : null;
        for (const it of v?.items ?? []) {
          rows.push({
            ...companyCells(d, c),
            machine: it.name,
            type: it.type,
            qty: Number(it.quantity) || null,
            dims: `${it.length} × ${it.width} × ${it.height} ${it.dimensionUnit}`,
            weight: `${it.weight} ${it.weightUnit}`,
            place: it.placement === "indoor" ? "Indoor" : "Outdoor",
            arrival: [it.arrivalDate, it.arrivalTime].filter(Boolean).join(" "),
            unload: [UNLOADING[it.unloading] ?? it.unloading, it.handlingDetails].filter(Boolean).join(": "),
            transport: it.transport,
            remarks: it.remarks,
            review: (s?.flags ?? []).filter((f) => f.code === "technical_review" && f.message.includes(it.name)).length ? "TECHNICAL REVIEW" : "",
            status: statusLabel(d, c, "machinery"),
          });
        }
      }
      return [
        {
          title: "Machinery & Equipment",
          columns: [
            ...companyCols,
            { key: "machine", header: "Name / Model", width: 1.4 },
            { key: "type", header: "Type", width: 0.9 },
            { key: "qty", header: "Qty", width: 0.4, align: "right" },
            { key: "dims", header: "L × W × H", width: 1.1 },
            { key: "weight", header: "Weight", width: 0.7 },
            { key: "place", header: "Placement", width: 0.7 },
            { key: "arrival", header: "Arrival", width: 1 },
            { key: "unload", header: "Unloading", width: 1.2 },
            { key: "transport", header: "Transport", width: 1 },
            { key: "remarks", header: "Remarks", width: 1.2 },
            { key: "review", header: "Flags", width: 0.8 },
            { key: "status", header: "Status", width: 0.9 },
          ],
          rows,
        },
      ];
    },
  },
  {
    key: "badges",
    title: "Exhibitor badges",
    description: "One row per person with company, stall and total requested.",
    landscape: false,
    companyScoped: true,
    build: (d) => {
      const rows: ReportSection["rows"] = [];
      for (const c of d.companies) {
        const s = sub(d, c, "badges");
        if (!s || !["submitted", "approved"].includes(s.status)) continue;
        const persons = ((s.submitted as BadgesData | null)?.persons ?? []).filter((p) => p.name.trim());
        const st = d.stallBy.get(c._id.toString());
        for (const p of persons) rows.push({ ...companyCells(d, c), name: p.name, designation: p.designation, total: persons.length, entitlement: badgeCap(st?.areaSqm, st?.badgeOverride ?? null) });
      }
      return [
        {
          title: "Badges",
          columns: [...companyCols, { key: "name", header: "Name", width: 1.8, xlsxWidth: 28 }, { key: "designation", header: "Designation", width: 1.6, xlsxWidth: 26 }, { key: "total", header: "Total requested", width: 0.8, align: "right" }, { key: "entitlement", header: "Entitlement", width: 0.8, align: "right" }],
          rows,
        },
      ];
    },
  },
  {
    key: "possession",
    title: "Possession & certificates",
    description: "Representatives, payment confirmation, design approval and certificate release.",
    landscape: true,
    companyScoped: true,
    build: (d) => [
      {
        title: "Possession",
        columns: [
          ...companyCols,
          { key: "scheme", header: "Scheme", width: 0.8 },
          { key: "rep", header: "Representative", width: 1.8 },
          { key: "payment", header: "Full payment", width: 1.2 },
          { key: "design", header: "Design", width: 0.9 },
          { key: "possession", header: "Possession", width: 1.4 },
          { key: "bonafide", header: "Bonafide certificate", width: 1.2 },
        ],
        rows: d.companies.map((c) => {
          const st = d.stallBy.get(c._id.toString());
          const s = sub(d, c, "possession");
          const v = s?.submitted as PossessionData | null;
          const cl = d.clearanceBy.get(c._id.toString());
          return {
            ...companyCells(d, c),
            scheme: st ? SCHEME_LABELS[st.scheme] : "",
            rep: v ? [v.representativeName, v.designation, v.phone, v.email].filter(Boolean).join(" · ") : "",
            payment: cl?.fullPayment?.value ? `Yes – ${formatIST(cl.fullPayment.at)}` : "No",
            design: statusLabel(d, c, "design"),
            possession: s?.status === "approved" && s.review ? `Authorized ${formatIST(s.review.at)}` : statusLabel(d, c, "possession"),
            bonafide: cl?.bonafideReleased?.value ? `Released ${formatIST(cl.bonafideReleased.at)}` : "No",
          };
        }),
      },
    ],
  },
  {
    key: "passes",
    title: "Material entry, removal & exit passes",
    description: "Pass register and item lines.",
    landscape: true,
    companyScoped: true,
    build: (d) => {
      const byCompany = new Map(d.companies.map((c) => [c._id.toString(), c]));
      const register = d.passes.map((p) => {
        const c = byCompany.get(p.companyId.toString())!;
        const v = (p.submitted ?? null) as PassDraft | null;
        const cl = d.clearanceBy.get(p.companyId.toString());
        return {
          number: p.passNumber,
          type: PASS_TYPE_LABELS[p.type],
          ...companyCells(d, c),
          version: p.version,
          status: p.status,
          approved: p.approvedAt ? `${formatIST(p.approvedAt)} by ${p.approvedByName}` : "",
          items: v?.items?.length ?? 0,
          vehicle: [v?.vehicleType, v?.vehicleNumber, v?.driverName, v?.driverPhone].filter(Boolean).join(" · "),
          reason: v?.reason ?? "",
          warnings: (p.warnings ?? []).length,
          exit: p.type === "exit" ? (cl?.exitReleased?.value ? "Released" : "Locked") : "",
        };
      });
      const items: ReportSection["rows"] = [];
      for (const p of d.passes) {
        const c = byCompany.get(p.companyId.toString())!;
        for (const i of ((p.submitted ?? null) as PassDraft | null)?.items ?? []) items.push({ number: p.passNumber, company: name(c), description: i.description, qty: i.qty, unit: i.unit, serial: i.serial, remarks: i.remarks });
      }
      return [
        {
          title: "Pass register",
          columns: [
            { key: "number", header: "Pass no.", width: 1.1 },
            { key: "type", header: "Type", width: 1.3 },
            ...companyCols,
            { key: "version", header: "Ver.", width: 0.4, align: "right" },
            { key: "status", header: "Status", width: 0.8 },
            { key: "approved", header: "Approved", width: 1.6 },
            { key: "items", header: "Items", width: 0.4, align: "right" },
            { key: "vehicle", header: "Vehicle / driver", width: 1.4 },
            { key: "reason", header: "Reason", width: 1.2 },
            { key: "warnings", header: "Warnings", width: 0.6, align: "right" },
            { key: "exit", header: "Exit release", width: 0.7 },
          ],
          rows: register,
        },
        {
          title: "Pass items",
          columns: [{ key: "number", header: "Pass no.", width: 1 }, { key: "company", header: "Company", width: 2 }, { key: "description", header: "Description", width: 3 }, { key: "qty", header: "Qty", width: 0.5, align: "right" }, { key: "unit", header: "Unit", width: 0.6 }, { key: "serial", header: "Serial", width: 1.2 }, { key: "remarks", header: "Remarks", width: 1.6 }],
          rows: items,
        },
      ];
    },
  },
  {
    key: "pending",
    title: "Pending, overdue & revised forms",
    description: "Every applicable form that is pending, overdue, revised, awaiting approval or flagged.",
    landscape: true,
    companyScoped: true,
    build: (d) => {
      const now = new Date();
      const rows: ReportSection["rows"] = [];
      for (const c of d.companies) {
        const st = d.stallBy.get(c._id.toString()) ?? null;
        for (const m of MODULE_KEYS) {
          const a = applicability(m, st);
          if (a === "not_applicable") continue;
          const s = sub(d, c, m);
          const status = s?.status ?? "not_started";
          const deadline = d.config.deadlines?.[m] ? new Date(d.config.deadlines[m]!) : null;
          const overdue = !!deadline && now > deadline && !["submitted", "approved", "not_required"].includes(status);
          const awaiting = status === "submitted" && requiresApproval(m, s?.submitted);
          const flags = (s?.flags ?? []).filter((f) => !f.acknowledged);
          const pending = ["not_started", "draft", "changes_requested", "rejected"].includes(status);
          if (!(pending || overdue || awaiting || (s?.revision ?? 0) > 1 || flags.length)) continue;
          rows.push({
            ...companyCells(d, c),
            form: MODULE_LABELS[m],
            status: a === "needs_stall" ? "Waiting for stall details" : statusLabel(d, c, m),
            overdue: overdue ? "OVERDUE" : "",
            deadline: deadline ? formatIST(deadline) : "Not published",
            rev: s?.revision ?? 0,
            last: formatIST(s?.submittedAt),
            flags: flags.map((f) => f.message).join(" | "),
          });
        }
      }
      return [
        {
          title: "Forms needing attention",
          columns: [...companyCols, { key: "form", header: "Form", width: 1.4 }, { key: "status", header: "Status", width: 1.1 }, { key: "overdue", header: "Overdue", width: 0.6 }, { key: "deadline", header: "Deadline", width: 1.3 }, { key: "rev", header: "Rev.", width: 0.4, align: "right" }, { key: "last", header: "Last submitted", width: 1.3 }, { key: "flags", header: "Flags", width: 2.5, xlsxWidth: 50 }],
          rows,
        },
      ];
    },
  },
  {
    key: "audit",
    title: "Audit log",
    description: "Most recent audit events (max 5,000).",
    landscape: true,
    companyScoped: true,
    build: async (d, extra) => {
      const q: Record<string, unknown> = { eventId: d.eventId };
      if (d.companyIds) q.companyId = { $in: d.companyIds };
      const events = await AuditEvent.find(q).sort({ createdAt: -1 }).limit(extra.auditLimit ?? 5000).lean();
      const names = new Map(d.companies.map((c) => [c._id.toString(), name(c)]));
      return [
        {
          title: "Audit events",
          columns: [{ key: "at", header: "Time (IST)", width: 1.3 }, { key: "actor", header: "Actor", width: 1.6 }, { key: "role", header: "Role", width: 0.7 }, { key: "action", header: "Action", width: 1.6 }, { key: "target", header: "Target", width: 1.2 }, { key: "company", header: "Company", width: 1.6 }, { key: "details", header: "Details", width: 3, xlsxWidth: 60 }],
          rows: events.map((e) => ({ at: formatIST(e.createdAt), actor: e.actorEmail || "system", role: e.actorRole, action: e.action, target: `${e.targetType}${e.targetId ? `:${e.targetId}` : ""}`, company: e.companyId ? (names.get(e.companyId.toString()) ?? e.companyId.toString()) : "", details: JSON.stringify(e.details ?? {}).slice(0, 1000) })),
        },
      ];
    },
  },
  {
    key: "communication",
    title: "Communication log",
    description: "Outbox deliveries with honest status (sent / simulated / skipped / failed).",
    landscape: true,
    companyScoped: true,
    build: async (d) => {
      const q: Record<string, unknown> = { eventId: d.eventId };
      if (d.companyIds) q.companyId = { $in: d.companyIds };
      const msgs = await Outbox.find(q, { html: 0, text: 0 }).sort({ createdAt: -1 }).limit(10000).lean();
      const names = new Map(d.companies.map((c) => [c._id.toString(), name(c)]));
      return [
        {
          title: "Messages",
          columns: [{ key: "at", header: "Queued (IST)", width: 1.3 }, { key: "channel", header: "Channel", width: 0.7 }, { key: "to", header: "To", width: 1.8 }, { key: "company", header: "Company", width: 1.6 }, { key: "subject", header: "Subject / template", width: 2.2 }, { key: "category", header: "Category", width: 0.9 }, { key: "status", header: "Status", width: 0.8 }, { key: "attempts", header: "Tries", width: 0.4, align: "right" }, { key: "provider", header: "Provider", width: 0.8 }, { key: "error", header: "Last error / reason", width: 1.8 }],
          rows: msgs.map((m) => ({ at: formatIST(m.createdAt), channel: m.channel, to: m.to, company: m.companyId ? (names.get(m.companyId.toString()) ?? "") : "", subject: m.subject || m.template, category: m.category, status: m.status, attempts: m.attempts, provider: m.provider, error: m.lastError })),
        },
      ];
    },
  },
];

export function getReport(key: string) {
  return REPORTS.find((r) => r.key === key) ?? null;
}
