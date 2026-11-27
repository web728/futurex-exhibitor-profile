import type { Metadata } from "next";
import { Lock } from "lucide-react";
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
      <PageHeader title={PASS_TYPE_LABELS.exit} actions={exitUnlocked && !exit ? <CreatePassButton type="exit" label="Prepare Exit Gate Pass" /> : null} />
      {!exitUnlocked ? (
        <Alert tone="info">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Lock className="size-4" aria-hidden /> Available after dues clearance is confirmed by the organizers.
          </span>
        </Alert>
      ) : (
        <PassTable passes={exit ? [exit] : []} />
      )}
    </>
  );
}
