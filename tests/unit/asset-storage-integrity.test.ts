import { beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import { LocalStorage, S3Storage, getStorage, setStorageForTests } from "@/server/storage";
import { S3Client, HeadObjectCommand } from "@aws-sdk/client-s3";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const db = vi.hoisted(() => ({ create: vi.fn(), find: vi.fn(), rate: vi.fn(), audit: vi.fn() }));
vi.mock("@/server/models", () => ({ Asset: { create: db.create, find: db.find }, ModuleSubmission: {}, Company: {} }));
vi.mock("@/server/security/rate-limit", () => ({ consumeRateLimit: db.rate }));
vi.mock("@/server/audit", () => ({ audit: db.audit }));
import { assertAssetAvailable, assertAssetsOwned, uploadAsset } from "@/server/services/assets";
import type { Actor } from "@/server/actor";
const eventId = new Types.ObjectId();
const companyId = new Types.ObjectId();
const actor: Actor = { role: "exhibitor", userId: String(new Types.ObjectId()), eventId: String(eventId), companyId: String(companyId), name: "Tester", email: "test@example.test" };
const file = { _id: new Types.ObjectId(), storageKey: "event/company/brochure/file.pdf", size: 8, originalName: "brochure.pdf", kind: "brochure" };
const data = Buffer.from("%PDF-1.4");

describe("asset storage integrity", () => {
  beforeEach(() => { vi.clearAllMocks(); setStorageForTests(null); });
  it("rejects a missing or incomplete upload before creating metadata", async () => {
    const storage = new LocalStorage("/unused");
    vi.spyOn(storage, "put").mockResolvedValue(undefined);
    const size = vi.spyOn(storage, "size").mockRejectedValueOnce(Object.assign(new Error("missing"), { name: "NoSuchKey" })).mockResolvedValueOnce(1);
    setStorageForTests(storage);
    for (let i = 0; i < 2; i++) await expect(uploadAsset(actor, { kind: "brochure", filename: "file.pdf", data })).rejects.toMatchObject({ status: 503 });
    expect(size).toHaveBeenCalledTimes(2);
    expect(db.create).not.toHaveBeenCalled();
    setStorageForTests(null);
  });
  it("persists metadata only once the object size is verified", async () => {
    const storage = new LocalStorage("/unused");
    vi.spyOn(storage, "put").mockResolvedValue(undefined);
    const size = vi.spyOn(storage, "size").mockResolvedValue(data.length);
    db.create.mockImplementation(async (doc) => ({ _id: file._id, toObject: () => doc }));
    setStorageForTests(storage);
    await expect(uploadAsset(actor, { kind: "brochure", filename: "file.pdf", data })).resolves.toMatchObject({ size: data.length });
    expect(size.mock.invocationCallOrder[0]).toBeLessThan(db.create.mock.invocationCallOrder[0]);
    setStorageForTests(null);
  });
  it("classifies missing files separately from provider outages", async () => {
    const storage = new LocalStorage("/unused");
    const size = vi.spyOn(storage, "size").mockRejectedValueOnce(Object.assign(new Error("missing"), { name: "NoSuchKey" })).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(1).mockResolvedValueOnce(file.size);
    setStorageForTests(storage);
    await expect(assertAssetAvailable(file)).rejects.toMatchObject({ status: 404 });
    await expect(assertAssetAvailable(file)).rejects.toMatchObject({ status: 503 });
    await expect(assertAssetAvailable(file)).rejects.toMatchObject({ status: 404 });
    await expect(assertAssetAvailable(file)).resolves.toBeUndefined();
    expect(size).toHaveBeenCalledTimes(4);
    setStorageForTests(null);
  });
  it("rejects form submission with a missing attachment and names the file", async () => {
    const storage = new LocalStorage("/unused");
    vi.spyOn(storage, "size").mockRejectedValueOnce(Object.assign(new Error("missing"), { code: "ENOENT" })).mockResolvedValueOnce(file.size);
    setStorageForTests(storage);
    db.find.mockReturnValue({ lean: async () => [file] });
    const refs = [{ id: String(file._id), kind: "brochure" as const }];
    await expect(assertAssetsOwned(eventId, companyId, refs)).rejects.toThrow(/brochure.pdf.*replace/i);
    await expect(assertAssetsOwned(eventId, companyId, refs)).resolves.toBeUndefined();
    expect(db.find.mock.calls[0][0]).toMatchObject({ eventId, companyId, scanStatus: { $ne: "infected" } });
    setStorageForTests(null);
  });
  it("gets the actual local size and uses HEAD for S3 without fetching bytes", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "asset-check-"));
    const send = vi.spyOn(S3Client.prototype, "send").mockImplementation(async () => ({ ContentLength: 8 }));
    try {
      const local = new LocalStorage(dir);
      await local.put("file.pdf", data);
      expect(await local.size("file.pdf")).toBe(8);
      await expect(local.size("missing.pdf")).rejects.toMatchObject({ code: "ENOENT" });
      expect(await new S3Storage("test", { region: "auto" }).size("file.pdf")).toBe(8);
      expect(send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
    } finally { send.mockRestore(); await rm(dir, { recursive: true, force: true }); }
  });
  it("does not silently use ephemeral local storage in production", () => {
    const env = { NODE_ENV: process.env.NODE_ENV, STORAGE_PROVIDER: process.env.STORAGE_PROVIDER, STORAGE_LOCAL_DIR: process.env.STORAGE_LOCAL_DIR };
    try {
      vi.stubEnv("NODE_ENV", "production");
      delete process.env.STORAGE_PROVIDER;
      expect(() => getStorage()).toThrow(/explicitly/);
      process.env.STORAGE_PROVIDER = "local";
      process.env.STORAGE_LOCAL_DIR = ".data/storage";
      expect(() => getStorage()).toThrow(/persistent absolute/);
    } finally {
      for (const [key, value] of Object.entries(env)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
      vi.unstubAllEnvs();
      setStorageForTests(null);
    }
  });
});
