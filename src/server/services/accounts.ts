import { Types } from "mongoose";
import ExcelJS from "exceljs";
import {
  Announcement,
  Approval,
  Asset,
  AuthToken,
  Clearance,
  Company,
  FormUnlock,
  Membership,
  ModuleSubmission,
  Notification,
  OfficialDocumentSnapshot,
  Interaction,
  VisitMeeting,
  MatchVector,
  LeadFollowup,
  EngagementMessage,
  Outbox,
  Pass,
  Revision,
  Stall,
  User,
  type AuthTokenDoc,
  type CompanyDoc,
  type UserDoc,
} from "@/server/models";
import { assertAdmin, assertSuperAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest, conflict, forbidden, invalid, notFound, AppError } from "@/server/errors";
import { burnPasswordCheck, checkPasswordPolicy, generateTemporaryPassword, hashPassword, randomToken, sha256Hex, verifyPassword } from "@/server/security/crypto";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { enqueue, kickOutbox } from "@/server/messaging/outbox";
import { renderEmail } from "@/server/messaging/templates";
import { isEmail, normalizeEmail } from "@/lib/text";
import { SCHEMES, SCHEME_LABELS, type Role, type Scheme } from "@/lib/constants";
import { getConfig, getCurrentEvent } from "./event";
import { upsertStallInternal } from "./profile";
import { getStorage } from "@/server/storage";

export const INVITE_TTL_HOURS = 72;
export const RESET_TTL_MINUTES = 60;
const LOCK_AFTER_FAILURES = 10;
const LOCK_MINUTES = 15;

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------

export class LoginError extends Error {
  constructor(public readonly reason: "invalid" | "locked" | "rate_limited" | "account_setup") {
    super(reason);
  }
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  sv: number;
}

export async function authenticate(emailRaw: string, password: string, ip = "unknown"): Promise<AuthenticatedUser> {
  const email = normalizeEmail(String(emailRaw ?? ""));
  if (!isEmail(email) || typeof password !== "string" || password.length === 0 || password.length > 256) {
    console.warn("[auth:accounts] Invalid input");
    throw new LoginError("invalid");
  }
  try {
    console.info("[auth:accounts] rate-limit:start");
    await consumeRateLimit("login", `${email}|${ip}`, 10, 15 * 60);
    await consumeRateLimit("login-ip", ip, 200, 15 * 60);
    console.info("[auth:accounts] rate-limit:ok");
  } catch (e) {
    if (e instanceof AppError && e.code === "rate_limited") throw new LoginError("rate_limited");
    throw e;
  }
  console.info("[auth:accounts] user-query:start");
  const user = await User.findOne({ email }).lean<UserDoc>();
  console.info("[auth:accounts] user-query:ok");
  if (!user || user.status !== "active" || !user.passwordHash) {
    console.warn("[auth:accounts] Account unavailable");
    console.info("[auth:accounts] dummy-hash:start");
    await burnPasswordCheck(password);
    console.info("[auth:accounts] dummy-hash:ok");
    throw new LoginError("invalid");
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new LoginError("locked");
  let ok: boolean;
  try {
    console.info("[auth:accounts] password-check:start");
    ok = await verifyPassword(user.passwordHash, password);
    console.info("[auth:accounts] password-check:ok");
  } catch (error) {
    console.error("[auth:accounts] Password verification failed", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
    throw error;
  }
  if (!ok) {
    console.warn("[auth:accounts] Password mismatch");
    const failed = user.failedLogins + 1;
    const lock = failed >= LOCK_AFTER_FAILURES;
    await User.updateOne(
      { _id: user._id },
      lock ? { $set: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } } : { $inc: { failedLogins: 1 } },
    );
    if (lock) await audit(null, "auth.account_locked", { type: "user", id: user._id }, { email });
    throw new LoginError(lock ? "locked" : "invalid");
  }
  console.info("[auth:accounts] login-update:start");
  // Check the same membership required by getSession, before issuing a cookie.
  // Only disclose this separate setup issue AFTER a correct password.
  if (user.role === "exhibitor") {
    const event = await getCurrentEvent();
    const member = await Membership.findOne({ userId: user._id, eventId: event._id }).lean();
    if (!member || !(await Company.exists({ _id: member.companyId, eventId: event._id, status: { $ne: "cancelled" } }))) {
      throw new LoginError("account_setup");
    }
  }
  // Legacy accounts without a persisted sessionVersion otherwise receive a JWT
  // that can never satisfy the session guard. Repair only after verification.
  const version = user.sessionVersion ?? 1;
  const fresh = await User.findOneAndUpdate(
    { _id: user._id, status: "active", passwordHash: user.passwordHash, sessionVersion: user.sessionVersion ?? null },
    { $set: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date(), sessionVersion: version } },
    { returnDocument: "after" },
  ).lean<UserDoc>();
  if (!fresh) throw new LoginError("invalid"); // password/account changed concurrently
  console.info("[auth:accounts] login-update:ok");
  return { id: fresh._id.toString(), email: fresh.email, name: fresh.name, role: fresh.role, sv: fresh.sessionVersion };
}

// ---------------------------------------------------------------------------
// Tokens (invite / reset)
// ---------------------------------------------------------------------------

