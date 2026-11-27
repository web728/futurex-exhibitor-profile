import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getCompanyPasses } from "@/server/services/passes";
import { PageHeader } from "@/components/ui";
import { PassTable } from "@/components/pass-list";
import { CreatePassButton } from "@/components/create-pass-button";
import { PASS_TYPE_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: PASS_TYPE_LABELS.material_entry };
export const dynamic = "force-dynamic";

export default async function EntryPassPage() {
  const actor = await requireExhibitorPage();
  const { entry } = await getCompanyPasses(actor);
  return (
    <>
      <PageHeader title={PASS_TYPE_LABELS.material_entry} actions={!entry ? <CreatePassButton type="material_entry" label="Create Pass" /> : null} />
      <PassTable passes={entry ? [entry] : []} />
    </>
  );
}
