import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(), signOut: vi.fn(), connectDb: vi.fn(), acceptInvite: vi.fn(),
  resetPassword: vi.fn(), changePassword: vi.fn(), requireActor: vi.fn(),
}));
vi.mock("@/auth", () => ({ signIn: mocks.signIn, signOut: mocks.signOut }));
vi.mock("next-auth", () => {
  class AuthError extends Error {}
  class CredentialsSignin extends AuthError { code = "invalid"; }
  return { AuthError, CredentialsSignin };
});
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/server/db", () => ({ connectDb: mocks.connectDb }));
vi.mock("@/server/session", () => ({ requireActor: mocks.requireActor }));
vi.mock("@/server/services/accounts", () => ({
  acceptInvite: mocks.acceptInvite, resetPassword: mocks.resetPassword,
  changePassword: mocks.changePassword, requestPasswordReset: vi.fn(),
}));
vi.mock("@/server/errors", () => ({ toActionError: () => ({ ok: false, error: "Failed" }) }));

import { CredentialsSignin } from "next-auth";
import { acceptInviteAction, changePasswordAction, loginAction, logoutAction, resetPasswordAction } from "@/app/actions/auth";

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(values)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.signIn.mockResolvedValue("/");
  mocks.acceptInvite.mockResolvedValue({ email: "test@example.test" });
  mocks.requireActor.mockResolvedValue({ email: "test@example.test" });
});

describe("Hostinger authentication navigation", () => {
  it("sets the sign-in cookie via Auth.js without a server-action redirect", async () => {
    expect(await loginAction(null, form({ email: "test@example.test", password: "password", callbackUrl: "https://other.example" }))).toEqual({ ok: true, redirectTo: "/" });
    expect(mocks.signIn).toHaveBeenCalledWith("credentials", { email: "test@example.test", password: "password", redirectTo: "/", redirect: false });
  });
  it("preserves the safe verification callback and never redirects invalid credentials", async () => {
    const fd = form({ email: "test@example.test", password: "password", callbackUrl: "/admin/verify?n=abc" });
    expect(await loginAction(null, fd)).toEqual({ ok: true, redirectTo: "/admin/verify?n=abc" });
    mocks.signIn.mockRejectedValueOnce(new CredentialsSignin());
    expect(await loginAction(null, fd)).toEqual({ ok: false, error: "Email or password is incorrect." });
  });
  it("signs out before requesting browser navigation", async () => {
    expect(await logoutAction()).toEqual({ ok: true, redirectTo: "/login" });
    expect(mocks.signOut).toHaveBeenCalledWith({ redirect: false, redirectTo: "/login" });
  });
  it("clears reset flow only after the reset succeeds", async () => {
    const fd = form({ password: "newpassword", confirm: "newpassword" });
    expect(await resetPasswordAction("token", null, fd)).toEqual({ ok: true, redirectTo: "/login?reset=1" });
    mocks.resetPassword.mockRejectedValueOnce(new Error("failed"));
    expect(await resetPasswordAction("token", null, fd)).toEqual({ ok: false, error: "Failed" });
  });
  it("activates invites and reauthenticates changed passwords before navigation", async () => {
    const fd = form({ current: "oldpassword", password: "newpassword", confirm: "newpassword" });
    expect(await acceptInviteAction("token", null, fd)).toEqual({ ok: true, redirectTo: "/" });
    expect(await changePasswordAction(null, fd)).toEqual({ ok: true, redirectTo: "/?pw=1" });
    expect(mocks.signIn).toHaveBeenLastCalledWith("credentials", expect.objectContaining({ redirect: false }));
  });
});
