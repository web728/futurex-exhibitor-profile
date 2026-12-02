import { describe, expect, it } from "vitest";
import { safeVerifyReturn, verifyReturnFromParams, withVerifyReturn } from "@/lib/verify-return";

describe("QR login continuation", () => {
  const path = "/admin/verify?n=OMIE27-ME-0001&v=2&t=" + "a".repeat(40);
  it("preserves every QR parameter through login and mandatory password change", () => {
    expect(safeVerifyReturn(path)).toBe(path);
    for (const page of ["/login", "/account/password"] as const) {
      const url = new URL(withVerifyReturn(page, path), "https://example.com");
      expect(url.pathname).toBe(page);
      expect(safeVerifyReturn(url.searchParams.get("callbackUrl"))).toBe(path);
    }
    expect(verifyReturnFromParams({ n: "OMIE27-ME-0001", v: "2", t: "a".repeat(40) })).toBe(path);
  });
  it("rejects external, ambiguous and non-verification destinations", () => {
    for (const input of [null, [path], "https://evil.example/admin/verify", "//evil.example", "/admin", "/admin/verify/../passes", "/admin/verify?n=x&n=y", "/admin/verify?next=https://evil.example", "/admin/verify#x", "/admin/verify?n=%0a"]) {
      expect(safeVerifyReturn(input)).toBeNull();
    }
  });
  it("preserves plain verify and defaults normal login to the existing flow", () => {
    expect(safeVerifyReturn("/admin/verify")).toBe("/admin/verify");
    expect(withVerifyReturn("/login", undefined)).toBe("/login");
    expect(verifyReturnFromParams({ n: ["x", "y"], v: "1", t: "a" })).toBe("/admin/verify?n=&v=1&t=a");
  });
});
