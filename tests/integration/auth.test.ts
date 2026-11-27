import { beforeAll, describe, expect, it } from "vitest";
import { AuthToken, User } from "@/server/models";
import {
  acceptInvite,
  authenticate,
  changePassword,
  createAdmin,
  LoginError,
  requestPasswordReset,
  resendInvite,
  resetPassword,
  revokeInvite,
  setTemporaryPassword,
  setUserActive,
  INVITE_TTL_HOURS,
} from "@/server/services/accounts";
import { createExhibitorAccount } from "@/server/services/accounts";
import { Outbox } from "@/server/models";
import { makeAdmin, setupEvent } from "../support/factory";
import type { Actor } from "@/server/actor";

let admin: Actor;

/** Pull the raw token out of the queued email (the only place it exists in clear text). */
async function tokenFromOutbox(email: string, template: "invite" | "reset") {
  const msg = await Outbox.findOne({ to: email, template }).sort({ createdAt: -1 }).lean();
  const m = /\/(invite|reset-password)\/([A-Za-z0-9_-]+)/.exec(msg?.text ?? "");
  return m?.[2] ?? "";
}

beforeAll(async () => {
  await setupEvent();
  admin = await makeAdmin("super_admin");
});

describe("invitations", () => {
  it("stores only a hash, expires after 72h, is single use", async () => {
    const res = await createExhibitorAccount(admin, { email: "Invitee@Example.com", companyName: "Invitee Ltd" });
    const user = await User.findById(res.userId).lean();
    expect(user?.email).toBe("invitee@example.com");
    expect(user?.status).toBe("invited");
    const raw = await tokenFromOutbox("invitee@example.com", "invite");
    expect(raw.length).toBeGreaterThan(30);
    const stored = await AuthToken.findOne({ userId: res.userId, type: "invite" }).lean();
    expect(stored?.tokenHash).not.toContain(raw);
    const hours = (stored!.expiresAt.getTime() - stored!.createdAt.getTime()) / 3600_000;
    expect(Math.round(hours)).toBe(INVITE_TTL_HOURS);

    await expect(acceptInvite(raw, "short")).rejects.toThrow();
    await acceptInvite(raw, "Str0ng-Passw0rd!");
    await expect(acceptInvite(raw, "An0ther-Passw0rd")).rejects.toThrow(/invalid or has expired/);
    const u2 = await User.findById(res.userId).lean();
    expect(u2?.status).toBe("active");
    const ok = await authenticate("invitee@example.com", "Str0ng-Passw0rd!", "1.1.1.1");
    expect(ok.role).toBe("exhibitor");
  });

  it("expired and revoked invites are rejected; resend issues a new token and revokes the old", async () => {
    const res = await createExhibitorAccount(admin, { email: "expire@example.com", companyName: "Expire Ltd" });
    const first = await tokenFromOutbox("expire@example.com", "invite");
    await resendInvite(admin, res.userId);
    const second = await tokenFromOutbox("expire@example.com", "invite");
    expect(second).not.toBe(first);
    await expect(acceptInvite(first, "Str0ng-Passw0rd!")).rejects.toThrow();
    await AuthToken.updateMany({ userId: res.userId, revokedAt: null }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(acceptInvite(second, "Str0ng-Passw0rd!")).rejects.toThrow();
    await resendInvite(admin, res.userId);
    const third = await tokenFromOutbox("expire@example.com", "invite");
    await revokeInvite(admin, res.userId);
    await expect(acceptInvite(third, "Str0ng-Passw0rd!")).rejects.toThrow();
  });
});

describe("login, lockout, reset, deactivation", () => {
  it("rejects wrong passwords and locks after repeated failures", async () => {
    await createExhibitorAccount(admin, { email: "lock@example.com", companyName: "Lock Ltd" });
    await acceptInvite(await tokenFromOutbox("lock@example.com", "invite"), "Correct-Passw0rd");
    for (let i = 0; i < 9; i++) await expect(authenticate("lock@example.com", "wrong-pass-1", `10.0.0.${i}`)).rejects.toBeInstanceOf(LoginError);
    await expect(authenticate("lock@example.com", "wrong-pass-1", "10.0.1.1")).rejects.toMatchObject({ reason: "locked" });
    await expect(authenticate("lock@example.com", "Correct-Passw0rd", "10.0.1.2")).rejects.toMatchObject({ reason: "locked" });
  });

  it("rate limits repeated attempts from the same email+IP", async () => {
    let limited = false;
    for (let i = 0; i < 12; i++) {
      try {
        await authenticate("nobody@example.com", "whatever-1", "9.9.9.9");
      } catch (e) {
        if ((e as LoginError).reason === "rate_limited") limited = true;
      }
    }
    expect(limited).toBe(true);
  });

  it("password reset is generic for unknown emails and single-use", async () => {
    await requestPasswordReset("unknown@example.com", "2.2.2.2");
    expect(await Outbox.countDocuments({ to: "unknown@example.com" })).toBe(0);
    await createExhibitorAccount(admin, { email: "reset@example.com", companyName: "Reset Ltd" });
    await acceptInvite(await tokenFromOutbox("reset@example.com", "invite"), "Old-Passw0rd-1");
    const before = await User.findOne({ email: "reset@example.com" }).lean();
    await requestPasswordReset("reset@example.com", "2.2.2.3");
    const raw = await tokenFromOutbox("reset@example.com", "reset");
    await resetPassword(raw, "New-Passw0rd-22");
    await expect(resetPassword(raw, "Other-Passw0rd-3")).rejects.toThrow();
    const after = await User.findOne({ email: "reset@example.com" }).lean();
    expect(after!.sessionVersion).toBe(before!.sessionVersion + 1);
    await expect(authenticate("reset@example.com", "Old-Passw0rd-1", "3.3.3.3")).rejects.toBeInstanceOf(LoginError);
    expect((await authenticate("reset@example.com", "New-Passw0rd-22", "3.3.3.4")).email).toBe("reset@example.com");
  });

  it("temporary password forces change; changing password revokes sessions", async () => {
    const res = await createExhibitorAccount(admin, { email: "temp@example.com", companyName: "Temp Ltd" }, { sendInvite: false });
    const temp = await setTemporaryPassword(admin, res.userId);
    let u = await User.findById(res.userId).lean();
    expect(u?.mustChangePassword).toBe(true);
    expect(u?.status).toBe("active");
    const login = await authenticate("temp@example.com", temp, "4.4.4.4");
    const actor: Actor = { userId: login.id, role: "exhibitor", email: login.email, name: login.name, eventId: admin.eventId, companyId: res.companyId };
    await changePassword(actor, temp, "Brand-New-Passw0rd");
    u = await User.findById(res.userId).lean();
    expect(u?.mustChangePassword).toBe(false);
    expect(u!.sessionVersion).toBeGreaterThan(login.sv);
  });

  it("deactivation revokes sessions and blocks login; only super admin can deactivate", async () => {
    const res = await createExhibitorAccount(admin, { email: "deact@example.com", companyName: "Deact Ltd" });
    await acceptInvite(await tokenFromOutbox("deact@example.com", "invite"), "Quiet-Harbour-71");
    const login = await authenticate("deact@example.com", "Quiet-Harbour-71", "5.5.5.5");
    const limited = await makeAdmin("admin");
    await expect(setUserActive(limited, res.userId, false)).rejects.toThrow(/super admin/);
    await setUserActive(admin, res.userId, false);
    const u = await User.findById(res.userId).lean();
    expect(u?.status).toBe("deactivated");
    expect(u!.sessionVersion).toBeGreaterThan(login.sv);
    await expect(authenticate("deact@example.com", "Quiet-Harbour-71", "5.5.5.6")).rejects.toBeInstanceOf(LoginError);
  });

  it("enforces the limited admin cap", async () => {
    const ev = await setupEvent();
    expect(ev).toBeTruthy();
    const existing = await User.countDocuments({ role: "admin", status: { $ne: "deactivated" } });
    for (let i = existing; i < 3; i++) await createAdmin(admin, { email: `cap${i}@example.com`, name: `Cap ${i}`, role: "admin" });
    await expect(createAdmin(admin, { email: "cap-over@example.com", name: "Over", role: "admin" })).rejects.toThrow(/limit/);
  });
});
