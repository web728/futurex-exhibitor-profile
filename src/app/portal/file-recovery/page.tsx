import Link from "next/link";
import { requireExhibitorPage } from "@/server/session";
import { listMyRecovery } from "@/server/services/file-recovery";
import { Alert, Badge, Card, CardBody, CardHeader, PageHeader, buttonVariants } from "@/components/ui";
import { ASSET_RULES, MODULE_LABELS, MODULE_PATHS } from "@/lib/constants";
import { recoveryStateLabel } from "@/lib/file-recovery";
import { ReuploadFile } from "./restore-upload";

export const dynamic = "force-dynamic";
export default async function MyFileRecovery() {
  const actor = await requireExhibitorPage();
  const { rows, storageErrors } = await listMyRecovery(actor);
  const issues = rows[0]?.issues ?? [];
  return <>
    <PageHeader title="Missing Files Recovery" description="Upload only the files listed below. Your other saved information stays unchanged." />
    {!issues.length && <Alert tone="ok" title="No missing files found">All submitted attachments checked successfully. No recovery action is needed.</Alert>}
    {storageErrors > 0 && <Alert tone="warn" title="Storage check unavailable" className="mb-4">Some files could not be checked. Do not upload them again until the check succeeds.</Alert>}
    <div className="grid gap-4">
      {issues.filter(issue => issue.state !== "storage_error").map((issue, index) => <Card key={`${issue.assetId}-${index}`}>
        <CardHeader title={issue.label} actions={<Badge tone="warn">{recoveryStateLabel[issue.state]}</Badge>}/>
        <CardBody className="space-y-3">
          {issue.filename && <p className="break-all text-sm font-semibold">{issue.filename}</p>}
          {issue.canRestore && issue.assetId ? <>
            <p className="text-sm text-steel">Choose a file to upload. You do not need to fill the form again.</p>
            <ReuploadFile assetId={issue.assetId} accept={ASSET_RULES[issue.kind].mimes.join(",")} />
            {issue.module === "design" && <p className="text-sm text-steel">A changed stall design will be reviewed by the technical team.</p>}
          </> : <p className="text-sm text-steel">Open the form to upload or replace the required file, then submit. Contact the organizer if the form is locked.</p>}
          <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={`/portal/${MODULE_PATHS[issue.module]}`}>Open {MODULE_LABELS[issue.module]}</Link>
        </CardBody>
      </Card>)}
    </div>
  </>;
}
