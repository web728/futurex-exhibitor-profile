import { describe, expect, it, vi, beforeEach } from "vitest";
import { Types } from "mongoose";

const db = vi.hoisted(() => ({ find: vi.fn(), submissions: vi.fn(), authorized: vi.fn(), available: vi.fn(), signed: vi.fn(), stream: vi.fn(), audit: vi.fn() }));
vi.mock("@/server/models", () => ({ Asset: { find: db.find }, ModuleSubmission: { find: db.submissions } }));
vi.mock("@/server/services/assets", () => ({ getAuthorizedAsset: db.authorized, assertAssetAvailable: db.available }));
vi.mock("@/server/storage", () => ({ getStorage: () => ({ signedDownloadUrl: db.signed, getStream: db.stream }), isMissingStorageObject: (e: { code?: string }) => e.code === "ENOENT" }));
vi.mock("@/server/audit", () => ({ audit: db.audit }));
vi.mock("@/server/route", () => ({
  routeHandler: (handler: unknown) => handler,
  fileResponse: (_body: unknown, opts: { inline: boolean }) => new Response(null, { headers: { "Content-Disposition": opts.inline ? "inline" : "attachment" } }),
}));
import { collectAssetRefs, describeAdminAssets, listAdminCompanyAssets } from "@/server/services/admin-assets";
import { GET } from "@/app/api/assets/[id]/route";
import { Readable } from "node:stream";
import type { Actor } from "@/server/actor";

const eventId = new Types.ObjectId().toString();
const companyId = new Types.ObjectId().toString();
const submitted = new Types.ObjectId();
const draft = new Types.ObjectId();
const old = new Types.ObjectId();
const admin: Actor = { role: "admin", name: "Admin", email: "admin@example.test", userId: new Types.ObjectId().toString(), eventId, companyId: null };
const rows = [{ submitted: { logoAssetId: submitted.toString() }, draft: { logoAssetId: submitted.toString(), productPhotoAssetIds: [draft.toString(), "invalid"] } }];
function doc(id: Types.ObjectId) {
  return { _id: id, originalName: "photo.jpg", mime: "image/jpeg", size: 90000, kind: "logo" as const, createdAt: new Date() };
}
function query(result: unknown) {
  const chain = { sort: vi.fn(() => chain), limit: vi.fn(() => chain), lean: vi.fn(async () => result) };
  return chain;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.submissions.mockReturnValue(query(rows));
  db.find.mockReturnValueOnce(query([doc(submitted), doc(draft)])).mockReturnValueOnce(query([doc(old)]));
  db.available.mockResolvedValue(undefined);
  db.authorized.mockResolvedValue({ ...doc(submitted), storageKey: "event/company/logo/a.jpg", companyId });
  db.stream.mockImplementation(async () => Readable.from([Buffer.from("image")]));
  db.signed.mockResolvedValue("https://storage.example.test/signed");
});

describe("admin file review", () => {
  it("distinguishes submitted, draft, and replaced uploads", () => {
    const result = describeAdminAssets([doc(old), doc(draft), doc(submitted)], collectAssetRefs(rows));
    expect(result.map(item => item.status)).toEqual(["Submitted", "Draft only", "Not in current form"]);
    expect(result.map(item => item.id)).toEqual([submitted, draft, old].map(id => id.toString()));
  });
  it("restricts file metadata by event and company, both admin roles can review", async () => {
    for (const role of ["admin", "super_admin"] as const) {
      db.find.mockReset().mockReturnValueOnce(query([doc(submitted), doc(draft)])).mockReturnValueOnce(query([doc(old)]));
      const result = await listAdminCompanyAssets({ ...admin, role }, companyId);
      expect(result.files.length).toBe(3);
      for (const [filter] of db.find.mock.calls) {
        expect(filter.eventId.toString()).toBe(eventId);
        expect(filter.companyId.toString()).toBe(companyId);
        expect(filter.scanStatus).toEqual({ $ne: "infected" });
      }
    }
  });
  it("denies non-admin metadata access before querying", async () => {
    db.find.mockClear();
    await expect(listAdminCompanyAssets({ ...admin, role: "exhibitor", companyId }, companyId)).rejects.toThrow();
    expect(db.find).not.toHaveBeenCalled();
  });
  const call = (inline: boolean) => (GET as unknown as (req: Request, actor: Actor, ctx: { params: Promise<{ id: string }> }) => Promise<Response>)(new Request(`https://example.test/api/assets/${submitted}${inline ? "?inline=1" : ""}`), admin, { params: Promise.resolve({ id: submitted.toString() }) });
  it("streams image previews on the authorized same-origin route instead of redirecting to storage", async () => {
    const res = await call(true);
    expect(res.headers.get("Content-Disposition")).toBe("inline");
    expect(db.authorized).toHaveBeenCalledWith(admin, submitted.toString());
    expect(db.signed).not.toHaveBeenCalled();
    expect(db.stream).toHaveBeenCalledTimes(1);
  });
  it("does not sign a missing PDF", async () => {
    db.authorized.mockResolvedValue({ ...doc(submitted), mime: "application/pdf", storageKey: "test.pdf", companyId });
    db.available.mockRejectedValueOnce(new Error("Stored file missing"));
    await expect(call(true)).rejects.toThrow("Stored file missing");
    expect(db.signed).not.toHaveBeenCalled();
  });
  it("requests an inline signed PDF and an attachment for a download", async () => {
    db.authorized.mockResolvedValue({ ...doc(submitted), mime: "application/pdf", storageKey: "test.pdf", companyId });
    expect((await call(true)).status).toBe(302);
    expect(db.signed).toHaveBeenLastCalledWith("test.pdf", "photo.jpg", "application/pdf", 300, true);
    expect((await call(false)).status).toBe(302);
    expect(db.signed).toHaveBeenLastCalledWith("test.pdf", "photo.jpg", "application/pdf", 300, false);
  });
});
