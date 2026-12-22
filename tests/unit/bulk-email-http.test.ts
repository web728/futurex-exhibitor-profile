import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Actor } from "@/server/actor";
import { parseBulkEmailInput } from "@/lib/bulk-email";

const mocks = vi.hoisted(() => {
  const data = new Map<string, { fingerprint: string; status: string; createdAt: Date; result?: unknown }>();
  return { data, send: vi.fn(), start: vi.fn(), routeOptions: vi.fn(), create: vi.fn(), update: vi.fn(), find: vi.fn() };
});
vi.mock("@/server/models", () => ({
  BulkEmailBatch: { create: mocks.create, updateOne: mocks.update, findById: mocks.find },
}));
vi.mock("@/server/services/accounts", () => ({ resendExhibitorEmails: mocks.send }));
vi.mock("@/server/messaging/background", () => ({ startBackgroundOutbox: mocks.start }));
vi.mock("@/server/route", () => ({
  routeHandler: (fn: unknown, opts: unknown) => { mocks.routeOptions(opts); return fn; },
}));

import { submitBulkEmail } from "@/server/services/bulk-email";
import { POST } from "@/app/api/admin/exhibitor-emails/route";

const actor: Actor = { role: "admin", name: "Admin", email: "admin@example.test", userId: "aaaaaaaaaaaaaaaaaaaaaaaa", eventId: "bbbbbbbbbbbbbbbbbbbbbbbb", companyId: null };
const batch = { requestId: "01b23456-7890-4123-8123-0123456789ab", ids: ["cccccccccccccccccccccccc", "dddddddddddddddddddddddd"] };
const result = { invited: 1, reminded: 1, skipped: [], failed: [] };

beforeEach(() => {
  mocks.data.clear();
  vi.clearAllMocks();
  mocks.create.mockImplementation(async ({ _id, fingerprint, status }) => {
    if (mocks.data.has(_id)) throw { code: 11000 };
    mocks.data.set(_id, { fingerprint, status, createdAt: new Date() });
  });
  mocks.find.mockImplementation((id: string) => ({ lean: async () => mocks.data.get(id) }));
  mocks.update.mockImplementation(async ({ _id }, { $set }) => {
    Object.assign(mocks.data.get(_id)!, $set);
    return { modifiedCount: 1 };
  });
  mocks.send.mockResolvedValue(result);
});

describe("stable bulk email endpoint and receipt", () => {
  it("validates UUID and up to 100 ObjectIds; normalizes order and duplicates", () => {
    expect(parseBulkEmailInput({ ...batch, ids: [...batch.ids].reverse().concat(batch.ids[0]) })?.ids).toEqual(batch.ids);
    expect(parseBulkEmailInput({ requestId: "invalid", ids: batch.ids })).toBeNull();
    expect(parseBulkEmailInput({ ...batch, ids: Array(101).fill(batch.ids[0]) })).toBeNull();
    expect(parseBulkEmailInput({ ...batch, ids: ["bad"] })).toBeNull();
  });
  it("queues only once under concurrent duplicates and returns the saved result", async () => {
    const a = submitBulkEmail(actor, batch);
    const b = submitBulkEmail(actor, { ...batch, ids: [...batch.ids].reverse() });
    const receipts = await Promise.all([a, b]);
    expect(receipts.some(receipt => receipt.status === "complete")).toBe(true);
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(await submitBulkEmail(actor, batch)).toEqual({ status: "complete", result });
    expect(mocks.send).toHaveBeenCalledWith(actor, batch.ids);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it("rejects changed selection on the same request ID", async () => {
    await submitBulkEmail(actor, batch);
    await expect(submitBulkEmail(actor, { ...batch, ids: [batch.ids[0]] })).rejects.toMatchObject({ status: 409 });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it("does not replay an interrupted or partial batch", async () => {
    mocks.send.mockRejectedValueOnce(new Error("interrupted"));
    expect(await submitBulkEmail(actor, batch)).toEqual({ status: "uncertain" });
    expect(await submitBulkEmail(actor, batch)).toEqual({ status: "uncertain" });
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });
  it("blocks other roles before any database claim", async () => {
    for (const role of ["exhibitor", "technical", "accounts"] as const) {
      await expect(submitBulkEmail({ ...actor, role }, batch)).rejects.toMatchObject({ status: 403 });
    }
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("scopes receipts to actor and event and permits explicit new batches", async () => {
    await submitBulkEmail(actor, batch);
    await submitBulkEmail({ ...actor, role: "super_admin", userId: "eeeeeeeeeeeeeeeeeeeeeeee" }, batch);
    await submitBulkEmail(actor, { ...batch, requestId: "01b23456-7890-4123-8123-0123456789ac" });
    expect(mocks.send).toHaveBeenCalledTimes(3);
  });
  it("uses an authenticated same-origin HTTP route; response is no-store", async () => {
    const handler = POST as unknown as (req: Request, actor: Actor) => Promise<Response>;
    const response = await handler(new Request("https://example.test/api/admin/exhibitor-emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(batch) }), actor);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual({ status: "complete", result });
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.start).toHaveBeenCalledTimes(1);
  });
});
