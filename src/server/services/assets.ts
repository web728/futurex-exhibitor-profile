import { randomUUID, createHash } from "node:crypto";
import { Types } from "mongoose";
import { Asset, ModuleSubmission, Company, type AssetDoc } from "@/server/models";
import { ASSET_RULES, type AssetKind } from "@/lib/constants";
import { sanitizeFilename } from "@/lib/sanitize";
import { assertAdmin, isAdmin, oid, resolveCompanyId, type Actor } from "@/server/actor";
import { AppError, badRequest, forbidden, notFound } from "@/server/errors";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { getStorage, isMissingStorageObject } from "@/server/storage";
import { audit } from "@/server/audit";

/** Detect the real file type from magic bytes. Client-provided MIME types are never trusted. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 5 && buf.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (buf.length >= 12 && buf.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("latin1");
    // ISO base media brands commonly used for MP4 (excludes QuickTime "qt  " and HEIC images)
    if (/^(isom|iso2|iso4|iso5|iso6|mp41|mp42|avc1|M4V |MSNV|dash|f4v )$/.test(brand)) return "video/mp4";
  }
  return null;
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf", "video/mp4": "mp4" };

export interface UploadInput {
  kind: AssetKind;
  filename: string;
  data: Buffer;
  companyId?: string | null;
}

export function validateUpload(kind: AssetKind, data: Buffer): { mime: string } {
  const rule = ASSET_RULES[kind];
  if (!rule) throw badRequest("Unknown upload type.");
  if (data.length === 0) throw badRequest("The file is empty.");
  const tooBig = rule.strictlyUnder ? data.length >= rule.maxBytes : data.length > rule.maxBytes;
  if (tooBig) {
    const mb = rule.maxBytes / 1024 / 1024;
    throw badRequest(rule.strictlyUnder ? `File must be strictly under ${mb} MB.` : `File must be at most ${mb} MB.`);
  }
  const mime = sniffMime(data);
  if (!mime || !rule.mimes.includes(mime)) throw badRequest(`Invalid file type. Allowed: ${rule.label}.`);
  if (mime === "application/pdf" && /\/(JavaScript|JS|Launch|EmbeddedFile)\b/.test(data.toString("latin1"))) {
    throw badRequest("PDF files containing scripts, launch actions or embedded files are not accepted.");
  }
  return { mime };
}

export async function uploadAsset(actor: Actor, input: UploadInput): Promise<AssetDoc> {
  await consumeRateLimit("upload", actor.userId, 120, 3600);
  let companyId: Types.ObjectId | null;
  if (input.kind === "catalogue_image") {
    assertAdmin(actor);
    if (actor.role !== "super_admin") throw forbidden("Only the super admin can change catalogue images.");
    companyId = null;
  } else {
    companyId = resolveCompanyId(actor, input.companyId ?? null);
  }
  const { mime } = validateUpload(input.kind, input.data);
  const eventId = oid(actor.eventId);
  const storageKey = `${eventId.toString()}/${companyId ? companyId.toString() : "catalogue"}/${input.kind}/${randomUUID()}.${EXT[mime]}`;
  const originalName = sanitizeFilename(input.filename, `${input.kind}.${EXT[mime]}`);
  try {
    const storage = getStorage();
    await storage.put(storageKey, input.data, mime);
    // A successful API upload must have readable object metadata before attaching it in MongoDB.
    if (await storage.size(storageKey) !== input.data.length) throw new Error("Stored file size differs from upload");
  } catch (error) {
    const e = error as { name?: string; code?: string; $metadata?: { httpStatusCode?: number } };
    console.error("[upload] storage write failed", {
      kind: input.kind, size: input.data.length,
      errorType: e?.name, code: e?.code, providerStatus: e?.$metadata?.httpStatusCode,
    });
    throw new AppError("File storage is temporarily unavailable. Your file was not attached. Please try again or contact the organizer.", "unavailable", 503);
  }
  const doc = await Asset.create({
    eventId,
    companyId,
    kind: input.kind,
    storageKey,
    originalName,
    mime,
    size: input.data.length,
    sha256: createHash("sha256").update(input.data).digest("hex"),
    scanStatus: "not_scanned",
    uploadedBy: oid(actor.userId),
  });
  await audit(actor, "asset.uploaded", { type: "asset", id: doc._id, companyId }, { kind: input.kind, size: input.data.length, mime });
  return doc.toObject() as AssetDoc;
}

/** Authorise access to an asset. Exhibitors can only see their own company's files. */
export async function getAuthorizedAsset(actor: Actor, assetId: string): Promise<AssetDoc> {
  const asset = await Asset.findOne({ _id: oid(assetId), eventId: oid(actor.eventId), deletedAt: null, scanStatus: { $ne: "infected" } }).lean<AssetDoc>();
  if (!asset) throw notFound();
  if (actor.role === "technical" || actor.role === "accounts") {
    if (actor.role === "technical" && asset.kind === "design_pdf" && asset.companyId && await Company.exists({ _id: asset.companyId, eventId: asset.eventId, status: "active" }) && await ModuleSubmission.exists({ eventId: asset.eventId, companyId: asset.companyId, module: "design", "submitted.designPdfAssetId": assetId })) return asset;
    throw notFound();
  }
  if (asset.kind === "catalogue_image") return asset; // furniture illustrations: any signed-in user
  if (isAdmin(actor)) return asset;
  if (!actor.companyId || !asset.companyId || asset.companyId.toString() !== actor.companyId) throw notFound(); // 404, not 403: no existence oracle
  return asset;
}