async function issueToken(type: "invite" | "reset", userId: Types.ObjectId, createdBy: Types.ObjectId | null) {
  await AuthToken.updateMany({ userId, type, usedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
  const raw = randomToken(32);
  const ttlMs = type === "invite" ? INVITE_TTL_HOURS * 3600_000 : RESET_TTL_MINUTES * 60_000;
  const expiresAt = new Date(Date.now() + ttlMs);
  await AuthToken.create({
    type,
    userId,
    tokenHash: sha256Hex(raw),
    expiresAt,
    createdBy,
    purgeAt: new Date(expiresAt.getTime() + 30 * 86400_000),
  });
  return { raw, expiresAt };
}

async function findValidToken(type: "invite" | "reset", raw: string): Promise<AuthTokenDoc> {
  if (typeof raw !== "string" || raw.length < 20 || raw.length > 100) throw badRequest("This link is invalid or has expired.");
  const t = await AuthToken.findOne({ tokenHash: sha256Hex(raw), type }).lean<AuthTokenDoc>();
  if (!t || t.usedAt || t.revokedAt || t.expiresAt <= new Date()) throw badRequest("This link is invalid or has expired.");
  return t;
}

/** Atomically consume a token so it can only be used once even under concurrent requests. */
async function consumeToken(id: Types.ObjectId) {
  const r = await AuthToken.updateOne({ _id: id, usedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } }, { $set: { usedAt: new Date() } });
  if (r.modifiedCount !== 1) throw badRequest("This link is invalid or has expired.");
}

export async function inspectInvite(raw: string): Promise<{ email: string; name: string }> {
  const t = await findValidToken("invite", raw);
  const u = await User.findById(t.userId).lean<UserDoc>();
  if (!u || u.status === "deactivated") throw badRequest("This link is invalid or has expired.");
  return { email: u.email, name: u.name };
}

async function sendInviteEmail(user: Pick<UserDoc, "_id" | "email" | "name" | "role">, raw: string, eventId: string | null, processNow = true) {
  const portal = user.role === "exhibitor" ? "exhibitor portal" : "admin console";
  const { text, html } = renderEmail({
  heading: "Your Exhibitor Portal Access – Odisha Mining Expo 2027",
    paragraphs: [
      `Hello ${user.name},`,
      `An account has been created for you on the ${portal} of the 5th Odisha Mining & Infrastructure International Expo 2027.`,
      `Use the button below to set your password. The link can be used once and expires in ${INVITE_TTL_HOURS} hours.`,
    ],
    cta: { label: "Set Your Password", path: `/invite/${raw}` },
    footerNote: "If you did not expect this email, you can ignore it.",
  });
  await enqueue({
    channel: "email",
    to: user.email,
    subject: "Your Odisha Mining Expo 2027 Exhibitor Portal Access",
    text,
    html,
    template: "invite",
    idempotencyKey: `invite:${sha256Hex(raw)}`,
    eventId,
    userId: user._id,
  });
  if (processNow) await kickOutbox();
}

export async function acceptInvite(raw: string, password: string): Promise<{ email: string }> {
  const t = await findValidToken("invite", raw);
  const user = await User.findById(t.userId).lean<UserDoc>();
  if (!user || user.status === "deactivated") throw badRequest("This link is invalid or has expired.");
  const policy = checkPasswordPolicy(password, user.email);
  if (!policy.ok) throw invalid([{ path: "password", message: policy.error! }], policy.error);
  const passwordHash = await hashPassword(password);
  await consumeToken(t._id);
  const updated = await User.updateOne(
    { _id: user._id, status: user.status, sessionVersion: user.sessionVersion ?? null },
    { $set: { passwordHash, status: "active", mustChangePassword: false, passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null, sessionVersion: (user.sessionVersion ?? 0) + 1 } },
  );
  if (!updated.modifiedCount) throw badRequest("Account changed. Please sign in or request a fresh link.");
  await AuthToken.updateMany({ userId: user._id, usedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit(null, "auth.invite_accepted", { type: "user", id: user._id }, { email: user.email });
  return { email: user.email };
}

export async function resendInvite(actor: Actor, userId: string) {
  assertAdmin(actor);
  const user = await User.findById(oid(userId)).lean<UserDoc>();
  if (!user) throw notFound();
  if (user.role !== "exhibitor") assertSuperAdmin(actor);
  if (user.status === "deactivated") throw badRequest("Reactivate the account before re-inviting.");
  const { raw, expiresAt } = await issueToken("invite", user._id, oid(actor.userId));
  await sendInviteEmail(user, raw, actor.eventId);
  await audit(actor, "account.invite_resent", { type: "user", id: user._id }, { email: user.email });
  return { expiresAt };
}

/** Send only to selected, eligible companies in the current event. Active accounts keep their passwords. */
export async function resendExhibitorEmails(actor: Actor, companyIds: string[]) {
  assertAdmin(actor);
  const ids = [...new Set(companyIds.map((id) => oid(id).toString()))];
  if (!ids.length || ids.length > 100) throw badRequest("Select between 1 and 100 exhibitors.");
  const eventId = oid(actor.eventId);
  const companies = await Company.find({ eventId, _id: { $in: ids } }).lean<CompanyDoc[]>();
  const memberships = await Membership.find({ eventId, companyId: { $in: companies.map((c) => c._id) } }).lean();
  const users = await User.find({ _id: { $in: memberships.map((m) => m.userId) }, role: "exhibitor", status: { $in: ["active", "invited"] } }).lean<UserDoc[]>();
  const result = { invited: 0, reminded: 0, skipped: [] as string[], failed: [] as string[] };
  for (const id of ids) {
    const company = companies.find((c) => c._id.toString() === id);
    const member = memberships.find((m) => m.companyId.toString() === id);
    const user = member && users.find((u) => u._id.equals(member.userId));
    if (!company || company.status !== "active" || !user || user.email !== company.accountEmail) {
      result.skipped.push(company?.accountEmail ?? id);
      continue;
    }
    try {
      if (user.status === "invited") {
        const current = await AuthToken.findOne({
          userId: user._id, type: "invite", usedAt: null, revokedAt: null, expiresAt: { $gt: new Date(Date.now() + 5 * 60_000) },
        }).sort({ createdAt: -1 }).lean<AuthTokenDoc>();
        const queued = current && await Outbox.exists({ idempotencyKey: `invite:${current.tokenHash}`, to: user.email, status: { $in: ["pending", "processing"] } });
        if (!queued) {
          const { raw } = await issueToken("invite", user._id, oid(actor.userId));
          await sendInviteEmail(user, raw, actor.eventId, false);
        }
        result.invited++;
      } else {
        const { text, html } = renderEmail({
         heading: "Action Required: Complete Your Exhibitor Forms",
paragraphs: [
  `Dear ${user.name},`,
  "This is a reminder to complete your exhibitor forms for the 5th Odisha Mining & Infrastructure International Expo 2027.",
  "Please log in to the Exhibitor Portal using your existing credentials, review your form requirements and deadlines, and submit any pending forms at the earliest.",
  "You can continue using your existing password. If you have forgotten it, please use the Forgot Password option on the login page.",
  "Thank you for your cooperation. We look forward to your participation in the exhibition.",
],
          cta: { label: "Open Exhibitor Portal", path: "/login" },
        });
        await enqueue({
          channel: "email", to: user.email, subject: "Reminder: Complete your exhibitor forms",
          text, html, template: "exhibitor-login-reminder",
          idempotencyKey: `exhibitor-login-reminder:${randomToken(16)}`,
          eventId, companyId: company._id, userId: user._id,
        });
        result.reminded++;
      }
    } catch {
      result.failed.push(company.accountEmail);
      continue;
    }
    await audit(actor, "account.bulk_email_queued", { type: "user", id: user._id, companyId: company._id }, { email: user.email, kind: user.status === "invited" ? "invite" : "reminder" });
  }
  if (result.invited || result.reminded) await kickOutbox();
  return result;
}

export async function revokeInvite(actor: Actor, userId: string) {
  assertAdmin(actor);
  const u = await User.findById(oid(userId)).lean<UserDoc>();
  if (!u) throw notFound();
  if (u.role !== "exhibitor") assertSuperAdmin(actor);
  const r = await AuthToken.updateMany({ userId: oid(userId), type: "invite", usedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit(actor, "account.invite_revoked", { type: "user", id: userId }, { revoked: r.modifiedCount });
  return { revoked: r.modifiedCount };
}

export async function inviteStatus(userId: Types.ObjectId) {
  const t = await AuthToken.findOne({ userId, type: "invite" }).sort({ createdAt: -1 }).lean<AuthTokenDoc>();
  if (!t) return { state: "none" as const };
  if (t.usedAt) return { state: "accepted" as const, at: t.usedAt };
  if (t.revokedAt) return { state: "revoked" as const, at: t.revokedAt };
  if (t.expiresAt <= new Date()) return { state: "expired" as const, at: t.expiresAt };
  return { state: "pending" as const, expiresAt: t.expiresAt };
}

// ---------------------------------------------------------------------------
// Password reset / change / temporary password
// ---------------------------------------------------------------------------

export async function requestPasswordReset(emailRaw: string, ip = "unknown"): Promise<void> {
  const email = normalizeEmail(String(emailRaw ?? ""));
  if (!isEmail(email)) return;
  const trace = sha256Hex(email).slice(0, 16);
  try {
    await consumeRateLimit("reset", email, 5, 3600);
    await consumeRateLimit("reset-ip", ip, 100, 3600);
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== "rate_limited") throw error;
    console.info("[auth:reset] rate_limited", { trace });
    return; // never reveal anything
  }
  const user = await User.findOne({ email, status: { $in: ["active", "invited"] } }).lean<UserDoc>();
  if (!user) {
    console.info("[auth:reset] no_eligible_account", { trace });
    return;
  }
  // An invited exhibitor has no password yet. Only recover an existing valid
  // invitation; never recreate an invitation deliberately revoked or withheld by admin.
  if (user.status === "invited") {
    if (user.role !== "exhibitor") return;
    const membership = await Membership.findOne({ userId: user._id }).lean();
    if (!membership || !(await Company.exists({ _id: membership.companyId, eventId: membership.eventId, status: "active" }))) {
      console.info("[auth:reset] invited_account_unavailable", { trace });
      return;
    }
    const token = await AuthToken.findOne({ userId: user._id, type: "invite", usedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean<AuthTokenDoc>();
    if (!token) {
      console.info("[auth:reset] no_valid_invitation_admin_resend_required", { trace });
      return;
    }
    const key = `invite:${token.tokenHash}`;
    // Reuse the original link. Pending/processing messages retain their current lease/backoff.
    const message = await Outbox.findOne({ idempotencyKey: key, userId: user._id, to: user.email }).select("_id status").lean();
    if (!message) {
      console.info("[auth:reset] invitation_outbox_missing_admin_resend_required", { trace });
      return;
    }
    await Outbox.updateOne({ _id: message._id, $or: [
      { status: { $in: ["failed", "skipped"] } },
      { status: { $in: ["sent", "simulated"] }, updatedAt: { $lte: new Date(Date.now() - 60_000) } },
    ] }, { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date(), lockedUntil: null, lastError: "", providerMessageId: "", deliveredAt: null } });
    await audit(null, "auth.invite_recovery_requested", { type: "user", id: user._id }, {});
    console.info("[auth:reset] invitation_recovery_queued", { trace });
    await kickOutbox();
    return;
  }
  const leaseUntil = new Date(Date.now() + 60_000);
  const claimed = await User.updateOne(
    { _id: user._id, status: "active", $or: [{ resetMailLeaseUntil: null }, { resetMailLeaseUntil: { $lte: new Date() } }] },
    { $set: { resetMailLeaseUntil: leaseUntil } },
  );
  if (!claimed.modifiedCount) return; // another request is already preparing this email
  try {
    const existing = await AuthToken.findOne({
      userId: user._id, type: "reset", usedAt: null, revokedAt: null,
      expiresAt: { $gt: new Date(Date.now() + 5 * 60_000) },
    }).sort({ createdAt: -1 }).lean<AuthTokenDoc>();
    if (existing) {
      const message = await Outbox.findOne({ idempotencyKey: `reset:${existing.tokenHash}`, userId: user._id, to: user.email }).lean();
      if (message) {
        // Pending/processing means the mail is already being delivered.
        // Recent accepted mail is not spammed; later resend reuses the exact same link.
        await Outbox.updateOne({
          _id: message._id, status: { $in: ["sent", "simulated", "failed", "skipped"] },
          updatedAt: { $lte: new Date(Date.now() - 60_000) },
        }, { $set: { status: "pending", attempts: 0, nextAttemptAt: new Date(), lockedUntil: null, lastError: "", providerMessageId: "", deliveredAt: null } });
        await kickOutbox();
        return;
      }
    }
    const { raw } = await issueToken("reset", user._id, null);
    const { text, html } = renderEmail({
      heading: "Reset your password",
      paragraphs: [`A password reset was requested for ${user.email}.`, `The link below can be used once and expires in ${RESET_TTL_MINUTES} minutes.`],
      cta: { label: "Choose a New Password", path: `/reset-password/${raw}` },
      footerNote: "If you did not request this, ignore this email – your password is unchanged.",
    });
    await enqueue({ channel: "email", to: user.email, subject: "Password reset – Futurex Exhibitor Connect", text, html, template: "reset", idempotencyKey: `reset:${sha256Hex(raw)}`, userId: user._id });
    await audit(null, "auth.reset_requested", { type: "user", id: user._id }, { ip });
    console.info("[auth:reset] reset_queued", { trace });
    await kickOutbox();
  } finally {
    await User.updateOne({ _id: user._id, resetMailLeaseUntil: leaseUntil }, { $set: { resetMailLeaseUntil: null } });
  }
}

export async function inspectReset(raw: string): Promise<void> {
  const t = await findValidToken("reset", raw);
  if (!(await User.exists({ _id: t.userId, status: "active" }))) throw badRequest("This link is invalid or has expired.");
}

export async function resetPassword(raw: string, password: string) {
  const t = await findValidToken("reset", raw);
  const user = await User.findById(t.userId).lean<UserDoc>();
  if (!user || user.status !== "active") throw badRequest("This link is invalid or has expired.");
  const policy = checkPasswordPolicy(password, user.email);
  if (!policy.ok) throw invalid([{ path: "password", message: policy.error! }], policy.error);
  const passwordHash = await hashPassword(password);
  await consumeToken(t._id);
  const updated = await User.updateOne(
    { _id: user._id, status: user.status, sessionVersion: user.sessionVersion ?? null },
    { $set: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date(), failedLogins: 0, lockedUntil: null, sessionVersion: (user.sessionVersion ?? 0) + 1 } },
  );
  if (!updated.modifiedCount) throw badRequest("Account changed. Please sign in or request a fresh link.");
  await AuthToken.updateMany({ userId: user._id, usedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit(null, "auth.password_reset", { type: "user", id: user._id }, {});
  return { email: user.email };
}

export async function changePassword(actor: Actor, current: string, next: string) {
  const user = await User.findById(oid(actor.userId)).lean<UserDoc>();
  if (!user) throw notFound();
  if (!(await verifyPassword(user.passwordHash, current))) throw invalid([{ path: "current", message: "Current password is incorrect." }]);
  if (current === next) throw invalid([{ path: "password", message: "Choose a different password." }]);
  const policy = checkPasswordPolicy(next, user.email);
  if (!policy.ok) throw invalid([{ path: "password", message: policy.error! }], policy.error);
  const updated = await User.updateOne(
    { _id: user._id, status: "active", passwordHash: user.passwordHash, sessionVersion: user.sessionVersion ?? null },
    { $set: { passwordHash: await hashPassword(next), mustChangePassword: false, passwordChangedAt: new Date(), sessionVersion: (user.sessionVersion ?? 0) + 1 } },
  );
  if (!updated.modifiedCount) throw badRequest("Account changed. Please sign in again.");
  await AuthToken.updateMany({ userId: user._id, usedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit(actor, "auth.password_changed", { type: "user", id: user._id });
}

/** Returns the plain temporary password ONCE for the admin to pass on securely. */
export async function setTemporaryPassword(actor: Actor, userId: string): Promise<string> {
  assertAdmin(actor);
  const user = await User.findById(oid(userId)).lean<UserDoc>();
  if (!user) throw notFound();
  if (user.role !== "exhibitor") assertSuperAdmin(actor);
  if (user.status === "deactivated") throw badRequest("Account is deactivated.");
  const temp = generateTemporaryPassword();
  await User.updateOne(
    { _id: user._id },
    { $set: { passwordHash: await hashPassword(temp), mustChangePassword: true, status: "active", failedLogins: 0, lockedUntil: null }, $inc: { sessionVersion: 1 } },
  );
  await AuthToken.updateMany({ userId: user._id, type: "invite", usedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit(actor, "account.temporary_password_set", { type: "user", id: user._id }, { email: user.email });
  return temp;
}

// ---------------------------------------------------------------------------
// Exhibitor accounts (single + bulk)
// ---------------------------------------------------------------------------

export interface NewExhibitorInput {
  email: string;
  companyName?: string;
  contactName?: string;
  phone?: string;
  stallNumber?: string;
  hall?: string;
  areaSqm?: string | number;
  scheme?: string;
}

export interface ImportRow extends NewExhibitorInput {
  rowNumber: number;
}

export interface PreviewRow {
  rowNumber: number;
  email: string;
  companyName: string;
  contactName: string;
  phone: string;
  stallNumber: string;
  hall: string;
  areaSqm: string;
  scheme: Scheme | "";
  errors: string[];
  warnings: string[];
}

export function parseScheme(v: string | undefined | null): Scheme | "" | null {
  const s = (v ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!s) return "";
  if ((SCHEMES as readonly string[]).includes(s)) return s as Scheme;
  if (["shell", "indoor_shell_scheme", "shell_scheme"].includes(s)) return "indoor_shell";
  if (["bare", "indoor_bare_space", "raw", "indoor_raw"].includes(s)) return "indoor_bare";
  if (["outdoor", "outdoor_bare_space", "outdoor_raw"].includes(s)) return "outdoor_bare";
  return null;
}

/** Pasted list: one row per line, comma / tab / semicolon separated: email, company, stall, hall, area, scheme, contact, phone */
export function parsePastedList(text: string): ImportRow[] {
  return text
    .split(/\r?\n/)
    .map((line, i) => ({ line: line.trim(), i }))
    .filter(({ line }) => line && !/^email\b/i.test(line))
    .map(({ line, i }) => {
      const parts = line.split(/\t|;|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((p) => p.trim().replace(/^"|"$/g, ""));
      const [email = "", companyName = "", stallNumber = "", hall = "", areaSqm = "", scheme = "", contactName = "", phone = ""] = parts;
      return { rowNumber: i + 1, email, companyName, stallNumber, hall, areaSqm, scheme, contactName, phone };
    })
    .slice(0, 2000);
}

const HEADER_MAP: Record<string, keyof NewExhibitorInput> = {
  email: "email",
  "login email": "email",
  "account email": "email",
  company: "companyName",
  "company name": "companyName",
  exhibitor: "companyName",
  "stall": "stallNumber",
  "stall no": "stallNumber",
  "stall number": "stallNumber",
  hall: "hall",
  "hall/zone": "hall",
  zone: "hall",
  area: "areaSqm",
  "area (m2)": "areaSqm",
  "area (sqm)": "areaSqm",
  "area m2": "areaSqm",
  scheme: "scheme",
  "contact name": "contactName",
  contact: "contactName",
  phone: "phone",
  mobile: "phone",
};

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if ("text" in v && typeof v.text === "string") return v.text;
    if ("result" in v) return String(v.result ?? "");
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if (v instanceof Date) return v.toISOString();
    return "";
  }
  return String(v);
}

export async function parseImportXlsx(buf: Buffer): Promise<ImportRow[]> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
  } catch {
    throw badRequest("Could not read the XLSX file. Use the provided template.");
  }
  const ws = wb.worksheets[0];
  if (!ws) throw badRequest("The workbook has no sheets.");
  const header = ws.getRow(1);
  const cols: Partial<Record<keyof NewExhibitorInput, number>> = {};
  header.eachCell((cell, col) => {
    const key = HEADER_MAP[cellText(cell.value).trim().toLowerCase()];
    if (key && !cols[key]) cols[key] = col;
  });
  if (!cols.email) throw badRequest("The first row must contain an 'Email' column header.");
  const rows: ImportRow[] = [];
  ws.eachRow((row, n) => {
    if (n === 1 || rows.length >= 2000) return;
    const get = (k: keyof NewExhibitorInput) => (cols[k] ? cellText(row.getCell(cols[k]!).value).trim() : "");
    const r: ImportRow = {
      rowNumber: n,
      email: get("email"),
      companyName: get("companyName"),
      stallNumber: get("stallNumber"),
      hall: get("hall"),
      areaSqm: get("areaSqm"),
      scheme: get("scheme"),
      contactName: get("contactName"),
      phone: get("phone"),
    };
    if (Object.entries(r).some(([k, v]) => k !== "rowNumber" && v)) rows.push(r);
  });
  return rows;
}

export async function importTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Exhibitors");
  ws.columns = [
    { header: "Email", key: "email", width: 32 },
    { header: "Company name", key: "company", width: 36 },
    { header: "Stall number", key: "stall", width: 14 },
    { header: "Hall", key: "hall", width: 12 },
    { header: "Area (m2)", key: "area", width: 12 },
    { header: "Scheme", key: "scheme", width: 16 },
    { header: "Contact name", key: "contact", width: 24 },
    { header: "Phone", key: "phone", width: 18 },
  ];
  ws.getRow(1).font = { bold: true };
  const notes = wb.addWorksheet("Instructions");
  notes.addRow(["Fill one row per exhibiting company. Only Email is mandatory."]);
  notes.addRow([`Scheme values: ${SCHEMES.map((s) => SCHEME_LABELS[s]).join(", ")}`]);
  notes.addRow(["Area in square metres, max 2 decimals. Leave stall fields empty if the exhibitor will enter them."]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function previewImport(actor: Actor, rows: ImportRow[]): Promise<{ rows: PreviewRow[]; valid: number; invalid: number }> {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const seen = new Map<string, number>();
  const emails = rows.map((r) => normalizeEmail(r.email ?? "")).filter(Boolean);
  const existingUsers = new Set((await User.find({ email: { $in: emails } }, { email: 1 }).lean()).map((u) => u.email));
  const existingStalls = await Stall.find({ eventId }, { stallKey: 1 }).lean();
  const stallKeys = new Set(existingStalls.map((s) => s.stallKey));
  const seenStalls = new Map<string, number>();
  const out: PreviewRow[] = rows.map((r) => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const email = normalizeEmail(r.email ?? "");
    if (!email) errors.push("Email is missing.");
    else if (!isEmail(email)) errors.push("Email is not valid.");
    else if (existingUsers.has(email)) errors.push("An account with this email already exists.");
    else if (seen.has(email)) errors.push(`Duplicate of row ${seen.get(email)} in this list.`);
    if (email && !seen.has(email)) seen.set(email, r.rowNumber);
    const scheme = parseScheme(r.scheme);
    if (scheme === null) errors.push(`Unknown scheme "${r.scheme}".`);
    const area = String(r.areaSqm ?? "").trim();
    if (area && !(/^\d{1,5}(\.\d{1,2})?$/.test(area) && Number(area) > 0)) errors.push("Area must be a positive number (max 2 decimals).");
    const stallNumber = String(r.stallNumber ?? "").trim().toUpperCase();
    const hall = String(r.hall ?? "").trim().toUpperCase();
    const anyStall = stallNumber || hall || area || scheme;
    if (anyStall && !(stallNumber && hall && area && scheme)) errors.push("Stall details are partial: provide stall number, hall, area and scheme together, or leave all empty.");
    if (stallNumber && hall) {
      const key = `${hall}|${stallNumber}`;
      if (stallKeys.has(key)) warnings.push(`Stall ${stallNumber} in ${hall} is already assigned to another exhibitor (will be flagged).`);
      if (seenStalls.has(key)) warnings.push(`Same stall as row ${seenStalls.get(key)} (will be flagged).`);
      else seenStalls.set(key, r.rowNumber);
    }
    if (!String(r.companyName ?? "").trim()) warnings.push("Company name missing – the exhibitor will enter it in their profile.");
    if ((r.companyName ?? "").length > 200) errors.push("Company name too long.");
    return {
      rowNumber: r.rowNumber,
      email,
      companyName: String(r.companyName ?? "").trim(),
      contactName: String(r.contactName ?? "").trim().slice(0, 120),
      phone: String(r.phone ?? "").trim().slice(0, 25),
      stallNumber,
      hall,
      areaSqm: area,
      scheme: scheme ?? "",
      errors,
      warnings,
    };
  });
  const invalidCount = out.filter((r) => r.errors.length).length;
  return { rows: out, valid: out.length - invalidCount, invalid: invalidCount };
}

export async function createExhibitorAccount(actor: Actor, input: NewExhibitorInput, opts: { sendInvite?: boolean } = {}) {
  assertAdmin(actor);
  const preview = await previewImport(actor, [{ ...input, rowNumber: 1 }]);
  const row = preview.rows[0];
  if (row.errors.length) throw invalid(row.errors.map((m) => ({ path: "email", message: m })), row.errors[0]);
  return createFromPreviewRow(actor, row, opts.sendInvite ?? true);
}

async function createFromPreviewRow(actor: Actor, row: PreviewRow, sendInvite: boolean) {
  const eventId = oid(actor.eventId);
  const name = row.contactName || row.companyName || row.email;
  let user;
  try {
    user = await User.create({ email: row.email, name, role: "exhibitor", status: "invited", createdBy: oid(actor.userId) });
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && (e as { code: number }).code === 11000) throw conflict("An account with this email already exists.");
    throw e;
  }
  let company;
  try {
    company = await Company.create({
      eventId,
      accountEmail: row.email,
      legalName: row.companyName || `Pending profile (${row.email})`,
      displayName: row.companyName || "",
      contact: { name: row.contactName, designation: "", phone: row.phone, email: row.email },
    });
    await Membership.create({ eventId, userId: user._id, companyId: company._id });
  } catch (e) {
    // compensate: no orphan user without company
    await User.deleteOne({ _id: user._id });
    if (company) await Company.deleteOne({ _id: company._id });
    throw e;
  }
  if (row.stallNumber && row.hall && row.areaSqm && row.scheme) {
    await upsertStallInternal(eventId, company._id, { stallNumber: row.stallNumber, hall: row.hall, areaSqm: Number(row.areaSqm), scheme: row.scheme, zone: "" }, actor, true);
  }
  await Clearance.create({ eventId, companyId: company._id });
  let inviteExpiresAt: Date | null = null;
  if (sendInvite) {
    const { raw, expiresAt } = await issueToken("invite", user._id, oid(actor.userId));
    inviteExpiresAt = expiresAt;
    await sendInviteEmail(user, raw, actor.eventId);
  }
  await audit(actor, "account.exhibitor_created", { type: "company", id: company._id, companyId: company._id }, { email: row.email, invite: sendInvite });
  return { userId: user._id.toString(), companyId: company._id.toString(), inviteExpiresAt };
}

export async function commitImport(actor: Actor, rows: ImportRow[], sendInvite = true) {
  assertAdmin(actor);
  const preview = await previewImport(actor, rows);
  const created: { rowNumber: number; email: string; companyId: string }[] = [];
  const failed: { rowNumber: number; email: string; error: string }[] = [];
  for (const r of preview.rows) {
    if (r.errors.length) {
      failed.push({ rowNumber: r.rowNumber, email: r.email, error: r.errors.join(" ") });
      continue;
    }
    try {
      const res = await createFromPreviewRow(actor, r, sendInvite);
      created.push({ rowNumber: r.rowNumber, email: r.email, companyId: res.companyId });
    } catch (e) {
      failed.push({ rowNumber: r.rowNumber, email: r.email, error: e instanceof Error ? e.message : "Failed" });
    }
  }
  await audit(actor, "account.bulk_import", { type: "event", id: actor.eventId }, { created: created.length, failed: failed.length });
  return { created, failed };
}

// ---------------------------------------------------------------------------
// Admin users & destructive actions (super admin)
// ---------------------------------------------------------------------------

export async function createAdmin(actor: Actor, input: { email: string; name: string; role: "admin" | "super_admin" | "technical" | "accounts" }) {
  assertSuperAdmin(actor);
  const email = normalizeEmail(input.email);
  if (!isEmail(email)) throw invalid([{ path: "email", message: "Enter a valid email." }]);
  if (!input.name?.trim()) throw invalid([{ path: "name", message: "Name is required." }]);
  if (input.role === "admin") {
    const cfg = await getConfig(actor.eventId);
    const count = await User.countDocuments({ role: "admin", status: { $ne: "deactivated" } });
    if (count >= cfg.maxLimitedAdmins) throw badRequest(`The limit of ${cfg.maxLimitedAdmins} limited admins is reached. Deactivate one or raise the limit in settings.`);
  }
  if (await User.exists({ email })) throw conflict("An account with this email already exists.");
  const user = await User.create({ email, name: input.name.trim().slice(0, 120), role: input.role, status: "invited", createdBy: oid(actor.userId) });
  const { raw, expiresAt } = await issueToken("invite", user._id, oid(actor.userId));
  await sendInviteEmail(user, raw, actor.eventId);
  await audit(actor, "admin.created", { type: "user", id: user._id }, { email, role: input.role });
  return { userId: user._id.toString(), expiresAt };
}

export async function setUserActive(actor: Actor, userId: string, active: boolean) {
  assertSuperAdmin(actor);
  if (userId === actor.userId) throw badRequest("You cannot deactivate your own account.");
  const user = await User.findById(oid(userId)).lean<UserDoc>();
  if (!user) throw notFound();
  if (!active && user.role === "super_admin") {
    const others = await User.countDocuments({ role: "super_admin", status: "active", _id: { $ne: user._id } });
    if (others === 0) throw badRequest("At least one active super admin is required.");
  }
  await User.updateOne(
    { _id: user._id },
    active
      ? { $set: { status: user.passwordHash ? "active" : "invited", deactivatedAt: null } }
      : { $set: { status: "deactivated", deactivatedAt: new Date() }, $inc: { sessionVersion: 1 } },
  );
  if (!active) await AuthToken.updateMany({ userId: user._id, usedAt: null, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await audit(actor, active ? "account.reactivated" : "account.deactivated", { type: "user", id: user._id }, { email: user.email, role: user.role });
}

export async function revokeSessions(actor: Actor, userId: string) {
  assertAdmin(actor);
  const user = await User.findById(oid(userId)).lean<UserDoc>();
  if (!user) throw notFound();
  if (user.role !== "exhibitor") assertSuperAdmin(actor);
  await User.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });
  await audit(actor, "account.sessions_revoked", { type: "user", id: user._id });
}

export async function setAdminRole(actor: Actor, userId: string, role: "admin" | "super_admin" | "technical" | "accounts") {
  assertSuperAdmin(actor);
  if (userId === actor.userId) throw badRequest("You cannot change your own role.");
  const user = await User.findById(oid(userId)).lean<UserDoc>();
  if (!user || user.role === "exhibitor") throw notFound();
  if (role !== "super_admin" && user.role === "super_admin") {
    const others = await User.countDocuments({ role: "super_admin", status: "active", _id: { $ne: user._id } });
    if (others === 0) throw badRequest("At least one active super admin is required.");
  }
  if (role === "admin" && user.role !== "admin" && user.status !== "deactivated") {
    const cfg = await getConfig(actor.eventId);
    const count = await User.countDocuments({ role: "admin", status: { $ne: "deactivated" } });
    if (count >= cfg.maxLimitedAdmins) throw badRequest("Limited Admin capacity reached.");
  }
  await User.updateOne({ _id: user._id }, { $set: { role }, $inc: { sessionVersion: 1 } });
  await audit(actor, "admin.role_changed", { type: "user", id: user._id }, { from: user.role, to: role });
}

export async function setCompanyCancelled(actor: Actor, companyId: string, cancelled: boolean, reason: string) {
  assertSuperAdmin(actor);
  if (cancelled && !reason.trim()) throw invalid([{ path: "reason", message: "Reason is required." }]);
  const company = await Company.findOne({ _id: oid(companyId), eventId: oid(actor.eventId) }).lean<CompanyDoc>();
  if (!company) throw notFound();
  await Company.updateOne({ _id: company._id }, { $set: { status: cancelled ? "cancelled" : "active" }, $inc: { version: 1 } });
  const members = await Membership.find({ eventId: company.eventId, companyId: company._id }).lean();
  if (cancelled) await User.updateMany({ _id: { $in: members.map((m) => m.userId) } }, { $inc: { sessionVersion: 1 } });
  await audit(actor, cancelled ? "company.cancelled" : "company.reinstated", { type: "company", id: company._id, companyId: company._id }, { reason });
}

/** Permanently delete a company and all its data for the event. Audit entries are retained. */
export async function deleteCompanyData(actor: Actor, companyId: string, confirmation: string) {
  assertSuperAdmin(actor);
  const eventId = oid(actor.eventId);
  const company = await Company.findOne({ _id: oid(companyId), eventId }).lean<CompanyDoc>();
  if (!company) throw notFound();
  if (confirmation.trim() !== company.accountEmail) throw invalid([{ path: "confirmation", message: "Type the account email exactly to confirm." }]);
  const cid = company._id;
  const assets = await Asset.find({ eventId, companyId: cid }).lean();
  const storage = getStorage();
  for (const a of assets) {
    try {
      await storage.delete(a.storageKey);
    } catch {
      /* continue; metadata removed below */
    }
  }
  const members = await Membership.find({ eventId, companyId: cid }).lean();
  await Promise.all([
    Asset.deleteMany({ eventId, companyId: cid }),
    ModuleSubmission.deleteMany({ eventId, companyId: cid }),
    Revision.deleteMany({ eventId, companyId: cid }),
    Approval.deleteMany({ eventId, companyId: cid }),
    FormUnlock.deleteMany({ eventId, companyId: cid }),
    Pass.deleteMany({ eventId, companyId: cid }),
    Clearance.deleteMany({ eventId, companyId: cid }),
    OfficialDocumentSnapshot.deleteMany({ eventId, companyId: cid }),
    Interaction.deleteMany({ eventId, companyId: cid }),
    VisitMeeting.deleteMany({ eventId, companyId: cid }),
    MatchVector.deleteMany({ eventId, companyId: cid }),
    LeadFollowup.deleteMany({ eventId, companyId: cid }),
    EngagementMessage.deleteMany({ eventId, companyId: cid }),
    Notification.deleteMany({ eventId, companyId: cid }),
    Stall.deleteMany({ eventId, companyId: cid }),
    Membership.deleteMany({ eventId, companyId: cid }),
    Announcement.updateMany({ eventId }, { $pull: { companyIds: cid } }),
  ]);
  for (const m of members) {
    const otherMemberships = await Membership.countDocuments({ userId: m.userId });
    if (otherMemberships === 0) {
      await AuthToken.deleteMany({ userId: m.userId });
      await User.deleteOne({ _id: m.userId, role: "exhibitor" });
    }
  }
  await Company.deleteOne({ _id: cid });
  await audit(actor, "company.deleted", { type: "company", id: cid, companyId: cid }, { legalName: company.legalName, email: company.accountEmail, assets: assets.length });
}

/**
 * CLI bootstrap of the first super admin. Never uses a default password: either the operator pipes a
 * password via stdin, or a single-use 72 h activation link is printed to the console.
 */
export async function bootstrapSuperAdmin(input: { email: string; name: string; password?: string }) {
  const email = normalizeEmail(input.email);
  if (!isEmail(email)) throw new Error("Invalid email");
  if (await User.exists({ email })) throw new Error(`A user with ${email} already exists.`);
  let user;
  if (input.password) {
    const policy = checkPasswordPolicy(input.password, email);
    if (!policy.ok) throw new Error(policy.error);
    user = await User.create({ email, name: input.name, role: "super_admin", status: "active", passwordHash: await hashPassword(input.password), passwordChangedAt: new Date() });
  } else {
    user = await User.create({ email, name: input.name, role: "super_admin", status: "invited" });
  }
  await audit(null, "system.bootstrap_super_admin", { type: "user", id: user._id }, { email, withPassword: !!input.password });
  if (input.password) return { userId: user._id.toString(), activationPath: null };
  const { raw } = await issueToken("invite", user._id, null);
  return { userId: user._id.toString(), activationPath: `/invite/${raw}` };
}

export function assertNotSelf(actor: Actor, userId: string) {
  if (actor.userId === userId) throw forbidden();
}
