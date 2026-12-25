import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { connectDb } from "@/server/db";
import { Company, Membership, User, type UserDoc } from "@/server/models";
import { getCurrentEvent } from "@/server/services/event";
import { unauthenticated, forbidden } from "@/server/errors";
import { isAdmin, type Actor } from "@/server/actor";

export function isDepartment(role: Actor["role"]) { return role === "technical" || role === "accounts"; }
import { withVerifyReturn } from "@/lib/verify-return";

export interface SessionInfo {
  actor: Actor;
  mustChangePassword: boolean;
}

/**
 * Resolve the signed-in principal for this request. The JWT alone is never trusted: the user must
 * still be active, the session version must match (revocation), and exhibitors must have a
 * membership in the current event for a non-cancelled company.
 */
export const getSession = cache(async (): Promise<SessionInfo | null> => {
  const session = await auth();
  const uid = session?.user?.id;
  if (!uid || !/^[a-f0-9]{24}$/.test(uid)) {
    if (session?.user) console.warn("[auth:session] invalid_session_identity");
    return null;
  }
  await connectDb();
  const user = await User.findById(uid).lean<UserDoc>();
  if (!user || user.status !== "active") {
    console.warn("[auth:session] account_unavailable");
    return null;
  }
  if (user.sessionVersion !== session.user.sv) {
    console.info("[auth:session] session_revoked");
    return null;
  }
  const event = await getCurrentEvent();
  let companyId: string | null = null;
  if (user.role === "exhibitor") {
    const m = await Membership.findOne({ eventId: event._id, userId: user._id }).lean();
    if (!m) {
      console.warn("[auth:session] current_event_membership_missing");
      return null;
    }
    const company = await Company.findById(m.companyId, { status: 1 }).lean();
    if (!company || company.status === "cancelled") {
      console.warn("[auth:session] company_unavailable");
      return null;
    }
    companyId = m.companyId.toString();
  }
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim().slice(0, 64);
  return {
    actor: { userId: user._id.toString(), role: user.role, email: user.email, name: user.name, eventId: event._id.toString(), companyId, ip },
    mustChangePassword: user.mustChangePassword,
  };
});

/** For Server Actions / route handlers: throws instead of redirecting. */
export async function requireActor(opts: { allowPasswordChange?: boolean; allowDepartment?: boolean } = {}): Promise<Actor> {
  const s = await getSession();
  if (!s) throw unauthenticated();
  if (s.mustChangePassword && !opts.allowPasswordChange) throw forbidden("Change your temporary password first.");
  if (isDepartment(s.actor.role) && !opts.allowDepartment && !opts.allowPasswordChange) throw forbidden();
  return s.actor;
}

export async function requireExhibitorPage(): Promise<Actor> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.mustChangePassword) redirect("/account/password");
  if (s.actor.role !== "exhibitor") redirect(isDepartment(s.actor.role) ? "/department" : "/admin");
  return s.actor;
}

export async function requireAdminPage(opts: { superOnly?: boolean; returnTo?: string } = {}): Promise<Actor> {
  const s = await getSession();
  if (!s) redirect(withVerifyReturn("/login", opts.returnTo));
  if (s.mustChangePassword) redirect(withVerifyReturn("/account/password", opts.returnTo));
  if (!isAdmin(s.actor)) redirect(isDepartment(s.actor.role) ? "/department" : "/portal");
  if (opts.superOnly && s.actor.role !== "super_admin") redirect("/admin?denied=1");
  return s.actor;
}

export async function requireDepartmentPage(): Promise<Actor> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.mustChangePassword) redirect("/account/password");
  if (!isDepartment(s.actor.role)) redirect(s.actor.role === "exhibitor" ? "/portal" : "/admin");
  return s.actor;
}
