import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getCompanyPasses } from "@/server/services/passes";
import { PageHeader } from "@/components/ui";
import { PassTable } from "@/components/pass-list";
import { CreatePassButton } from "@/components/create-pass-button";
import { PASS_TYPE_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: PASS_TYPE_LABELS.temporary_removal };
export const dynamic = "force-dynamic";

export default async function RemovalPassPage() {
  const actor = await requireExhibitorPage();
  const { removals } = await getCompanyPasses(actor);
  return (
    <>
      <PageHeader title={PASS_TYPE_LABELS.temporary_removal} actions={<CreatePassButton type="temporary_removal" label="New Removal Pass" />} />
      <PassTable passes={removals} />
    </>
  );
}
