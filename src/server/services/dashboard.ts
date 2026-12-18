import { Types } from "mongoose";
import { Approval, Clearance, Company, EventConfig, Membership, ModuleSubmission, Pass, Revision, Stall, User, type CompanyDoc, type EventConfigDoc, type ModuleSubmissionDoc, type StallDoc, type UserDoc } from "@/server/models";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import { MODULE_KEYS, type ModuleKey, type SubmissionStatus } from "@/lib/constants";
import { escapeRegex } from "@/lib/sanitize";
import type { CatalogueData } from "@/lib/schemas";
import { wordCount } from "@/lib/text";
import { APPROVAL_MODULES, applicability, requiresApproval, type Applicability } from "./modules";
import { isProfileComplete } from "./profile";
import { clearanceSummary, possessionIsApproved } from "@/lib/clearance-state";

export interface ModuleCell {
  module: ModuleKey;
  applicability: Applicability;
  status: SubmissionStatus;
  overdue: boolean;
  locked: boolean;
  awaitingApproval: boolean;
  revision: number;
  flags: number;
  deadline: Date | null;
}

export interface CompanyRow {
  company: CompanyDoc;
  stall: StallDoc | null;
  account: Pick<UserDoc, "_id" | "email" | "status" | "lastLoginAt"> | null;
  modules: ModuleCell[];
  applicableCount: number;
  doneCount: number;
  progress: number;
  clearance: ReturnType<typeof clearanceSummary>;
  overdueCount: number;
  awaitingApprovalCount: number;
  flaggedCount: number;
  profileComplete: boolean;
  duplicateStall: boolean;
}

const DONE: SubmissionStatus[] = ["submitted", "not_required", "approved"];

export function moduleCell(module: ModuleKey, stall: StallDoc | null, sub: ModuleSubmissionDoc | undefined, config: EventConfigDoc, now = new Date()): ModuleCell {
  const a = applicability(module, stall);
  const status = sub?.status ?? "not_started";
  const deadline = config.deadlines?.[module] ? new Date(config.deadlines[module]!) : null;
  const passed = !!deadline && now > deadline;
  const awaitingApproval = status === "submitted" && !!sub?.submitted && requiresApproval(module, sub.submitted);
  return {
    module,
    applicability: a,
    status,
    overdue: a !== "not_applicable" && passed && !DONE.includes(status),
    locked: passed, // per-company unlocks are resolved on the detail page
    awaitingApproval,
    revision: sub?.revision ?? 0,
    flags: (sub?.flags ?? []).filter((f) => !f.acknowledged).length,
    deadline,
  };
}

function isDone(cell: ModuleCell): boolean {
  if (cell.applicability === "not_applicable") return true;
  if (cell.status === "approved" || cell.status === "not_required") return true;
  return cell.status === "submitted" && !cell.awaitingApproval;
}

export async function buildCompanyRows(eventId: Types.ObjectId, filter: Record<string, unknown> = {}): Promise<CompanyRow[]> {
  const [companies, config] = await Promise.all([
    Company.find({ eventId, ...filter }).sort({ legalName: 1 }).lean<CompanyDoc[]>(),
    EventConfig.findOne({ eventId }).lean<EventConfigDoc>(),
  ]);
  if (!config) return [];
  const ids = companies.map((c) => c._id);
  const [stalls, subs, members, clearances] = await Promise.all([
    Stall.find({ eventId, companyId: { $in: ids } }).lean<StallDoc[]>(),
    ModuleSubmission.find({ eventId, companyId: { $in: ids } }, { draft: 0 }).lean<ModuleSubmissionDoc[]>(),
    Membership.find({ eventId, companyId: { $in: ids } }).lean(),
    Clearance.find({ eventId, companyId: { $in: ids } }).lean(),
  ]);
  const users = await User.find({ _id: { $in: members.map((m) => m.userId) } }, { email: 1, status: 1, lastLoginAt: 1 }).lean<UserDoc[]>();
  const clearanceBy = new Map(clearances.map(c => [String(c.companyId), c]));
  const stallBy = new Map(stalls.map((s) => [s.companyId.toString(), s]));
  const userBy = new Map(members.map((m) => [m.companyId.toString(), users.find((u) => u._id.equals(m.userId)) ?? null]));
  const subBy = new Map<string, ModuleSubmissionDoc>();
  for (const s of subs) subBy.set(`${s.companyId}:${s.module}`, s);
  const allStalls = await Stall.find({ eventId }, { stallKey: 1 }).lean();
  const stallKeyCount = new Map<string, number>();
  for (const s of allStalls) stallKeyCount.set(s.stallKey, (stallKeyCount.get(s.stallKey) ?? 0) + 1);
  const now = new Date();
  return companies.map((company) => {
    const stall = stallBy.get(company._id.toString()) ?? null;
    const payment = clearanceBy.get(String(company._id));
    const possession = subBy.get(`${company._id}:possession`);
    const clearance = clearanceSummary(payment, possession);
    const modules = MODULE_KEYS.map((m) => {
      const sub = subBy.get(`${company._id}:${m}`);
      return moduleCell(m, stall, m === "possession" && sub?.status === "approved" && !clearance.possessionApproved ? { ...sub, status: "submitted" } : sub, config, now);
    });
    const applicable = modules.filter((m) => m.applicability !== "not_applicable");
    const done = applicable.filter(isDone).length;
    const profileComplete = isProfileComplete(company);
    const total = applicable.length + 2; // + profile + stall
    const doneAll = done + (profileComplete ? 1 : 0) + (stall ? 1 : 0);
    return {
      company,
      stall,
      account: userBy.get(company._id.toString()) ?? null,
      modules,
      applicableCount: applicable.length,
      doneCount: done,
      progress: Math.round((doneAll / total) * 100),
      clearance,
      overdueCount: modules.filter((m) => m.overdue).length,
      awaitingApprovalCount: modules.filter((m) => m.awaitingApproval).length,
      flaggedCount: modules.reduce((s, m) => s + m.flags, 0),
      profileComplete,
      duplicateStall: !!stall && (stallKeyCount.get(stall.stallKey) ?? 0) > 1,
    };
  });
}

