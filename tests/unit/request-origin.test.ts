import { describe, expect, it } from "vitest";
import { assertRequestOrigin } from "@/server/security/request-origin";

const local = "http://localhost:3000";
const production = "https://futurex-exhibitor-profile.vercel.app";
function request(origin?: string, site?: string, url = local) {
  const headers = new Headers();
  if (origin !== undefined) headers.set("origin", origin);
  if (site !== undefined) headers.set("sec-fetch-site", site);
  return new Request(`${url}/api/reports`, { method: "POST", headers });
}
describe("report and upload origin validation", () => {
  it("allows ordinary localhost and configured production origins", () => {
    expect(() => assertRequestOrigin(request(local))).not.toThrow();
    expect(() => assertRequestOrigin(request(production, "same-origin"), production)).not.toThrow();
    const worker = "https://futurex-exhibitor-profile.web-a75.workers.dev";
    expect(() => assertRequestOrigin(request(worker, "same-origin", worker))).not.toThrow();
  });
  it("allows opaque or omitted origin only with browser same-origin metadata", () => {
    expect(() => assertRequestOrigin(request("null", "same-origin"))).not.toThrow();
    expect(() => assertRequestOrigin(request(undefined, "same-origin"))).not.toThrow();
    expect(() => assertRequestOrigin(request("null"))).toThrow();
    expect(() => assertRequestOrigin(request())).toThrow();
  });
  it("rejects cross-site, sibling-site, malformed and explicit mismatches", () => {
    for (const r of [request("null", "cross-site"), request("null", "same-site"), request(undefined, "none"), request(local, "cross-site"), request("https://attacker.test", "same-origin"), request(`${local}/bad`, "same-origin"), request("garbage", "same-origin")]) {
      expect(() => assertRequestOrigin(r)).toThrow();
    }
  });
});
