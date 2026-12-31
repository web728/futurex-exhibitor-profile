
import type { Metadata } from "next";
import Link from "next/link";

import {
  Plus,
  ChartNoAxesColumn,
  History,
  ClipboardCheck,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { adminOverview } from "@/server/services/dashboard";

import {
  getConfig,
  getCurrentEvent,
} from "@/server/services/event";

import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  Stat,
  Table,
  Td,
  Th,
  buttonVariants,
} from "@/components/ui";

import {
  MODULE_LABELS,
  MODULE_PATHS,
} from "@/lib/constants";

import {
  formatIST,
  formatISTDate,
} from "@/lib/dates";

import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Dashboard",
};

export const dynamic = "force-dynamic";

interface AdminHomeProps {
  searchParams: Promise<
    Record<string, string | undefined>
  >;
}

const tableLinkClass = cn(
  "inline-flex min-w-7 items-center justify-end",
  "rounded-[2px] px-1 py-0.5",
  "underline decoration-ink/25 underline-offset-4",
  "transition-colors duration-150",
  "hover:bg-mist hover:decoration-current",
);

export default async function AdminHome({
  searchParams,
}: AdminHomeProps) {
  const actor = await requireAdminPage();

  // Resolve independent operations concurrently.
  const [sp, o, event, config] = await Promise.all([
    searchParams,
    adminOverview(actor),
    getCurrentEvent(),
    getConfig(actor.eventId),
  ]);

  const unsetDeadlines = Object.values(
    config.deadlines ?? {},
  ).filter((deadline) => !deadline).length;

  const pendingApprovals =
    o.awaitingApproval + o.pendingPasses;

  const isSuperAdmin =
    actor.role === "super_admin";

  return (
    <div className="min-w-0">

      {/* =================================================
          PAGE HEADER
          ================================================= */}

      <PageHeader
        eyebrow={`${event.shortName} · ${formatISTDate(
          event.startDate,
        )} – ${formatISTDate(event.endDate)}`}
        title="Dashboard"
        description="Monitor exhibitor progress, approvals and exhibition requirements."
        actions={
          <>
            <Link
              href="/admin/exhibitors/new"
              className={cn(
                buttonVariants({
                  variant: "primary",
                }),
                "flex-1 sm:flex-none",
              )}
            >
              <Plus
                className="size-4"
                aria-hidden="true"
              />

              Add Exhibitors
            </Link>

            <Link
              href="/admin/reports"
              className={cn(
                buttonVariants({
                  variant: "outline",
                }),
                "flex-1 sm:flex-none",
              )}
            >
              <ChartNoAxesColumn
                className="size-4"
                aria-hidden="true"
              />

              Reports
            </Link>
          </>
        }
      />

      <div className="min-w-0 space-y-5 sm:space-y-6">

        {/* ===============================================
            SYSTEM ALERTS
            =============================================== */}

        {sp.denied || unsetDeadlines ? (
          <div className="space-y-3">
            {sp.denied ? (
              <Alert tone="bad">
                That page is restricted to the super admin.
              </Alert>
            ) : null}

            {unsetDeadlines ? (
              <Alert
                tone="info"
                title={`${unsetDeadlines} form deadline${
                  unsetDeadlines === 1 ? "" : "s"
                } not published`}
              >
                Forms without a deadline never lock.{" "}

                {isSuperAdmin ? (
                  <Link
                    href="/admin/settings#deadlines"
                    className={cn(
                      "font-semibold underline",
                      "underline-offset-4",
                      "transition-colors duration-150",
                      "hover:text-info",
                    )}
                  >
                    Set 2027 deadlines
                  </Link>
                ) : (
                  "The super admin can set them in Settings."
                )}
              </Alert>
            ) : null}
          </div>
        ) : null}

        {/* ===============================================
            DASHBOARD STATISTICS
            =============================================== */}

        <section
          aria-label="Exhibitor overview"
          className={cn(
            "grid min-w-0 grid-cols-2",
            "gap-3 sm:gap-4",
            "xl:grid-cols-4",
          )}
        >
          <Stat
            label="Active Exhibitors"
            value={o.exhibitors}
            hint={`${o.active} signed up · ${o.invited} invited`}
          />

          <Stat
            label="Forms Complete"
            value={o.complete}
            tone="ok"
            hint={`${o.allCleared} exhibitors fully cleared`}
          />

          <Stat
            label="Awaiting Approval"
            value={pendingApprovals}
            tone={
              pendingApprovals
                ? "warn"
                : "default"
            }
            hint={`${o.awaitingApproval} forms · ${o.pendingPasses} passes`}
          />

          <Stat
            label="With Overdue Forms"
            value={o.overdueCompanies}
            tone={
              o.overdueCompanies
                ? "bad"
                : "default"
            }
            hint={`${o.flagged} flagged for review`}
          />
        </section>

        {/* ===============================================
            FORMS BY STATUS
            =============================================== */}

        <Card className="min-w-0">
          <CardHeader
            title="Forms by Status"
            description="Submission progress across applicable exhibitors."
          />

          <CardBody className="p-0 sm:p-0">
            <Table
              aria-label="Exhibitor forms by status"
              className="min-w-[820px]"
            >
              <thead>
                <tr>
                  <Th className="min-w-[180px]">
                    Form
                  </Th>

                  <Th className="whitespace-nowrap text-right">
                    Applicable
                  </Th>

                  <Th className="whitespace-nowrap text-right">
                    Done
                  </Th>

                  <Th className="whitespace-nowrap text-right">
                    Pending
                  </Th>

                  <Th className="whitespace-nowrap text-right">
                    Awaiting Approval
                  </Th>

                  <Th className="whitespace-nowrap text-right">
                    Overdue
                  </Th>

                  <Th className="min-w-[160px] whitespace-nowrap">
                    Deadline
                  </Th>
                </tr>
              </thead>

              <tbody>
                {o.perModule.map((m) => {
                  const deadline =
                    config.deadlines?.[m.module];

                  return (
                    <tr
                      key={m.module}
                      className={cn(
                        "transition-colors duration-150",
                        "hover:bg-mist/50",
                        "[&:last-child>td]:border-b-0",
                      )}
                    >
                      {/* Form name */}
                      <Td className="align-middle font-semibold">
                        {MODULE_LABELS[m.module]}
                      </Td>

                      {/* Applicable */}
                      <Td className="tabular text-right align-middle">
                        {m.applicable}
                      </Td>

                      {/* Completed */}
                      <Td
                        className={cn(
                          "tabular text-right align-middle",
                          m.done > 0 &&
                            "font-medium text-ok",
                        )}
                      >
                        {m.done}
                      </Td>

                      {/* Pending */}
                      <Td className="tabular text-right align-middle">
                        <Link
                          href={`/admin/exhibitors?module=${m.module}&state=pending`}
                          className={tableLinkClass}
                          aria-label={`${m.pending} pending ${MODULE_LABELS[m.module]} forms`}
                        >
                          {m.pending}
                        </Link>
                      </Td>

                      {/* Awaiting approval */}
                      <Td
                        className={cn(
                          "tabular text-right align-middle",
                          m.awaiting > 0 &&
                            "font-semibold text-warn",
                        )}
                      >
                        <Link
                          href={`/admin/exhibitors?module=${m.module}&state=awaiting_approval`}
                          className={tableLinkClass}
                          aria-label={`${m.awaiting} ${MODULE_LABELS[m.module]} forms awaiting approval`}
                        >
                          {m.awaiting}
                        </Link>
                      </Td>

                      {/* Overdue */}
                      <Td
                        className={cn(
                          "tabular text-right align-middle",
                          m.overdue > 0 &&
                            "font-bold text-bad",
                        )}
                      >
                        <Link
                          href={`/admin/exhibitors?module=${m.module}&state=overdue`}
                          className={tableLinkClass}
                          aria-label={`${m.overdue} overdue ${MODULE_LABELS[m.module]} forms`}
                        >
                          {m.overdue}
                        </Link>
                      </Td>

                      {/* Deadline */}
                      <Td className="whitespace-nowrap align-middle text-xs">
                        {deadline ? (
                          <span className="font-medium text-ink-2">
                            {formatIST(deadline)}
                          </span>
                        ) : (
                          <span className="text-steel">
                            Not Set
                          </span>
                        )}
                      </Td>
                    </tr>
                  );
                })}

                {!o.perModule.length ? (
                  <tr>
                    <Td
                      colSpan={7}
                      className="py-10 text-center text-steel"
                    >
                      No form status information available.
                    </Td>
                  </tr>
                ) : null}
              </tbody>
            </Table>
          </CardBody>
        </Card>

        {/* ===============================================
            RECENT ACTIVITY
            =============================================== */}

        <section
          aria-label="Recent activity"
          className={cn(
            "grid min-w-0 items-start gap-5",
            "sm:gap-6 xl:grid-cols-2",
          )}
        >

          {/* ---------------------------------------------
              RECENT REVISIONS
              --------------------------------------------- */}

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2.5">
                  <History
                    className="size-[18px] shrink-0 text-steel"
                    aria-hidden="true"
                  />

                  Recent Revisions
                </span>
              }
              description="Latest updates to exhibitor submissions."
            />

            <CardBody className="p-0 sm:p-0">
              {o.recentRevisions.length ? (
                <ul className="divide-y divide-line">
                  {o.recentRevisions.map((r) => {
                    const moduleLabel = r.module
                      ? MODULE_LABELS[
                          r.module as keyof typeof MODULE_LABELS
                        ]
                      : r.passType;

                    const modulePath =
                      MODULE_PATHS[
                        r.module as keyof typeof MODULE_PATHS
                      ] ?? "";

                    return (
                      <li
                        key={r._id.toString()}
                        className={cn(
                          "min-w-0 px-4 py-3.5",
                          "sm:px-5",
                          "transition-colors duration-150",
                          "hover:bg-mist/40",
                        )}
                      >
                        <div className="flex min-w-0 flex-col gap-1.5">
                          <Link
                            href={r.subjectType === "pass" ? `/admin/passes/${r.subjectId}#revision-${r.revision}` : `/admin/exhibitors/${r.companyId}/${modulePath}#revision-${r.revision}`}
                            className={cn(
                              "w-fit max-w-full break-words",
                              "text-sm font-semibold",
                              "leading-snug text-ink",
                              "underline decoration-ink/25",
                              "underline-offset-4",
                              "transition-colors duration-150",
                              "hover:decoration-current",
                            )}
                          >
                            {r.companyName}
                          </Link>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-xs leading-relaxed text-ink-2">
                              {moduleLabel}
                            </span>

                            <Badge tone="neutral">
                              Rev. {r.revision}
                            </Badge>
                          </div>

                          <span className="tabular text-[11px] leading-relaxed text-steel">
                            {formatIST(r.createdAt)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="px-5 py-10 text-center">
                  <History
                    className="mx-auto mb-3 size-6 text-steel/60"
                    aria-hidden="true"
                  />

                  <p className="text-sm font-semibold text-ink">
                    No revisions yet
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-steel">
                    Recent submission updates will appear here.
                  </p>
                </div>
              )}
            </CardBody>
          </Card>

          {/* ---------------------------------------------
              RECENT DECISIONS
              --------------------------------------------- */}

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2.5">
                  <ClipboardCheck
                    className="size-[18px] shrink-0 text-steel"
                    aria-hidden="true"
                  />

                  Recent Decisions
                </span>
              }
              description="Latest approval and review activity."
            />

            <CardBody className="p-0 sm:p-0">
              {o.recentApprovals.length ? (
                <ul className="divide-y divide-line">
                  {o.recentApprovals.map((a) => {
                    const moduleLabel = a.module
                      ? MODULE_LABELS[
                          a.module as keyof typeof MODULE_LABELS
                        ]
                      : a.passType;

                    const decisionLabel =
                      a.decision.replace(/_/g, " ");

                    const decisionTone =
                      a.decision === "approved"
                        ? "ok"
                        : a.decision === "rejected"
                          ? "bad"
                          : a.decision === "changes_requested"
                            ? "warn"
                            : "neutral";

                    return (
                      <li
                        key={a._id.toString()}
                        className={cn(
                          "min-w-0 px-4 py-3.5",
                          "sm:px-5",
                          "transition-colors duration-150",
                          "hover:bg-mist/40",
                        )}
                      >
                        <div className="flex min-w-0 flex-col gap-1.5">
                          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                            <span className="min-w-0 break-words text-sm font-semibold leading-snug text-ink">
                              {a.companyName}
                            </span>

                            <Badge
                              tone={decisionTone}
                              className="capitalize"
                            >
                              {decisionLabel}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed text-ink-2">
                            <span>{moduleLabel}</span>

                            <span
                              className="text-line"
                              aria-hidden="true"
                            >
                              ·
                            </span>

                            <span>
                              Rev. {a.revision}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-relaxed text-steel">
                            <span className="break-words">
                              By {a.actorName}
                            </span>

                            <span aria-hidden="true">
                              ·
                            </span>

                            <span className="tabular">
                              {formatIST(a.createdAt)}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="px-5 py-10 text-center">
                  <ClipboardCheck
                    className="mx-auto mb-3 size-6 text-steel/60"
                    aria-hidden="true"
                  />

                  <p className="text-sm font-semibold text-ink">
                    No decisions yet
                  </p>

                  <p className="mt-1 text-xs leading-relaxed text-steel">
                    Approval and review decisions will appear here.
                  </p>
                </div>
              )}
            </CardBody>
          </Card>
        </section>
      </div>
    </div>
  );
}
