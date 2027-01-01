import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getCompanyPasses } from "@/server/services/passes";
import { PageHeader } from "@/components/ui";
import { PassTable } from "@/components/pass-list";
import { VehiclePassQuantity } from "@/components/vehicle-pass-quantity";
import { PASS_TYPE_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: PASS_TYPE_LABELS.material_entry };
export const dynamic = "force-dynamic";

export default async function EntryPassPage() {
  const actor = await requireExhibitorPage();
  const { entries } = await getCompanyPasses(actor);
  return (
    <>
      <PageHeader title={PASS_TYPE_LABELS.material_entry} description="Create one separate material entry pass for each vehicle or trip." />
      <VehiclePassQuantity type="material_entry" currentCount={entries.length} />
      <PassTable passes={entries} />
    </>
  );
}
