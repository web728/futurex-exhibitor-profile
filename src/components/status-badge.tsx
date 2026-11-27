import { Badge } from "@/components/ui";
import { STATUS_LABELS, type SubmissionStatus } from "@/lib/constants";

export function StatusBadge({
  status,
  applicability,
  overdue,
  locked,
  awaitingApproval,
}: {
  status: SubmissionStatus;
  applicability?: "applicable" | "not_applicable" | "needs_stall";
  overdue?: boolean;
  locked?: boolean;
  awaitingApproval?: boolean;
}) {
  if (applicability === "not_applicable") return <Badge tone="neutral">{STATUS_LABELS.not_applicable}</Badge>;
  if (applicability === "needs_stall") return <Badge tone="neutral">Stall Details Required</Badge>;
  const tone =
    status === "approved" || status === "not_required"
      ? "ok"
      : status === "submitted"
        ? awaitingApproval
          ? "info"
          : "ok"
        : status === "rejected"
          ? "bad"
          : status === "changes_requested"
            ? "warn"
            : "neutral";
  const label = status === "submitted" && awaitingApproval ? STATUS_LABELS.pending_review : STATUS_LABELS[status];
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Badge tone={tone}>{label}</Badge>
      {overdue ? <Badge tone="bad">{STATUS_LABELS.overdue}</Badge> : null}
      {locked && !overdue ? <Badge tone="dark">{STATUS_LABELS.locked}</Badge> : null}
    </span>
  );
}

export function PassStatusBadge({ status }: { status: string }) {
  const tone = status === "approved" ? "ok" : status === "submitted" ? "info" : status === "revoked" || status === "rejected" ? "bad" : status === "changes_requested" ? "warn" : "neutral";
  const label = { draft: "Draft", submitted: "Awaiting Approval", approved: "Approved", changes_requested: "Changes Requested", rejected: "Rejected", revoked: "Revoked" }[status] ?? status;
  return <Badge tone={tone}>{label}</Badge>;
}
