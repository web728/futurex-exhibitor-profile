import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, Clock3, History } from "lucide-react";
import { Alert, Badge, Card, CardBody, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui";
import { StatusBadge } from "@/components/status-badge";
import { formatMoney, snapshotCurrency } from "@/lib/currency";
import { formatIST } from "@/lib/dates";
import { MODULE_LABELS, type ModuleKey } from "@/lib/constants";
import type { ModuleView } from "@/server/services/modules";
import type { RevisionDoc } from "@/server/models";

const DECISION: Record<string, string> = { approved: "approved", changes_requested: "returned for changes", rejected: "rejected" };

interface ModuleChromeProps {
  view: ModuleView;
  description?: ReactNode;
  revisions: Pick<RevisionDoc, "revision" | "action" | "actorName" | "actorRole" | "reason" | "createdAt">[];
  children: ReactNode;
  audience: "exhibitor" | "admin";
  eyebrow?: ReactNode;
}

export function ModuleChrome({ view, description, revisions, children, audience, eyebrow }: ModuleChromeProps) {
  const label = MODULE_LABELS[view.module as ModuleKey];
  const openFlags = view.flags.filter((flag) => !flag.acknowledged);
  const awaitingApproval = view.status === "submitted" && view.requiresApproval;
  const exhibitor = audience === "exhibitor";
  const hasAlerts = view.applicability !== "applicable" || (view.review && view.status !== "submitted") || awaitingApproval || view.hasUnsubmittedChanges || openFlags.length > 0;

  return (
    <div className="min-w-0">
      <PageHeader eyebrow={eyebrow} title={label} description={description} actions={
        <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
          <StatusBadge status={view.status} applicability={view.applicability} overdue={view.overdue} locked={view.lock.locked} awaitingApproval={awaitingApproval} />
          {view.lock.deadline ? <span className="flex flex-wrap items-center gap-1.5 text-xs leading-relaxed text-steel"><CalendarClock className="size-3.5 shrink-0" aria-hidden="true" /> Deadline {formatIST(view.lock.deadline)}</span> : null}
          {view.lock.unlockExpiresAt ? <span className="flex flex-wrap items-center gap-1.5 text-xs font-semibold leading-relaxed text-warn"><Clock3 className="size-3.5 shrink-0" aria-hidden="true" /> Reopened until {formatIST(view.lock.unlockExpiresAt)}</span> : null}
        </div>
      } />

      {hasAlerts ? <div className="mb-5 min-w-0 space-y-2.5">
        {view.applicability === "needs_stall" ? <Alert tone="warn" title="Stall Details Required">
          {exhibitor ? <Link href="/portal/stall" className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold underline underline-offset-4">Add Stall Details <ArrowRight className="size-3.5" aria-hidden="true" /></Link> : "Add the stall details on the exhibitor page first."}
        </Alert> : null}
        {view.applicability === "not_applicable" ? <Alert tone="info" title="Not applicable to the current stall scheme." /> : null}
        {view.review && view.status !== "submitted" ? <Alert tone={view.review.decision === "approved" ? "ok" : view.review.decision === "rejected" ? "bad" : "warn"} title={`Revision ${view.review.revision} ${DECISION[view.review.decision] ?? view.review.decision} · ${formatIST(view.review.at)}`}>
          {view.review.reason ? <p className="whitespace-pre-line break-words text-sm leading-relaxed">{view.review.reason}</p> : null}
        </Alert> : null}
        {awaitingApproval ? <Alert tone="info" title={view.module === "design" ? (view.technicalVerified ? "Technical verification complete — awaiting final admin approval." : "Awaiting Technical Team verification.") : `Revision ${view.revision} is awaiting approval.`} /> : null}
        {view.hasUnsubmittedChanges ? <Alert tone={exhibitor ? "warn" : "info"} title={exhibitor ? "You have unsubmitted changes." : "The exhibitor has unsubmitted draft changes. The last submitted revision is shown below."} /> : null}
        {openFlags.length ? <Alert tone="warn" title={`Needs Attention (${openFlags.length})`}><ul className="list-disc space-y-1 pl-4 text-sm leading-relaxed">{openFlags.map((flag, index) => <li key={index} className="break-words">{flag.message}</li>)}</ul></Alert> : null}
      </div> : null}

      {typeof view.totals?.totalPaise === "number" && (view.module === "furniture" || view.module === "power") ? (
        <div className="mb-4 border border-line bg-mist p-3 text-sm">
          <p className="font-semibold">Last submitted total · Revision {view.revision}</p>
          <p className="mt-1 tabular">{formatMoney(view.totals.totalPaise, snapshotCurrency(view.totals.currency))} ({snapshotCurrency(view.totals.currency)})</p>
          <p className="mt-1 text-xs text-steel">Saved amount is unchanged. The form below uses current rates for future submissions.</p>
        </div>
      ) : null}
      {view.applicability === "applicable" ? <div className="min-w-0">{children}</div> : null}

      {revisions.length ? <Card className="mt-6 min-w-0 overflow-hidden sm:mt-8">
        <CardHeader title="Revision History" description="Record of submitted revisions and organizer updates." actions={<span className="inline-flex items-center gap-2"><History className="size-4 text-steel" aria-hidden="true" /><Badge tone="neutral">{revisions.length} {revisions.length === 1 ? "Revision" : "Revisions"}</Badge></span>} />
        <CardBody className="p-0">
          <Table className="min-w-[720px]" aria-label="Revision history">
            <thead><tr><Th className="w-24">Revision</Th><Th className="min-w-[160px]">Date (IST)</Th><Th className="min-w-[155px]">Action</Th><Th className="min-w-[130px]">By</Th><Th className="min-w-[180px]">Reason</Th></tr></thead>
            <tbody>{revisions.map((r) => <tr key={r.revision} className="transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0">
              <Td className="align-middle"><Badge tone="neutral">V{r.revision}</Badge></Td>
              <Td className="tabular whitespace-nowrap align-middle text-xs">{formatIST(r.createdAt)}</Td>
              <Td className="align-middle"><Badge tone={r.action === "admin_edit" ? "info" : "neutral"}>{r.action === "admin_edit" ? "Updated by Organizer" : r.action === "not_required" ? "Not Required" : "Submitted"}</Badge></Td>
              <Td className="break-words align-middle text-xs font-medium">{r.actorName}</Td>
              <Td className="max-w-[360px] whitespace-pre-line break-words text-xs leading-relaxed text-steel">{r.reason || "—"}</Td>
            </tr>)}</tbody>
          </Table>
        </CardBody>
      </Card> : null}
    </div>
  );
}
