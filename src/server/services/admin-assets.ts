import "server-only";
import { Types } from "mongoose";
import { Asset, ModuleSubmission, type AssetDoc } from "@/server/models";
import { assertAdmin, oid, type Actor } from "@/server/actor";
import type { AssetKind } from "@/lib/constants";

export type AdminAsset = { id: string; name: string; mime: string; size: number; kind: AssetKind; status: "Submitted" | "Draft only" | "Not in current form"; createdAt: string };
type Refs = { submitted: Set<string>; draft: Set<string> };

export function collectAssetRefs(rows: { submitted: Record<string, unknown> | null; draft: Record<string, unknown> | null }[]): Refs {
  const refs: Refs = { submitted: new Set(), draft: new Set() };
  for (const row of rows) {
    for (const state of ["submitted", "draft"] as const) {
      const data = row[state];
      if (!data) continue;
      for (const key of ["logoAssetId", "brochureAssetId", "videoAssetId", "designPdfAssetId", "productPhotoAssetIds"]) {
        const value = data[key];
        for (const item of Array.isArray(value) ? value : [value]) {
          if (typeof item === "string" && /^[a-f0-9]{24}$/i.test(item)) refs[state].add(item.toLowerCase());
        }
      }
    }
  }
  return refs;
}

export function describeAdminAssets(documents: Pick<AssetDoc, "_id" | "originalName" | "mime" | "size" | "kind" | "createdAt">[], refs: Refs): AdminAsset[] {
  return documents.map(doc => {
    const id = doc._id.toString();
    return { id, name: doc.originalName, mime: doc.mime, size: doc.size, kind: doc.kind, status: refs.submitted.has(id) ? "Submitted" as const : refs.draft.has(id) ? "Draft only" as const : "Not in current form" as const, createdAt: doc.createdAt.toISOString() };
  }).sort((a, b) => {
    const order = { "Submitted": 0, "Draft only": 1, "Not in current form": 2 };
    return order[a.status] - order[b.status] || b.createdAt.localeCompare(a.createdAt);
  });
}

export async function listAdminCompanyAssets(actor: Actor, companyId: string) {
  assertAdmin(actor);
  const scope = { eventId: oid(actor.eventId), companyId: oid(companyId) };
  const rows = await ModuleSubmission.find(scope, { draft: 1, submitted: 1 }).lean();
  const refs = collectAssetRefs(rows);
  const ids = [...new Set([...refs.submitted, ...refs.draft])].map(id => new Types.ObjectId(id));
  const filter = { ...scope, deletedAt: null, scanStatus: { $ne: "infected" as const }, kind: { $ne: "catalogue_image" as const } };
  const projection = { originalName: 1, mime: 1, size: 1, kind: 1, createdAt: 1 };
  // Include every current reference even when many old uploads exist; bound recent unlinked history.
  const [current, older] = await Promise.all([
    ids.length ? Asset.find({ ...filter, _id: { $in: ids } }, projection).lean<AssetDoc[]>() : Promise.resolve([]),
    Asset.find({ ...filter, _id: { $nin: ids } }, projection).sort({ createdAt: -1 }).limit(51).lean<AssetDoc[]>(),
  ]);
  return { files: describeAdminAssets([...current, ...older.slice(0, 50)], refs), olderTruncated: older.length > 50 };
}
