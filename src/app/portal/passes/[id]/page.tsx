import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireExhibitorPage } from "@/server/session";
import { getCompanyPasses, getPass } from "@/server/services/passes";
import { plain } from "@/server/action";
import { AppError } from "@/server/errors";
import { Revision } from "@/server/models";
import { RevisionHistoryList } from "@/components/revision-history";
import { Alert, Card, CardBody, CardHeader, PageHeader, buttonVariants } from "@/components/ui";
import { PassStatusBadge } from "@/components/status-badge";
import { PassEditor } from "@/components/pass-editor";
import { PASS_TYPE_LABELS, PASS_TYPE_PATHS } from "@/lib/constants";
import { formatIST } from "@/lib/dates";
import { vehicleInventory } from "@/lib/vehicle-passes";
import { passDraftSchema, type PassDraft } from "@/lib/schemas";

export const metadata: Metadata = { title: "Pass" };
export const dynamic = "force-dynamic";

export default async function PassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireExhibitorPage();
  let pass;
  try {
    pass = await getPass(actor, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const [passes, versions] = await Promise.all([
    getCompanyPasses(actor),
    Revision.find({ eventId: pass.eventId, companyId: pass.companyId, subjectType: "pass", subjectId: pass._id })
      .select("revision createdAt actorName actorRole action data totals reason").sort({ revision: -1 }).lean(),
  ]);
  pass = plain(pass);
  const exitClearancePending = pass.type === "exit" && !passes.exitUnlocked;
  const draft = passDraftSchema.parse(pass.draft ?? {}) as PassDraft;
  const inventory = pass.type === "exit" ? vehicleInventory(passes.entries, passes.exits, pass._id.toString()) : undefined;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/portal/passes/${PASS_TYPE_PATHS[pass.type]}`} className="underline">
            {PASS_TYPE_LABELS[pass.type]}
          </Link>
        }
        title={pass.passNumber}
        description={pass.version ? `Version ${pass.version} · Submitted ${formatIST(pass.submittedAt)}` : "Draft"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PassStatusBadge status={pass.status} />
            {pass.status === "approved" ? (
              <>
                <a href={`/api/passes/${pass._id}/pdf?inline=1`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  View
                </a>
                <a href={`/api/passes/${pass._id}/pdf`} className={buttonVariants({ variant: "dark", size: "sm" })}>
                  Download
                </a>
              </>
            ) : null}
          </div>
        }
      />
      {pass.status === "approved" ? <Alert tone="ok" className="mb-6" title={`Approved · ${formatIST(pass.approvedAt)}`}>Resubmitting creates a new version and replaces this approval.</Alert> : null}
      {pass.status === "changes_requested" || pass.status === "rejected" ? (
        <Alert tone="warn" className="mb-6" title={pass.status === "rejected" ? "Rejected" : "Changes Requested"}>
          {pass.reviewReason}
        </Alert>
      ) : null}
      {pass.status === "revoked" ? (
        <Alert tone="bad" className="mb-6" title="Revoked">
          {pass.revokedReason}
        </Alert>
      ) : null}
      {exitClearancePending ? <Alert tone="info" className="mb-6" title="Dues clearance pending">You can save and submit your exit pass now. Final approval requires organizer clearance.</Alert> : null}
      <PassEditor key={pass._id.toString()} passId={pass._id.toString()} type={pass.type} initial={draft} docVersion={pass.docVersion} version={pass.version} entryItems={inventory?.entryItems} otherExitItems={inventory?.otherExitItems} />
      {versions.length ? <Card className="mt-6">
        <CardHeader title="Revision History" description="Your previously submitted pass details." />
        <CardBody><RevisionHistoryList subject="pass" revisions={versions} /></CardBody>
      </Card> : null}
    </>
  );
}