export interface ExhibitorListFilter {
  q?: string;
  scheme?: string;
  hall?: string;
  account?: string;
  module?: string;
  state?: string;
  companyStatus?: string;
  page?: number;
  pageSize?: number;
}

export async function listExhibitors(actor: Actor, f: ExhibitorListFilter) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const filter: Record<string, unknown> = {};
  if (f.companyStatus === "cancelled") filter.status = "cancelled";
  else if (f.companyStatus !== "all") filter.status = "active";
  let rows = await buildCompanyRows(eventId, filter);
  if (f.q?.trim()) {
    const re = new RegExp(escapeRegex(f.q.trim().slice(0, 100)), "i");
    rows = rows.filter((r) => re.test(r.company.legalName) || re.test(r.company.displayName) || re.test(r.company.accountEmail) || (r.stall && (re.test(r.stall.stallNumber) || re.test(`${r.stall.hall}-${r.stall.stallNumber}`))));
  }
  if (f.scheme) rows = rows.filter((r) => (f.scheme === "none" ? !r.stall : r.stall?.scheme === f.scheme));
  const hallFilter = f.hall?.toUpperCase();
  if (hallFilter) rows = rows.filter((r) => r.stall?.hall === hallFilter);
  if (f.account) rows = rows.filter((r) => r.account?.status === f.account);
  const mod = MODULE_KEYS.find((m) => m === f.module);
  if (f.state) {
    rows = rows.filter((r) => {
      const cells = mod ? r.modules.filter((c) => c.module === mod) : r.modules;
      switch (f.state) {
        case "pending":
          return cells.some((c) => c.applicability !== "not_applicable" && ["not_started", "draft", "changes_requested"].includes(c.status));
        case "overdue":
          return cells.some((c) => c.overdue);
        case "awaiting_approval":
          return cells.some((c) => c.awaitingApproval);
        case "revised":
          return cells.some((c) => c.revision > 1);
        case "flagged":
          return cells.some((c) => c.flags > 0) || r.duplicateStall;
        case "complete":
          return r.progress === 100;
        default:
          return true;
      }
    });
  }
  const pageSize = Math.min(100, Math.max(10, f.pageSize ?? 25));
  const total = rows.length;
  const page = Math.min(Math.max(1, f.page ?? 1), Math.max(1, Math.ceil(total / pageSize)));
  const halls = [...new Set((await Stall.find({ eventId }, { hall: 1 }).lean()).map((s) => s.hall))].sort();
  return { rows: rows.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize, halls };
}

