import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
const mocks = vi.hoisted(() => ({ companies: vi.fn(), stalls: vi.fn(), submissions: vi.fn(), assets: vi.fn(), archive: vi.fn(), audit: vi.fn() }));
vi.mock("@/server/models", () => ({
  Company: { find: mocks.companies }, Stall: { find: mocks.stalls },
  ModuleSubmission: { find: mocks.submissions }, Asset: { find: mocks.assets },
}));
vi.mock("@/server/audit", () => ({ audit: mocks.audit }));
vi.mock("@/server/storage", () => ({ getStorage: () => ({ name: "local" }) }));
vi.mock("@/server/services/media-archive", () => ({ createMediaArchive: mocks.archive }));
import { buildMediaZip } from "@/server/services/media-export";
import type { Actor } from "@/server/actor";

const eventId = new Types.ObjectId(), companyA = new Types.ObjectId(), companyB = new Types.ObjectId(), logo = new Types.ObjectId(), otherLogo = new Types.ObjectId(), design = new Types.ObjectId();
const actor: Actor = { userId: String(new Types.ObjectId()), role: "admin", email: "admin@example.test", name: "Admin", eventId: String(eventId), companyId: null };
function query(data: unknown) { return { lean: vi.fn().mockResolvedValue(data) }; }
beforeEach(() => {
  vi.resetAllMocks();
  mocks.companies.mockReturnValue({ sort: () => ({ limit: () => query([
    { _id: companyA, legalName: "Same", marketing: { publishConsent: true } },
    { _id: companyB, legalName: "Same", marketing: { publishConsent: false } },
  ]) }) });
  mocks.stalls.mockReturnValue(query([]));
  mocks.submissions.mockReturnValue(query([
    { companyId: companyA, module: "catalogue", submitted: { logoAssetId: String(logo), productPhotoAssetIds: [] } },
    { companyId: companyB, module: "catalogue", submitted: { logoAssetId: String(otherLogo) } },
    { companyId: companyB, module: "design", submitted: { designPdfAssetId: String(design) } },
  ]));
  mocks.assets.mockReturnValue(query([
    { _id: logo, companyId: companyB, kind: "logo", mime: "image/png", storageKey: "cross-company", size: 3 },
    { _id: design, companyId: companyB, kind: "design_pdf", mime: "application/pdf", storageKey: "design", size: 3 },
  ]));
  mocks.archive.mockResolvedValue({ files: 1, unavailable: 1, requested: 2 });
});
describe("media authorization", () => {
  it("excludes unconsented marketing, keeps eligible designs, and rejects cross-company references", async () => {
    await buildMediaZip(actor, "all", true);
    const entries = mocks.archive.mock.calls[0][0];
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ assetId: String(logo) });
    expect(entries[0].storageKey).toBeUndefined();
    expect(entries[1]).toMatchObject({ storageKey: "design", consent: false });
    expect(entries[0].file.split("/")[0]).not.toBe(entries[1].file.split("/")[0]);
    expect(mocks.assets.mock.calls[0][0]).toMatchObject({ eventId, deletedAt: null, scanStatus: { $ne: "infected" } });
  });
  it("rejects non-admins before querying", async () => {
    await expect(buildMediaZip({ ...actor, role: "exhibitor" }, "all", false)).rejects.toMatchObject({ status: 403 });
    expect(mocks.companies).not.toHaveBeenCalled();
  });
});
