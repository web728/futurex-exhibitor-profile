"use server";

import { revalidatePath } from "next/cache";
import { run } from "@/server/action";
import type { FormState } from "@/components/form-bits";
import { MODULE_KEYS, type ModuleKey } from "@/lib/constants";
import { parseISTLocal } from "@/lib/dates";
import { badRequest } from "@/server/errors";
import { assertAdmin, oid } from "@/server/actor";
import { Outbox } from "@/server/models";
import {
  commitImport,
  createAdmin,
  createExhibitorAccount,
  deleteCompanyData,
  parseImportXlsx,
  parsePastedList,
  previewImport,
  resendInvite,
  resendExhibitorEmails,
  revokeInvite,
  revokeSessions,
  setAdminRole,
  setCompanyCancelled,
  setTemporaryPassword,
  setUserActive,
  type ImportRow,
  type PreviewRow,
} from "@/server/services/accounts";
import { grantUnlock, reviewModule, revokeUnlock } from "@/server/services/modules";
import { acknowledgeFlags, setStallAdminFields } from "@/server/services/profile";
import { setClearance, type ClearanceField } from "@/server/services/clearance";
import { reviewPass, revokePass } from "@/server/services/passes";
import { sendAnnouncement, sendModuleReminder } from "@/server/services/announcements";
import { kickOutbox, processOutbox, retryOutboxMessage } from "@/server/messaging/outbox";
import { moveCatalogueItem, saveCatalogueItem, setCatalogueImage, extendFormDeadlines, updateDeadlines, updateEventSettings, updateList, updateRates, updateShellBands, updateTerms, updateVenue } from "@/server/services/config";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const mod = (m: string): ModuleKey => {
  if (!(MODULE_KEYS as readonly string[]).includes(m)) throw badRequest("Unknown form.");
  return m as ModuleKey;
};

