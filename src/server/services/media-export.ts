import { Asset, Company, ModuleSubmission, Stall, type AssetDoc, type CompanyDoc, type StallDoc } from "@/server/models";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";
import { sanitizeFilename } from "@/lib/sanitize";
import { getStorage } from "@/server/storage";
import type { CatalogueData, DesignData } from "@/lib/schemas";
import type { AssetKind } from "@/lib/constants";
import { createMediaArchive, type MediaEntry } from "./media-archive";

const MAX_COMPANIES = 500;
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "application/pdf": "pdf", "video/mp4": "mp4" };
const expectedExt: Partial<Record<AssetKind, string>> = { logo: "image", product_photo: "image", brochure: "pdf", video: "mp4", design_pdf: "pdf" };

export async function buildMediaZip(actor: Actor, companyIds: string[] | "all", onlyConsented: boolean, signal?: AbortSignal) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const q: Record<string, unknown> = { eventId, status: "active" };
  if (companyIds !== "all") {
    if (!companyIds.length || companyIds.length > MAX_COMPANIES) throw badRequest("Select between 1 and 500 exhibitors.");
    q._id = { $in: companyIds.map(oid) };
  }
  const companies = await Company.find(q).sort({ legalName: 1 }).limit(MAX_COMPANIES + 1).lean<CompanyDoc[]>();
  if (companies.length > MAX_COMPANIES) throw badRequest("Select up to 500 exhibitors per export.");
  const ids = companies.map((c) => c._id);
  const companyMap = new Map(companies.map(c => [String(c._id), c]));
  const [stalls, subs] = await Promise.all([
    Stall.find({ eventId, companyId: { $in: ids } }).lean<StallDoc[]>(),
    ModuleSubmission.find({ eventId, companyId: { $in: ids }, module: { $in: ["catalogue", "design"] } }, { companyId: 1, module: 1, submitted: 1 }).lean(),
  ]);
  const wanted: { id: string; companyId: string; label: string; kind: AssetKind }[] = [];
  for (const s of subs) {
    const companyId = String(s.companyId);
    const company = companyMap.get(companyId);
    if (!company) continue;
    const add = (id: string | null | undefined, label: string, kind: AssetKind) => {
      if (id) wanted.push({ id: String(id), companyId, label, kind });
    };
    if (s.module === "catalogue") {
      if (onlyConsented && !company.marketing?.publishConsent) continue;
      const v = s.submitted as CatalogueData | null;
      if (!v) continue;
      add(v.logoAssetId, "logo", "logo");
      add(v.brochureAssetId, "brochure", "brochure");
      add(v.videoAssetId, "video", "video");
      v.productPhotoAssetIds?.forEach((id, i) => add(id, `product-photo-${i + 1}`, "product_photo"));
    } else {
      add((s.submitted as DesignData | null)?.designPdfAssetId, "stand-design", "design_pdf");
    }
  }
  const validIds = [...new Set(wanted.map(w => w.id).filter(id => /^[a-f0-9]{24}$/i.test(id)))];
  const assets = await Asset.find({ _id: { $in: validIds.map(oid) }, eventId, companyId: { $in: ids }, deletedAt: null, scanStatus: { $ne: "infected" } }).lean<AssetDoc[]>();
  const assetMap = new Map(assets.map(a => [String(a._id), a]));
  const folders = new Map<string, string>();
  const occupied = new Set<string>();
  for (const c of companies) {
    const st = stalls.find(s => s.companyId.equals(c._id));
    let folder = sanitizeFilename(`${st ? `${st.hall}-${st.stallNumber} ` : ""}${c.displayName || c.legalName}`, String(c._id));
    if (occupied.has(folder.toLowerCase())) folder = `${folder}-${c._id}`;
    occupied.add(folder.toLowerCase());
    folders.set(String(c._id), folder);
  }
  const entries: MediaEntry[] = wanted.map(w => {
    const c = companyMap.get(w.companyId)!;
    const st = stalls.find(s => s.companyId.equals(c._id));
    const candidate = assetMap.get(w.id.toLowerCase());
    // Never follow an inconsistent cross-company or wrong-kind reference.
    const a = candidate && String(candidate.companyId) === w.companyId && candidate.kind === w.kind ? candidate : undefined;
    const ext = (a && EXT[a.mime]) || expectedExt[w.kind] || "file";
    return {
      company: c.legalName, stall: st ? `${st.hall}/${st.stallNumber}` : "",
      file: `${folders.get(w.companyId)}/${w.label}.${ext}`, type: w.kind, size: a?.size ?? 0,
      consent: !!c.marketing?.publishConsent, assetId: w.id, storageKey: a?.storageKey,
    };
  });
  const result = await createMediaArchive(entries, getStorage(), signal);
  await audit(actor, "media.exported", { type: "event", id: actor.eventId }, { companies: companies.length, files: result.files, unavailable: result.unavailable, onlyConsented });
  return result;
}
