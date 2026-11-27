import { Types } from "mongoose";
import type { Role } from "@/lib/constants";
import { forbidden } from "./errors";

/** The authenticated principal performing an operation. Services never trust client-supplied identity. */
export interface Actor {
  userId: string;
  role: Role;
  email: string;
  name: string;
  eventId: string;
  /** Set only for exhibitors; derived from Membership, never from client input. */
  companyId: string | null;
  ip?: string;
}

export function isAdmin(a: Actor): boolean {
  return a.role === "admin" || a.role === "super_admin";
}

export function assertAdmin(a: Actor) {
  if (!isAdmin(a)) throw forbidden();
}

export function assertSuperAdmin(a: Actor) {
  if (a.role !== "super_admin") throw forbidden("Only the super admin can do this.");
}

export function assertExhibitor(a: Actor) {
  if (a.role !== "exhibitor" || !a.companyId) throw forbidden();
}

/**
 * Resolve which company an operation targets. Exhibitors are always pinned to their own company;
 * a supplied companyId that differs is an IDOR attempt and is refused. Admins must supply one.
 */
export function resolveCompanyId(a: Actor, requested?: string | null): Types.ObjectId {
  if (a.role === "exhibitor") {
    if (!a.companyId) throw forbidden();
    if (requested && requested !== a.companyId) throw forbidden();
    return new Types.ObjectId(a.companyId);
  }
  assertAdmin(a);
  if (!requested || !Types.ObjectId.isValid(requested)) throw forbidden("Company not specified.");
  return new Types.ObjectId(requested);
}

export function oid(id: string | Types.ObjectId): Types.ObjectId {
  if (id instanceof Types.ObjectId) return id;
  if (!Types.ObjectId.isValid(id) || !/^[a-f0-9]{24}$/i.test(id)) throw forbidden("Invalid identifier.");
  return new Types.ObjectId(id);
}
