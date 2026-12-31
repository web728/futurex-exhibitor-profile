"use client";

import type { ModuleKey } from "@/lib/constants";
import type { ModulePageData } from "@/server/module-page-data";
import type { FrameView } from "./module-frame";
import type { AssetInfo } from "./asset-upload";
import { BadgesForm, FasciaForm, FurnitureForm, PossessionForm, PowerForm, type CatalogueEntry } from "./simple-forms";
import { CatalogueForm, DesignForm, MachineryForm } from "./complex-forms";
import type { BadgesData, CatalogueData, DesignData, FasciaData, FurnitureData, MachineryData, PossessionData, PowerData } from "@/lib/schemas";

export function ModuleForm({ moduleKey, page, mode }: { moduleKey: ModuleKey; page: ModulePageData; mode: "exhibitor" | "admin" }) {
  const v = page.view;
  // Admins edit the submitted revision; exhibitors continue their draft.
  const data = mode === "admin" ? (v.submitted ?? v.data) : v.data;
  const frame = <T,>(d: unknown): FrameView<T> => ({
    module: v.module,
    companyId: v.companyId,
    status: v.status,
    data: d as T,
    version: v.version,
    locked: v.lock.locked,
    allowNotRequired: v.allowNotRequired,
    hasUnsubmittedChanges: v.hasUnsubmittedChanges,
    draftSavedAt: v.draftSavedAt,
    revision: v.revision,
    furnitureSubmissionsRemaining: v.furnitureSubmissionsRemaining,
  });
  const assets = (page.extra.assets ?? {}) as Record<string, AssetInfo>;
  const scheme = page.bundle.stall?.scheme ?? "";
  switch (moduleKey) {
    case "fascia":
      return <FasciaForm key={`${v.companyId}:${moduleKey}`} view={frame<FasciaData>(data)} mode={mode} />;
    case "furniture":
      return <FurnitureForm key={`${v.companyId}:${moduleKey}`} view={frame<FurnitureData>(data)} mode={mode} catalogue={page.extra.catalogue as CatalogueEntry[]} gstBps={page.config.gstBps} currency={page.config.currency} />;
    case "power":
      return <PowerForm key={`${v.companyId}:${moduleKey}`} view={frame<PowerData>(data)} mode={mode} rates={page.config.power} gstBps={page.config.gstBps} currency={page.config.currency} />;
    case "badges":
      return <BadgesForm key={`${v.companyId}:${moduleKey}`} view={frame<BadgesData>(data)} mode={mode} cap={page.badgeCap} />;
    case "possession":
      return <PossessionForm key={`${v.companyId}:${moduleKey}`} view={frame<PossessionData>(data)} mode={mode} />;
    case "catalogue":
      return <CatalogueForm key={`${v.companyId}:${moduleKey}`} view={frame<CatalogueData>(data)} mode={mode} assets={assets} profile={page.profile} />;
    case "design":
      return (
        <DesignForm
          key={`${v.companyId}:${moduleKey}`}
          view={frame<DesignData>(data)}
          mode={mode}
          assets={assets}
          terms={page.extra.terms as { version: string; title: string; body: string }}
          scheme={scheme}
          indoorMaxHeightFeet={page.config.indoorMaxHeightFeet}
          depositText={page.config.depositText}
          profileSummary={`${page.profile.name} · ${page.profile.contact}`}
        />
      );
    case "machinery":
      return <MachineryForm key={`${v.companyId}:${moduleKey}`} view={frame<MachineryData>(data)} mode={mode} />;
  }
}
