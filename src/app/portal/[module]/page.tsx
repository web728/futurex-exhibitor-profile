import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireExhibitorPage } from "@/server/session";
import { loadModulePage } from "@/server/module-page-data";
import { ModuleChrome } from "@/components/modules/module-chrome";
import { ModuleForm } from "@/components/modules/module-form";
import { ShellFacilities } from "@/components/shell-facilities";
import { MarketingConsent } from "@/components/profile-forms";
import { Card, CardBody, CardHeader } from "@/components/ui";
import { MODULE_KEYS, MODULE_LABELS, type ModuleKey } from "@/lib/constants";

export const dynamic = "force-dynamic";

function asModule(m: string): ModuleKey | null {
  return (MODULE_KEYS as readonly string[]).includes(m) ? (m as ModuleKey) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ module: string }> }): Promise<Metadata> {
  const m = asModule((await params).module);
  return { title: m ? MODULE_LABELS[m] : "Not Found" };
}

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const moduleKey = asModule((await params).module);
  if (!moduleKey) notFound();
  const actor = await requireExhibitorPage();
  const page = await loadModulePage(actor, moduleKey);
  const marketing = page.bundle.company.marketing;
  return (
    <ModuleChrome view={page.view} revisions={page.revisions} revisionLabels={page.revisionLabels} audience="exhibitor">
      {moduleKey === "furniture" && page.bundle.stall?.scheme === "indoor_shell" ? (
        <div className="mb-6">
          <ShellFacilities stall={page.bundle.stall} bands={page.config.shellBands} />
        </div>
      ) : null}
      <ModuleForm moduleKey={moduleKey} page={page} mode="exhibitor" />
      {moduleKey === "catalogue" ? (
        <Card className="mt-8">
          <CardHeader title="Marketing Consent" />
          <CardBody>
            <MarketingConsent consent={!!marketing?.publishConsent} since={marketing?.consentAt ? String(marketing.consentAt) : null} />
          </CardBody>
        </Card>
      ) : null}
    </ModuleChrome>
  );
}
