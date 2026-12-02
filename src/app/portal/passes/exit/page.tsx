import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { getCompanyPasses } from "@/server/services/passes";
import { Alert, PageHeader } from "@/components/ui";
import { PassTable } from "@/components/pass-list";
import { CreatePassButton } from "@/components/create-pass-button";
import { PASS_TYPE_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: PASS_TYPE_LABELS.exit };
export const dynamic = "force-dynamic";

export default async function ExitPassPage() {
  const actor = await requireExhibitorPage();
  const { exit, exitUnlocked } = await getCompanyPasses(actor);
  return (
    <>
      <PageHeader title={PASS_TYPE_LABELS.exit} actions={!exit ? <CreatePassButton type="exit" label="Prepare Exit Gate Pass" /> : null} />
      <div className="min-w-0 space-y-4">
        {!exitUnlocked ? (
          <Alert tone="info" title="Dues clearance pending">
            You can prepare and submit your exit pass now. Final approval and the official pass require organizer clearance.
          </Alert>
        ) : null}
        <PassTable passes={exit ? [exit] : []} />
      </div>
    </>
  );
}