/** Distinguish physically missing files from a temporary storage outage. */
export async function assertAssetAvailable(asset: Pick<AssetDoc, "_id" | "storageKey" | "size" | "originalName">) {
  try {
    const size = await getStorage().size(asset.storageKey);
    if (size <= 0 || size !== asset.size) throw new AppError("The stored file is incomplete. Please replace it or contact the organizer.", "not_found", 404);
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (isMissingStorageObject(error)) {
      console.warn("[asset] stored file missing", { assetId: String(asset._id) });
      throw notFound("The stored file is missing. Please upload the original again or contact the organizer.");
    }
    console.warn("[asset] storage check failed", { assetId: String(asset._id), errorType: (error as { name?: string })?.name });
    throw new AppError("File storage is temporarily unavailable. Please try again later.", "unavailable", 503);
  }
}

/** Check company ownership, type and physical availability before form submission. */
export async function assertAssetsOwned(eventId: Types.ObjectId, companyId: Types.ObjectId, refs: { id: string | null; kind: AssetKind }[]) {
  const ids = refs.filter((r) => r.id).map((r) => ({ id: oid(r.id!), kind: r.kind }));
  if (!ids.length) return;
  const found = await Asset.find({ _id: { $in: ids.map((i) => i.id) }, eventId, companyId, deletedAt: null, scanStatus: { $ne: "infected" } }, { kind: 1, storageKey: 1, size: 1, originalName: 1 }).lean<AssetDoc[]>();
  const map = new Map(found.map((f) => [f._id.toString(), f]));
  for (const r of ids) {
    if (map.get(r.id.toString())?.kind !== r.kind) throw badRequest("One of the attached files is invalid. Please upload it again.");
  }
  for (const asset of found) {
    try { await assertAssetAvailable(asset); }
    catch (error) {
      if (error instanceof AppError && error.code === "not_found") throw badRequest(`File "${asset.originalName}" is missing or incomplete in storage. Please replace this attachment before submitting.`);
      throw error;
    }
  }
}

export async function assetSummaries(actor: Actor, companyId: string, ids: (string | null | undefined)[]) {
  const scopedCompany = resolveCompanyId(actor, companyId);
  const valid = ids.filter((i): i is string => !!i && Types.ObjectId.isValid(i));
  if (!valid.length) return new Map<string, { id: string; name: string; size: number; mime: string; kind: AssetKind }>();
  const docs = await Asset.find({ _id: { $in: valid.map((i) => new Types.ObjectId(i)) }, eventId: oid(actor.eventId), companyId: scopedCompany, deletedAt: null, scanStatus: { $ne: "infected" } }, { originalName: 1, size: 1, mime: 1, kind: 1 }).lean<AssetDoc[]>();
  return new Map(docs.map((d) => [d._id.toString(), { id: d._id.toString(), name: d.originalName, size: d.size, mime: d.mime, kind: d.kind }]));
}
