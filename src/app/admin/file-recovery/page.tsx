import Link from "next/link";
import { randomUUID } from "node:crypto";
import { requireAdminPage } from "@/server/session";
import { listRecoveryCompanies } from "@/server/services/file-recovery";
import { sendRecoveryRequestAction } from "@/app/actions/file-recovery";
import { ActionForm } from "@/components/action-form";
import { Alert, Card, CardBody, CardHeader, PageHeader, buttonVariants } from "@/components/ui";
import { matchesRecoveryFilter } from "@/lib/file-recovery";
import { RecoveryComposer } from "./recovery-composer";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export default async function FileRecoveryAdmin() {
  const actor = await requireAdminPage();
  const { rows, checked, storageErrors } = await listRecoveryCompanies(actor);
  const missing = rows.filter(r => r.issues.some(i => matchesRecoveryFilter(i, "missing"))).length;
  const pending = rows.filter(r => r.issues.some(i => matchesRecoveryFilter(i, "pending"))).length;
  return <>
    <PageHeader title="Missing Files Recovery" description="Check actual storage and ask only affected exhibitors to upload again." />
    <div className="mb-5 grid gap-3 sm:grid-cols-3">
      {[["Exhibitors checked", checked], ["Exhibitors with missing files", missing], ["Exhibitors with unsubmitted files", pending]].map(([label, count]) => <Card key={label}><CardBody><p className="text-sm text-steel">{label}</p><p className="text-2xl font-semibold">{count}</p></CardBody></Card>)}
    </div>
    {storageErrors > 0 && <Alert tone="warn" className="mb-4" title="Some storage checks failed">{storageErrors} file(s) could not be verified due to a storage error. These unknown results are excluded from reminder eligibility; reload to check again.</Alert>}
    <Card>
      <CardHeader title="Select affected exhibitors" actions={<Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/admin/communications?template=file-recovery#delivery-log">Delivery Log</Link>}/>
      <CardBody>
        <ActionForm action={sendRecoveryRequestAction} confirm="Recheck and send a recovery request only to selected affected exhibitors? Locked affected forms may reopen for 48 hours.">
          <input type="hidden" name="requestId" value={randomUUID()} />
          <RecoveryComposer rows={rows} />
        </ActionForm>
      </CardBody>
    </Card>
  </>;
}
