
import {
  CheckCircle2,
  Clock3,
  FilePenLine,
  CircleAlert,
  XCircle,
  LockKeyhole,
  MinusCircle,
  Building2,
  RefreshCw,
  Ban,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui";

import {
  STATUS_LABELS,
  type SubmissionStatus,
} from "@/lib/constants";

type BadgeTone =
  | "neutral"
  | "ok"
  | "warn"
  | "bad"
  | "info"
  | "dark";

interface StatusConfig {
  tone: BadgeTone;
  label: string;
  icon: LucideIcon;
}

interface StatusBadgeProps {
  status: SubmissionStatus;

  applicability?:
    | "applicable"
    | "not_applicable"
    | "needs_stall";

  overdue?: boolean;
  locked?: boolean;
  awaitingApproval?: boolean;
}

// ==============================================
// PASS STATUS CONFIGURATION
// ==============================================

const PASS_STATUSES: Record<
  string,
  StatusConfig
> = {
  draft: {
    tone: "neutral",
    label: "Draft",
    icon: FilePenLine,
  },

  submitted: {
    tone: "info",
    label: "Awaiting Approval",
    icon: Clock3,
  },

  approved: {
    tone: "ok",
    label: "Approved",
    icon: CheckCircle2,
  },

  changes_requested: {
    tone: "warn",
    label: "Changes Requested",
    icon: RefreshCw,
  },

  rejected: {
    tone: "bad",
    label: "Rejected",
    icon: XCircle,
  },

  revoked: {
    tone: "bad",
    label: "Revoked",
    icon: Ban,
  },
};

// ==============================================
// SHARED STATUS INDICATOR
// ==============================================

function StatusPill({
  tone,
  label,
  icon: Icon,
}: StatusConfig) {
  return (
    <Badge tone={tone}>
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Icon
          className="size-3 shrink-0"
          aria-hidden="true"
        />

        <span className="leading-snug">
          {label}
        </span>
      </span>
    </Badge>
  );
}

// ==============================================
// SUBMISSION STATUS CONFIGURATION
// ==============================================

function getSubmissionStatus(
  status: SubmissionStatus,
  awaitingApproval: boolean,
): StatusConfig {
  const label = STATUS_LABELS[status];

  switch (status) {
    case "approved":
    case "not_required":
      return {
        tone: "ok",
        label,
        icon: CheckCircle2,
      };

    case "submitted":
      return awaitingApproval
        ? {
            tone: "info",
            label: STATUS_LABELS.pending_review,
            icon: Clock3,
          }
        : {
            tone: "ok",
            label,
            icon: CheckCircle2,
          };

    case "rejected":
      return {
        tone: "bad",
        label,
        icon: XCircle,
      };

    case "changes_requested":
      return {
        tone: "warn",
        label,
        icon: RefreshCw,
      };

    default:
      return {
        tone: "neutral",
        label,
        icon: FilePenLine,
      };
  }
}

// ==============================================
// MODULE SUBMISSION STATUS
// ==============================================

export function StatusBadge({
  status,
  applicability,
  overdue = false,
  locked = false,
  awaitingApproval = false,
}: StatusBadgeProps) {
  if (applicability === "not_applicable") {
    return (
      <StatusPill
        tone="neutral"
        label={STATUS_LABELS.not_applicable}
        icon={MinusCircle}
      />
    );
  }

  if (applicability === "needs_stall") {
    return (
      <StatusPill
        tone="neutral"
        label="Stall Details Required"
        icon={Building2}
      />
    );
  }

  const config = getSubmissionStatus(
    status,
    awaitingApproval,
  );

  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
      <StatusPill {...config} />

      {overdue ? (
        <StatusPill
          tone="bad"
          label={STATUS_LABELS.overdue}
          icon={CircleAlert}
        />
      ) : null}

      {locked && !overdue ? (
        <StatusPill
          tone="dark"
          label={STATUS_LABELS.locked}
          icon={LockKeyhole}
        />
      ) : null}
    </span>
  );
}

// ==============================================
// PASS STATUS
// ==============================================

export function PassStatusBadge({
  status,
}: {
  status: string;
}) {
  const config = Object.prototype.hasOwnProperty.call(
    PASS_STATUSES,
    status,
  )
    ? PASS_STATUSES[status]
    : {
        tone: "neutral" as const,
        label: status,
        icon: MinusCircle,
      };

  return <StatusPill {...config} />;
}
