import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getCompanyPasses } from "@/server/services/passes";
import { Alert, PageHeader } from "@/components/ui";
import { PassTable } from "@/components/pass-list";
import { VehiclePassQuantity } from "@/components/vehicle-pass-quantity";
import { PASS_TYPE_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: PASS_TYPE_LABELS.exit };
export const dynamic = "force-dynamic";

export default async function ExitPassPage() {
  const actor = await requireExhibitorPage();
  const { exits, exitUnlocked } = await getCompanyPasses(actor);
  return (
    <>
      <PageHeader title={PASS_TYPE_LABELS.exit} description="Create a separate exit gate pass for every outgoing vehicle or trip." />
      <div className="min-w-0 space-y-4">
        {!exitUnlocked ? (
          <Alert tone="info" title="Dues clearance pending">
            You can prepare and submit your exit passes now. Final approval and the official pass require organizer clearance.
          </Alert>
        ) : null}
        <VehiclePassQuantity type="exit" currentCount={exits.length} />
        <PassTable passes={exits} />
      </div>
    </>
  );
}
