import Link from "next/link";
import { Alert, Card, CardBody, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui";
import { StatusBadge } from "@/components/status-badge";
import { formatIST } from "@/lib/dates";
import { MODULE_LABELS, type ModuleKey } from "@/lib/constants";
import type { ModuleView } from "@/server/services/modules";
import type { RevisionDoc } from "@/server/models";

const DECISION: Record<string, string> = { approved: "approved", changes_requested: "returned for changes", rejected: "rejected" };

export function ModuleChrome({
  view,
  description,
  revisions,
  children,
  audience,
  eyebrow,
}: {
  view: ModuleView;
  description?: React.ReactNode;
  revisions: Pick<RevisionDoc, "revision" | "action" | "actorName" | "actorRole" | "reason" | "createdAt">[];
  children: React.ReactNode;
  audience: "exhibitor" | "admin";
  eyebrow?: React.ReactNode;
}) {
  const label = MODULE_LABELS[view.module as ModuleKey];
  const openFlags = view.flags.filter((f) => !f.acknowledged);
  return (
    <>
      <PageHeader
        eyebrow={eyebrow}
        title={label}
        description={description}
        actions={
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <StatusBadge status={view.status} applicability={view.applicability} overdue={view.overdue} locked={view.lock.locked} awaitingApproval={view.status === "submitted" && view.requiresApproval} />
            {view.lock.deadline ? <span className="text-xs text-steel">Deadline {formatIST(view.lock.deadline)}</span> : null}
            {view.lock.unlockExpiresAt ? <span className="text-xs font-semibold text-warn">Reopened until {formatIST(view.lock.unlockExpiresAt)}</span> : null}
          </div>
        }
      />

      {view.applicability === "needs_stall" ? (
        <Alert tone="warn" title="Stall details required" className="mb-6">
          {audience === "exhibitor" ? (
            <Link href="/portal/stall" className="font-semibold underline">
              Add Stall Details
            </Link>
          ) : (
            "Add the stall details on the exhibitor page first."
          )}
        </Alert>
      ) : null}
      {view.applicability === "not_applicable" ? <Alert tone="info" title="Not applicable to the current stall scheme." className="mb-6" /> : null}

      {view.review && view.status !== "submitted" ? (
        <Alert tone={view.review.decision === "approved" ? "ok" : view.review.decision === "rejected" ? "bad" : "warn"} className="mb-6" title={`Revision ${view.review.revision} ${DECISION[view.review.decision] ?? view.review.decision} · ${formatIST(view.review.at)}`}>
          {view.review.reason ? <p>{view.review.reason}</p> : null}
        </Alert>
      ) : null}
      {view.status === "submitted" && view.requiresApproval ? <Alert tone="info" className="mb-6" title={`Revision ${view.revision} is awaiting approval.`} /> : null}
      {view.hasUnsubmittedChanges ? (
        <Alert tone={audience === "exhibitor" ? "warn" : "info"} className="mb-6" title={audience === "exhibitor" ? "You have unsubmitted changes." : "The exhibitor has unsubmitted draft changes. The last submitted revision is shown below."} />
      ) : null}
      {openFlags.length ? (
        <Alert tone="warn" className="mb-6" title="Needs Attention">
          <ul className="list-disc pl-5">
            {openFlags.map((f, i) => (
              <li key={i}>{f.message}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      {view.applicability === "applicable" ? children : null}

      {revisions.length ? (
        <Card className="mt-10">
          <CardHeader title="Revision History" />
          <CardBody className="p-0">
            <Table>
              <thead>
                <tr>
                  <Th>Revision</Th>
                  <Th>Date</Th>
                  <Th>Action</Th>
                  <Th>By</Th>
                  <Th>Reason</Th>
                </tr>
              </thead>
              <tbody>
                {revisions.map((r) => (
                  <tr key={r.revision}>
                    <Td className="tabular font-semibold">{r.revision}</Td>
                    <Td className="whitespace-nowrap">{formatIST(r.createdAt)}</Td>
                    <Td>{r.action === "admin_edit" ? "Updated by Organizer" : r.action === "not_required" ? "Not Required" : "Submitted"}</Td>
                    <Td>{r.actorName}</Td>
                    <Td>{r.reason || "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