export async function adminOverview(actor: Actor) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const rows = await buildCompanyRows(eventId, { status: "active" });
  const perModule = MODULE_KEYS.map((m) => {
    const cells = rows.map((r) => r.modules.find((c) => c.module === m)!).filter((c) => c.applicability !== "not_applicable");
    return {
      module: m,
      applicable: cells.length,
      done: cells.filter((c) => ["submitted", "approved", "not_required"].includes(c.status)).length,
      pending: cells.filter((c) => ["not_started", "draft", "changes_requested"].includes(c.status)).length,
      awaiting: cells.filter((c) => c.awaitingApproval).length,
      overdue: cells.filter((c) => c.overdue).length,
    };
  });
  const [pendingPasses, recentRevisions, recentApprovals] = await Promise.all([
    Pass.countDocuments({ eventId, status: "submitted" }),
    Revision.find({ eventId, revision: { $gt: 1 } }).sort({ createdAt: -1 }).limit(8).lean(),
    Approval.find({ eventId }).sort({ createdAt: -1 }).limit(8).lean(),
  ]);
  const names = new Map(rows.map((r) => [r.company._id.toString(), r.company.displayName || r.company.legalName]));
  return {
    exhibitors: rows.length,
    invited: rows.filter((r) => r.account?.status === "invited").length,
    active: rows.filter((r) => r.account?.status === "active").length,
    complete: rows.filter((r) => r.progress === 100).length,
    allCleared: rows.filter((r) => r.progress === 100 && r.clearance.allCleared).length,
    overdueCompanies: rows.filter((r) => r.overdueCount > 0).length,
    awaitingApproval: rows.reduce((s, r) => s + r.awaitingApprovalCount, 0),
    flagged: rows.filter((r) => r.flaggedCount > 0 || r.duplicateStall).length,
    pendingPasses,
    perModule,
    recentRevisions: recentRevisions.map((r) => ({ ...r, companyName: names.get(r.companyId.toString()) ?? "—" })),
    recentApprovals: recentApprovals.map((a) => ({ ...a, companyName: names.get(a.companyId.toString()) ?? "—" })),
  };
}

export async function approvalQueue(actor: Actor) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const subs = await ModuleSubmission.find({ eventId, $or: [{ status: "submitted", module: { $in: APPROVAL_MODULES } }, { status: "approved", module: "possession" }] }, { draft: 0 }).sort({ submittedAt: 1 }).lean<ModuleSubmissionDoc[]>();
  const approvedPossession = subs.filter(s => s.module === "possession" && s.status === "approved");
  const clearances = await Clearance.find({ eventId, companyId: { $in: approvedPossession.map(s => s.companyId) } }).lean();
  const clearanceBy = new Map(clearances.map(c => [String(c.companyId), c]));
  const pending = subs.filter((s) => requiresApproval(s.module, s.submitted) && (s.status === "submitted" || !possessionIsApproved(clearanceBy.get(String(s.companyId)), s)));
  const passes = await Pass.find({ eventId, status: "submitted" }).sort({ submittedAt: 1 }).lean();
  const companyIds = [...pending.map((s) => s.companyId), ...passes.map((p) => p.companyId)];
  const companies = await Company.find({ _id: { $in: companyIds } }, { legalName: 1, displayName: 1, status: 1 }).lean();
  const names = new Map(companies.map((c) => [c._id.toString(), c.displayName || c.legalName]));
  return {
    modules: pending.map((s) => ({ id: s._id.toString(), companyId: s.companyId.toString(), companyName: names.get(s.companyId.toString()) ?? "—", module: s.module, technicalVerified: s.technicalReview?.decision === "approved" && s.technicalReview.revision === s.revision, revision: s.revision, submittedAt: s.submittedAt, flags: s.flags.filter((f) => !f.acknowledged).length })),
    passes: passes.map((p) => ({ id: p._id.toString(), companyId: p.companyId.toString(), companyName: names.get(p.companyId.toString()) ?? "—", type: p.type, passNumber: p.passNumber, version: p.version, submittedAt: p.submittedAt, warnings: (p.warnings ?? []).length })),
  };
}

export interface ChecklistItem {
  key: string;
  label: string;
  required: boolean;
  done: boolean;
}

export function catalogueChecklist(d: CatalogueData): { items: ChecklistItem[]; requiredDone: number; requiredTotal: number } {
  const items: ChecklistItem[] = [
    { key: "representation", label: "Representation type", required: true, done: !!d.representation },
    ...(d.representation === "agent" || d.representation === "indian_office"
      ? [{ key: "represented", label: "Represented company details", required: true, done: !!(d.represented.companyName.trim() && d.represented.country.trim()) }]
      : []),
    { key: "productsDescription", label: "Products / services description (≤50 words)", required: true, done: !!d.productsDescription.trim() && wordCount(d.productsDescription) <= 50 },
    { key: "productsDisplayed", label: "Products to be displayed (≤50 words)", required: true, done: !!d.productsDisplayed.trim() && wordCount(d.productsDisplayed) <= 50 },
    { key: "logo", label: "Company logo", required: true, done: !!d.logoAssetId },
    { key: "brochure", label: "Brochure (PDF)", required: false, done: !!d.brochureAssetId },
    { key: "video", label: "Video (file or link)", required: false, done: !!d.videoAssetId || !!d.videoLink.trim() },
    { key: "photos", label: `Product photos (${d.productPhotoAssetIds.length}/10)`, required: false, done: d.productPhotoAssetIds.length > 0 },
    { key: "targetBuyers", label: "Target buyers", required: false, done: !!d.targetBuyers.trim() },
  ];
  const req = items.filter((i) => i.required);
  return { items, requiredDone: req.filter((i) => i.done).length, requiredTotal: req.length };
}
