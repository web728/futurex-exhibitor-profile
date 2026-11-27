import JSZip from "jszip";
import { Asset, Company, ModuleSubmission, Stall, type AssetDoc, type CompanyDoc, type StallDoc } from "@/server/models";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import { audit } from "@/server/audit";
import { badRequest } from "@/server/errors";
import { sanitizeFilename } from "@/lib/sanitize";
import { getStorage } from "@/server/storage";
import type { CatalogueData, DesignData } from "@/lib/schemas";

const MAX_COMPANIES = 500;

/**
 * Company-wise ZIP of submitted media (logo, brochure, video, product photos, design PDF).
 * Only files referenced by the latest submission are included. Marketing assets of companies
 * without publication consent are excluded when `onlyConsented` is set.
 */
export async function buildMediaZip(actor: Actor, companyIds: string[] | "all", onlyConsented: boolean) {
  assertAdmin(actor);
  const eventId = oid(actor.eventId);
  const q: Record<string, unknown> = { eventId, status: "active" };
  if (companyIds !== "all") {
    if (!companyIds.length) throw badRequest("Select at least one exhibitor.");
    q._id = { $in: companyIds.map(oid) };
  }
  const companies = await Company.find(q).sort({ legalName: 1 }).limit(MAX_COMPANIES).lean<CompanyDoc[]>();
  const ids = companies.map((c) => c._id);
  const [stalls, subs] = await Promise.all([
    Stall.find({ eventId, companyId: { $in: ids } }).lean<StallDoc[]>(),
    ModuleSubmission.find({ eventId, companyId: { $in: ids }, module: { $in: ["catalogue", "design"] } }, { companyId: 1, module: 1, submitted: 1 }).lean(),
  ]);
  const wanted = new Map<string, { companyId: string; label: string }>();
  for (const s of subs) {
    const company = companies.find((c) => c._id.equals(s.companyId))!;
    if (s.module === "catalogue") {
      if (onlyConsented && !company.marketing?.publishConsent) continue;
      const v = s.submitted as CatalogueData | null;
      if (!v) continue;
      if (v.logoAssetId) wanted.set(v.logoAssetId, { companyId: s.companyId.toString(), label: "logo" });
      if (v.brochureAssetId) wanted.set(v.brochureAssetId, { companyId: s.companyId.toString(), label: "brochure" });
      if (v.videoAssetId) wanted.set(v.videoAssetId, { companyId: s.companyId.toString(), label: "video" });
      v.productPhotoAssetIds?.forEach((id, i) => wanted.set(id, { companyId: s.companyId.toString(), label: `product-photo-${i + 1}` }));
    } else {
      const v = s.submitted as DesignData | null;
      if (v?.designPdfAssetId) wanted.set(v.designPdfAssetId, { companyId: s.companyId.toString(), label: "stand-design" });
    }
  }
  const assets = await Asset.find({ _id: { $in: [...wanted.keys()].map(oid) }, eventId, deletedAt: null }).lean<AssetDoc[]>();
  const zip = new JSZip();
  const manifest: string[] = ["company,stall,file,type,size_bytes,consent"];
  const storage = getStorage();
  for (const a of assets) {
    const w = wanted.get(a._id.toString())!;
    const c = companies.find((x) => x._id.toString() === w.companyId)!;
    const st = stalls.find((s) => s.companyId.equals(c._id));
    const folder = sanitizeFilename(`${st ? `${st.hall}-${st.stallNumber} ` : ""}${c.displayName || c.legalName}`, c._id.toString());
    const ext = a.originalName.includes(".") ? a.originalName.split(".").pop() : a.mime.split("/")[1];
    const file = `${w.label}.${ext}`;
    zip.file(`${folder}/${file}`, await storage.getStream(a.storageKey), { binary: true });
    const csv = (v: string) => `"${v.replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
    manifest.push([csv(c.legalName), csv(st ? `${st.hall}/${st.stallNumber}` : ""), csv(`${folder}/${file}`), a.kind, String(a.size), c.marketing?.publishConsent ? "given" : "not_given"].join(","));
  }
  zip.file("manifest.csv", manifest.join("\n"));
  await audit(actor, "media.exported", { type: "event", id: actor.eventId }, { companies: companies.length, files: assets.length, onlyConsented });
  return { stream: zip.generateNodeStream({ type: "nodebuffer", streamFiles: true, compression: "STORE" }), files: assets.length };
}
