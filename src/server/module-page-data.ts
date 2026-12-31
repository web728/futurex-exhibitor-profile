import "server-only";
import { plain } from "@/server/action";
import { Asset } from "@/server/models";
import { oid } from "@/server/actor";
import { getModuleView, listRevisions } from "@/server/services/modules";
import { getConfig } from "@/server/services/event";
import { getBundleForActor } from "@/server/services/profile";
import { assetSummaries } from "@/server/services/assets";
import { listCatalogue } from "@/server/services/config";
import { badgeCap } from "@/lib/calc";
import { currencyForCountry, selectedRate, depositLabel } from "@/lib/currency";
import { renderTerms } from "@/server/defaults";
import type { Actor } from "@/server/actor";
import type { ModuleKey } from "@/lib/constants";
import type { CatalogueData, DesignData } from "@/lib/schemas";
import { revisionAssetIds, type HistoryLabels } from "@/lib/revision-history";
import type { CatalogueEntry } from "@/components/modules/simple-forms";

/** Everything a module page needs, for exhibitors (own company) or admins (companyId given). */
export async function loadModulePage<K extends ModuleKey>(actor: Actor, module: K, companyId?: string) {
  const [view, revisions, config, bundle] = await Promise.all([
    getModuleView(actor, module, companyId),
    listRevisions(actor, module, companyId),
    getConfig(actor.eventId),
    getBundleForActor(actor, companyId),
  ]);
  const currency = currencyForCountry(bundle.company.country);
  const extra: Record<string, unknown> = {};
  const revisionLabels: HistoryLabels = {};
  if (module === "furniture") {
    const items = await listCatalogue(actor.eventId);
    revisionLabels.furniture = Object.fromEntries(items.map(i => [i._id.toString(), i.name]));
    const imageIds = items.flatMap(i => i.imageAssetId ? [i.imageAssetId] : []);
    const images = imageIds.length ? await Asset.find({ _id: { $in: imageIds }, eventId: oid(actor.eventId), kind: "catalogue_image", deletedAt: null, scanStatus: { $ne: "infected" } }, { _id: 1 }).lean() : [];
    const validImages = new Set(images.map(image => image._id.toString()));
    extra.catalogue = items.map<CatalogueEntry>((i) => ({
      id: i._id.toString(),
      name: i.name,
      description: i.description,
      unitPricePaise: selectedRate(i.unitPricePaise, i.unitPriceCents, currency),
      enabled: i.enabled,
      image: i.imageAssetId && validImages.has(i.imageAssetId.toString()) ? `/api/assets/${i.imageAssetId.toString()}?inline=1` : i.defaultImage || "/furniture/generic.svg",
      imageCredit: i.imageCredit,
    }));
  }
  if (module === "catalogue") {
    const d = view.data as CatalogueData;
    const s = view.submitted as CatalogueData | null;
    const ids = [d.logoAssetId, d.brochureAssetId, d.videoAssetId, ...d.productPhotoAssetIds, s?.logoAssetId, s?.brochureAssetId, s?.videoAssetId, ...(s?.productPhotoAssetIds ?? [])];
    extra.assets = Object.fromEntries(await assetSummaries(actor, view.companyId, ids));
  }
  if (module === "design") {
    const d = view.data as DesignData;
    extra.assets = Object.fromEntries(await assetSummaries(actor, view.companyId, [d.designPdfAssetId, (view.submitted as DesignData | null)?.designPdfAssetId]));
    extra.terms = {
      version: config.terms.design.version,
      title: config.terms.design.title,
      body: renderTerms(config.terms.design.body, { indoorMaxHeightFeet: config.indoorMaxHeightFeet, depositINR: depositLabel(config, currency) }),
    };
  }
  if (module === "catalogue" || module === "design") {
    const ids = revisionAssetIds(revisions);
    const historicalAssets = await assetSummaries(actor, view.companyId, ids);
    revisionLabels.assets = Object.fromEntries([...historicalAssets].map(([id, asset]) => [id, asset.name]));
  }
  const c = bundle.company;
  return {
    view: plain(view),
    revisions: plain(revisions),
    revisionLabels,
    config: plain({
      gstBps: config.gstBps,
      currency,
      power: { singlePhasePaisePerKw: selectedRate(config.power.singlePhasePaisePerKw, config.power.singlePhaseCentsPerKw, currency), threePhasePaisePerKw: selectedRate(config.power.threePhasePaisePerKw, config.power.threePhaseCentsPerKw, currency) },
      depositText: depositLabel(config, currency),
      indoorMaxHeightFeet: config.indoorMaxHeightFeet,
      shellBands: config.shellBands,
    }),
    bundle: plain(bundle),
    badgeCap: badgeCap(bundle.stall?.areaSqm, bundle.stall?.badgeOverride ?? null),
    profile: {
      name: c.legalName,
      address: [c.address?.line1, c.address?.line2, c.address?.city, c.address?.state, c.address?.postalCode, c.country].filter(Boolean).join(", "),
      contact: [c.contact?.name, c.contact?.designation, c.contact?.phone, c.contact?.email].filter(Boolean).join(" · "),
      website: c.website,
    },
    extra: plain(extra),
  };
}

export type ModulePageData = Awaited<ReturnType<typeof loadModulePage>>;