async function act<T>(fn: Parameters<typeof run<T>>[0], message: string | ((d: T) => string), paths: string[] = []): Promise<FormState & { data?: T }> {
  const res = await run(fn);
  if (!res.ok) return { ok: false, error: res.error, fieldErrors: res.fieldErrors };
  for (const p of paths) revalidatePath(p, "layout");
  return { ok: true, message: typeof message === "function" ? message(res.data) : message, data: res.data };
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
export async function createExhibitorAction(_p: FormState, fd: FormData) {
  return act(
    (a) =>
      createExhibitorAccount(
        a,
        { email: s(fd, "email"), companyName: s(fd, "companyName"), contactName: s(fd, "contactName"), phone: s(fd, "phone"), stallNumber: s(fd, "stallNumber"), hall: s(fd, "hall"), areaSqm: s(fd, "areaSqm"), scheme: s(fd, "scheme") },
        { sendInvite: fd.get("sendInvite") === "on" },
      ),
    (d) => `Account created${d.inviteExpiresAt ? " and invitation queued (expires in 72 hours)" : ""}.`,
    ["/admin/exhibitors"],
  );
}

export async function previewImportAction(fd: FormData): Promise<{ ok: true; rows: PreviewRow[]; valid: number; invalid: number } | { ok: false; error: string }> {
  const res = await run(async (a) => {
    const file = fd.get("file");
    let rows: ImportRow[];
    if (file && typeof file === "object" && "arrayBuffer" in file && (file as File).size > 0) {
      if ((file as File).size > 5 * 1024 * 1024) throw badRequest("XLSX must be under 5 MB.");
      rows = await parseImportXlsx(Buffer.from(await (file as File).arrayBuffer()));
    } else rows = parsePastedList(s(fd, "text"));
    if (!rows.length) throw badRequest("No rows found.");
    if (rows.length > 2000) throw badRequest("Maximum 2,000 rows per import.");
    return previewImport(a, rows);
  });
  return res.ok ? { ok: true, ...res.data } : { ok: false, error: res.error };
}

export async function commitImportAction(rows: PreviewRow[], sendInvite: boolean) {
  const res = await run((a) =>
    commitImport(
      a,
      rows.map((r) => ({ rowNumber: r.rowNumber, email: r.email, companyName: r.companyName, contactName: r.contactName, phone: r.phone, stallNumber: r.stallNumber, hall: r.hall, areaSqm: r.areaSqm, scheme: r.scheme })),
      sendInvite,
    ),
  );
  revalidatePath("/admin/exhibitors");
  return res;
}

export async function resendInviteAction(userId: string, _p: FormState, _fd: FormData) {
  return act((a) => resendInvite(a, userId), "New invitation queued. Earlier links no longer work.", ["/admin/exhibitors"]);
}
export async function resendExhibitorEmailsAction(_p: FormState, fd: FormData): Promise<FormState> {
  const result = await run((a) => resendExhibitorEmails(a, fd.getAll("ids").map(String)));
  if (!result.ok) return { ok: false, error: result.error };
  const d = result.data;
  const message = `${d.invited} invitation(s) and ${d.reminded} login reminder(s) queued. Check Communications for delivery status.`;
  const problems = [d.skipped.length ? `Skipped (${d.skipped.length}): ${d.skipped.join(", ")}` : "", d.failed.length ? `Failed (${d.failed.length}): ${d.failed.join(", ")}` : ""].filter(Boolean).join(". ");
  revalidatePath("/admin/communications");
  return problems ? { ok: false, error: `${message} ${problems}` } : { ok: true, message };
}
export async function revokeInviteAction(userId: string, _p: FormState, _fd: FormData) {
  return act((a) => revokeInvite(a, userId), (d) => `${d.revoked} pending invitation(s) revoked.`, ["/admin/exhibitors"]);
}
export async function tempPasswordAction(userId: string, _p: FormState, _fd: FormData) {
  return act((a) => setTemporaryPassword(a, userId), (pw) => `Temporary password (shown once – share it securely): ${pw}`, []);
}
export async function setUserActiveAction(userId: string, active: boolean, _p: FormState, _fd: FormData) {
  return act((a) => setUserActive(a, userId, active), active ? "Account reactivated." : "Account deactivated and all sessions revoked.", ["/admin"]);
}
export async function revokeSessionsAction(userId: string, _p: FormState, _fd: FormData) {
  return act((a) => revokeSessions(a, userId), "All sessions for this account were signed out.");
}
export async function cancelCompanyAction(companyId: string, cancelled: boolean, _p: FormState, fd: FormData) {
  return act((a) => setCompanyCancelled(a, companyId, cancelled, s(fd, "reason")), cancelled ? "Participation cancelled. The exhibitor can no longer sign in." : "Participation reinstated.", ["/admin"]);
}
export async function deleteCompanyAction(companyId: string, _p: FormState, fd: FormData) {
  const r = await act((a) => deleteCompanyData(a, companyId, s(fd, "confirmation")), "Company and all its data were deleted.");
  if (!r.ok) return r;
  revalidatePath("/admin/exhibitors");
  revalidatePath("/admin", "page");
  return { ...r, redirectTo: "/admin/exhibitors?deleted=1" };
}
export async function createAdminAction(_p: FormState, fd: FormData) {
  const role = s(fd, "role");
  if (role !== "admin" && role !== "super_admin" && role !== "technical" && role !== "accounts") return { ok: false, error: "Choose a valid role." };
  return act((a) => createAdmin(a, { email: s(fd, "email"), name: s(fd, "name"), role }), "Admin invited.", ["/admin/admins"]);
}
export async function setAdminRoleAction(userId: string, _p: FormState, fd: FormData) {
  const role = s(fd, "role");
  if (role !== "admin" && role !== "super_admin" && role !== "technical" && role !== "accounts") return { ok: false, error: "Choose a valid role." };
  return act((a) => setAdminRole(a, userId, role), "Role updated; the admin must sign in again.", ["/admin/admins"]);
}

// ---------------------------------------------------------------------------
// Submissions, stall, clearance
// ---------------------------------------------------------------------------
export async function reviewModuleAction(companyId: string, module: string, revision: number, _p: FormState, fd: FormData) {
  const decision = s(fd, "decision") as "approved" | "changes_requested" | "rejected";
  if (!["approved", "changes_requested", "rejected"].includes(decision)) return { ok: false, error: "Choose a decision." };
  return act((a) => reviewModule(a, mod(module), companyId, decision, revision, s(fd, "reason")), "Decision recorded and the exhibitor notified.", [`/admin/exhibitors/${companyId}`, "/admin/approvals"]);
}
export async function grantUnlockAction(companyId: string, module: string, _p: FormState, fd: FormData) {
  const expires = parseISTLocal(s(fd, "expiresAt"));
  if (!expires) return { ok: false, error: "Enter a valid expiry date and time.", fieldErrors: [{ path: "expiresAt", message: "Required" }] };
  return act((a) => grantUnlock(a, companyId, mod(module), s(fd, "reason"), expires), "Unlocked. The exhibitor has been notified.", [`/admin/exhibitors/${companyId}`]);
}
export async function revokeUnlockAction(companyId: string, unlockId: string, _p: FormState, _fd: FormData) {
  return act((a) => revokeUnlock(a, unlockId), "Unlock revoked.", [`/admin/exhibitors/${companyId}`]);
}
export async function acknowledgeFlagsAction(companyId: string, module: string, _p: FormState, _fd: FormData) {
  return act((a) => acknowledgeFlags(a, companyId, mod(module)), "Flags acknowledged.", [`/admin/exhibitors/${companyId}`]);
}
export async function stallAdminFieldsAction(companyId: string, _p: FormState, fd: FormData) {
  const badge = s(fd, "badgeOverride");
  const alloc = ["table", "chair", "spotlight", "dustbin", "socket"].map((k) => s(fd, `alloc_${k}`));
  const useAlloc = alloc.some((v) => v !== "");
  return act(
    (a) =>
      setStallAdminFields(a, companyId, {
        badgeOverride: badge === "" ? null : Number(badge),
        shellAllocation: useAlloc ? { table: Number(alloc[0] || 0), chair: Number(alloc[1] || 0), spotlight: Number(alloc[2] || 0), dustbin: Number(alloc[3] || 0), socket: Number(alloc[4] || 0) } : null,
        confirmed: fd.get("confirmed") === "on",
      }),
    "Stall settings saved.",
    [`/admin/exhibitors/${companyId}`],
  );
}
export async function badgeEntitlementAction(companyId: string, version: number, _p: FormState, fd: FormData) {
  const raw = s(fd, "totalBadges");
  if (!/^\d{1,3}$/.test(raw) || Number(raw) > 500) return { ok: false, error: "Enter a total badge entitlement from 0 to 500." };
  return act((a) => setStallAdminFields(a, companyId, { badgeOverride: Number(raw), expectedVersion: version }), "Badge entitlement saved. If the form deadline has passed, use Reopen Form below.", [`/admin/exhibitors/${companyId}`, "/portal/badges", "/portal/stall", "/portal"]);
}

export async function clearanceAction(companyId: string, field: ClearanceField, value: boolean, _p: FormState, fd: FormData) {
  return act((a) => setClearance(a, companyId, field, value, s(fd, "note"), fd.get("notApplicable") === "on"), (label) => `${label}: ${value ? "recorded" : "withdrawn"}.`, [`/admin/exhibitors/${companyId}`, `/admin/exhibitors/${companyId}/possession`, "/admin", "/admin/exhibitors", "/admin/approvals", "/admin/payment-approvals", "/admin/passes", "/portal", "/portal/possession", "/portal/downloads", "/portal/passes", "/department"]);
}

export async function notifyPaymentWithdrawalAction(companyId: string, _p: FormState, fd: FormData) {
  return act((a) => setClearance(a, companyId, "fullPayment", false, s(fd, "note"), false, true), "Payment withdrawal correction recorded and email queued for this exhibitor.", [`/admin/exhibitors/${companyId}`, `/admin/exhibitors/${companyId}/possession`, "/admin/exhibitors", "/admin/approvals", "/admin", "/portal", "/portal/downloads"]);
}

// ---------------------------------------------------------------------------
// Passes
// ---------------------------------------------------------------------------
export async function reviewPassAction(passId: string, version: number, _p: FormState, fd: FormData) {
  const decision = s(fd, "decision") as "approved" | "changes_requested" | "rejected";
  if (!["approved", "changes_requested", "rejected"].includes(decision)) return { ok: false, error: "Choose a decision." };
  return act((a) => reviewPass(a, passId, decision, version, s(fd, "reason")), "Decision recorded.", ["/admin/passes", "/admin/approvals"]);
}
export async function revokePassAction(passId: string, _p: FormState, fd: FormData) {
  return act((a) => revokePass(a, passId, s(fd, "reason")), "Pass revoked. Its QR code is now invalid.", ["/admin/passes"]);
}

// ---------------------------------------------------------------------------
// Communications
// ---------------------------------------------------------------------------
export async function sendAnnouncementAction(_p: FormState, fd: FormData) {
  const channels = fd.getAll("channels").map(String) as ("in_app" | "email" | "whatsapp")[];
  return act(
    (a) =>
      sendAnnouncement(a, {
        title: s(fd, "title"),
        body: String(fd.get("body") ?? ""),
        category: s(fd, "category") === "marketing" ? "marketing" : "transactional",
        audience: s(fd, "audience") === "selected" ? "selected" : "all",
        companyIds: fd.getAll("companyIds").map(String),
        channels,
        requestId: s(fd, "requestId"),
      }),
    (d) => (d.duplicate ? "This announcement was already sent (duplicate submit ignored)." : `Queued for ${d.recipients} exhibitor(s)${d.skippedOptOut ? `; ${d.skippedOptOut} skipped (marketing opt-out)` : ""}.`),
    ["/admin/communications"],
  );
}
export async function sendReminderAction(_p: FormState, fd: FormData) {
  const channels = fd.getAll("channels").map(String) as ("in_app" | "email" | "whatsapp")[];
  return act(
    (a) => sendModuleReminder(a, mod(s(fd, "module")), { audience: "selected", companyIds: fd.getAll("companyIds").map(String), statusFilter: s(fd, "statusFilter"), channels, note: String(fd.get("note") ?? "") }),
    (d) => d.recipients
      ? `Reminder queued for ${d.recipients} exhibitor(s).${d.skippedNoLongerMatching ? ` ${d.skippedNoLongerMatching} no longer match and were skipped.` : ""}`
      : "No reminders queued. The selected exhibitors no longer match this filter.",
    ["/admin/communications"],
  );
}
export async function processOutboxAction(_p: FormState, _fd: FormData) {
  return act(async (actor) => { assertAdmin(actor); return processOutbox({ limit: 200, budgetMs: 30_000 }); }, (r) => `Processed ${r.processed}: ${r.sent} sent, ${r.simulated} simulated (local adapter), ${r.skipped} skipped, ${r.retrying} retrying, ${r.failed} failed.`, ["/admin/communications"]);
}
export async function retryOutboxAction(id: string, _p: FormState, _fd: FormData) {
  return act(async (actor) => { assertAdmin(actor); const message = await Outbox.exists({ _id: oid(id), $or: [{ eventId: oid(actor.eventId) }, { eventId: null }] }); if (!message) return false; const ok = await retryOutboxMessage(id); if (ok) await kickOutbox(); return ok; }, (ok) => (ok ? "Re-queued." : "Nothing to retry."), ["/admin/communications"]);
}

// ---------------------------------------------------------------------------
// Settings (super admin – enforced in services)
// ---------------------------------------------------------------------------
export async function updateRatesAction(version: number, _p: FormState, fd: FormData) {
  return act((a) => updateRates(a, version, { gstPercent: s(fd, "gstPercent"), singlePhase: s(fd, "singlePhase"), threePhase: s(fd, "threePhase"), deposit: s(fd, "deposit"), singlePhaseUSD: s(fd, "singlePhaseUSD"), threePhaseUSD: s(fd, "threePhaseUSD"), depositUSD: s(fd, "depositUSD"), indoorMaxHeightFeet: s(fd, "indoorMaxHeightFeet"), maxLimitedAdmins: s(fd, "maxLimitedAdmins") }), "Rates saved. Existing submissions keep their rate snapshots.", ["/admin/settings"]);
}
export async function updateDeadlinesAction(version: number, _p: FormState, fd: FormData) {
  const input: Record<string, string> = {};
  for (const k of MODULE_KEYS) input[k] = s(fd, k);
  return act((a) => updateDeadlines(a, version, input), "Deadlines saved.", ["/"]);
}
export async function extendFormDeadlinesAction(version: number, _p: FormState, fd: FormData) {
  return act((a) => extendFormDeadlines(a, version, s(fd, "deadline")), (d) => d.extended ? `${d.extended} form deadline(s) extended for all exhibitors. Later deadlines and open forms are unchanged.` : "No earlier deadlines needed extending.", ["/"]);
}
export async function updateShellBandsAction(version: number, _p: FormState, fd: FormData) {
  const n = Number(s(fd, "count"));
  const bands = Array.from({ length: n }, (_, i) => ({
    minArea: Number(s(fd, `b${i}_min`)),
    maxArea: Number(s(fd, `b${i}_max`)),
    table: Number(s(fd, `b${i}_table`)),
    chair: Number(s(fd, `b${i}_chair`)),
    spotlight: Number(s(fd, `b${i}_spotlight`)),
    dustbin: Number(s(fd, `b${i}_dustbin`)),
    socket: Number(s(fd, `b${i}_socket`)),
    provisional: fd.get(`b${i}_provisional`) === "on",
  })).filter((_b, i) => s(fd, `b${i}_min`) !== "" && fd.get(`b${i}_delete`) !== "on");
  return act((a) => updateShellBands(a, version, bands), "Shell allocations saved.", ["/"]);
}
export async function updateTermsAction(version: number, key: "design" | "general", _p: FormState, fd: FormData) {
  return act((a) => updateTerms(a, version, key, { title: s(fd, "title"), body: String(fd.get("body") ?? "") }), "Terms saved as a new version.", ["/"]);
}
export async function updateListAction(version: number, list: "contacts" | "services" | "faq" | "schedule", _p: FormState, fd: FormData) {
  let items: unknown;
  try {
    items = JSON.parse(String(fd.get("json") ?? "[]"));
  } catch {
    return { ok: false, error: "Invalid data." };
  }
  return act((a) => updateList(a, version, list, items), "Saved.", ["/"]);
}
export async function updateEventSettingsAction(version: number, _p: FormState, fd: FormData) {
  return act(
    (a) => updateEventSettings(a, version, { startDate: s(fd, "startDate"), endDate: s(fd, "endDate"), visitorOpen: s(fd, "visitorOpen"), visitorClose: s(fd, "visitorClose"), scheduleStatus: s(fd, "scheduleStatus") }),
    "Exhibition settings saved.",
    ["/"],
  );
}
export async function updateVenueAction(version: number, _p: FormState, fd: FormData) {
  return act((a) => updateVenue(a, version, { mapUrl: s(fd, "mapUrl"), venueNotes: s(fd, "venueNotes"), supportEmail: s(fd, "supportEmail"), tagline: s(fd, "tagline") }), "Venue & support details saved.", ["/"]);
}
export async function saveCatalogueItemAction(id: string | null, _p: FormState, fd: FormData) {
  return act((a) => saveCatalogueItem(a, { id: id ?? undefined, name: s(fd, "name"), description: s(fd, "description"), priceINR: s(fd, "priceINR"), priceUSD: s(fd, "priceUSD"), enabled: fd.get("enabled") === "on" }), "Catalogue item saved.", ["/admin/settings/catalogue"]);
}
export async function moveCatalogueItemAction(id: string, direction: "up" | "down", _p: FormState, _fd: FormData) {
  return act((a) => moveCatalogueItem(a, id, direction), "Order updated.", ["/admin/settings/catalogue"]);
}
export async function setCatalogueImageAction(id: string, assetId: string | null) {
  const res = await run((a) => setCatalogueImage(a, id, assetId));
  revalidatePath("/admin/settings/catalogue");
  return res;
}
