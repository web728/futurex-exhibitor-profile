import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { LocalStorage, type StorageAdapter } from "@/server/storage";
import { createMediaArchive, type MediaEntry } from "@/server/services/media-archive";

const dirs: string[] = [];
async function root() {
  const dir = await mkdtemp(path.join(tmpdir(), "media-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(async () => Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))));
function entry(file: string, storageKey?: string, size = 3): MediaEntry {
  return { company: "=Example", stall: "A/1", file, type: "logo", size, consent: true, assetId: "asset-" + file, storageKey };
}
async function unpack(stream: NodeJS.ReadableStream) {
  // Exercise the same Node-to-Web conversion used by the API.
  const response = new Response(Readable.toWeb(stream as Readable) as ReadableStream);
  return JSZip.loadAsync(await response.arrayBuffer());
}
describe("media archive", () => {
  it("returns a valid partial ZIP when a local object is missing (Hostinger ENOENT)", async () => {
    const dir = await root();
    await mkdir(path.join(dir, "logo"));
    await writeFile(path.join(dir, "logo/ok.png"), Buffer.from("abc"));
    const result = await createMediaArchive([
      entry("A/missing.png", "logo/missing.png"),
      entry("A/logo.png", "logo/ok.png"),
      entry("B/logo.png"),
    ], new LocalStorage(dir));
    expect(result).toMatchObject({ files: 1, unavailable: 2, requested: 3 });
    const zip = await unpack(result.stream);
    expect(await zip.file("A/logo.png")?.async("string")).toBe("abc");
    expect(zip.file("A/missing.png")).toBeNull();
    const missing = await zip.file("missing-files.csv")?.async("string");
    expect(missing).toContain("Stored file not found");
    expect(missing).toContain("metadata missing or not eligible");
    expect(await zip.file("manifest.csv")?.async("string")).toContain("'=Example");
    expect(await zip.file("EXPORT-SUMMARY.txt")?.async("string")).toContain("Unavailable files: 2");
  });
  it("excludes a stream that breaks part way through rather than corrupting the ZIP", async () => {
    const dir = await root();
    const base = new LocalStorage(dir);
    const storage: StorageAdapter = {
      name: "local", size: base.size.bind(base), put: base.put.bind(base), delete: base.delete.bind(base), getBuffer: base.getBuffer.bind(base), signedDownloadUrl: base.signedDownloadUrl.bind(base),
      getStream: async (key) => key === "bad" ? Readable.from((async function* () { yield Buffer.from("a"); throw new Error("read failed"); })()) : Readable.from([Buffer.from("abc")]),
    };
    const result = await createMediaArchive([entry("A/bad.png", "bad"), entry("A/good.png", "good")], storage);
    const zip = await unpack(result.stream);
    expect(zip.file("A/bad.png")).toBeNull();
    expect(await zip.file("A/good.png")?.async("string")).toBe("abc");
    expect(result.unavailable).toBe(1);
  });
  it("returns a summary even when no eligible media exists", async () => {
    const result = await createMediaArchive([], new LocalStorage(await root()));
    const zip = await unpack(result.stream);
    expect(result.files).toBe(0);
    expect(await zip.file("EXPORT-SUMMARY.txt")?.async("string")).toContain("Requested files: 0");
  });
  it("refuses oversized exports with a controlled error instead of silently truncating", async () => {
    const dir = await root();
    await writeFile(path.join(dir, "ok"), "abc");
    await expect(createMediaArchive([entry("A/logo.png", "ok")], new LocalStorage(dir), undefined, 2)).rejects.toMatchObject({ status: 413 });
  });
});
