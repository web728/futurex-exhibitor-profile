import { describe, it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({ login: vi.fn(), forgot: vi.fn(), reset: vi.fn(), invite: vi.fn(), change: vi.fn(), logout: vi.fn() }));
vi.mock("@/app/actions/auth", () => ({
  loginAction: mocks.login, forgotPasswordAction: mocks.forgot, resetPasswordAction: mocks.reset,
  acceptInviteAction: mocks.invite, changePasswordAction: mocks.change, logoutAction: mocks.logout,
}));
import { POST } from "@/app/api/account-access/route";
import { submitAccountAccess } from "@/lib/account-access-client";

function request(body: unknown, origin = "https://portal.example") {
  return new Request("https://portal.example/api/account-access", {
    method: "POST", headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });
}
beforeEach(() => vi.resetAllMocks());
describe("stable account access", () => {
  it("dispatches login and preserves an untrimmed password", async () => {
    mocks.login.mockResolvedValue({ ok: true, redirectTo: "/" });
    const response = await POST(request({ operation: "login", email: "buyer@example.com", password: " Pass word " }));
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual({ ok: true, redirectTo: "/" });
    expect(mocks.login.mock.calls[0][1].get("password")).toBe(" Pass word ");
  });
  it("blocks cross-origin mutation before checking credentials", async () => {
    expect((await POST(request({ operation: "login" }, "https://evil.example"))).status).toBe(403);
    expect(mocks.login).not.toHaveBeenCalled();
  });
  it("passes the reset token and password to the existing one-use verifier", async () => {
    mocks.reset.mockResolvedValue({ ok: true, redirectTo: "/login?reset=1" });
    const r = await POST(request({ operation: "reset", token: "t".repeat(43), password: "New password", confirm: "New password" }));
    expect(await r.json()).toMatchObject({ ok: true });
    expect(mocks.reset.mock.calls[0][0]).toBe("t".repeat(43));
    expect(mocks.reset.mock.calls[0][2].get("confirm")).toBe("New password");
  });
  it("client never auto-replays an interrupted password reset", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network"));
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(await submitAccountAccess("reset", new FormData(), "token")).toMatchObject({ ok: false, error: expect.stringContaining("signing in") });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally { vi.unstubAllGlobals(); }
  });
});
