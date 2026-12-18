
import type { Metadata } from "next";
import Link from "next/link";

import {
  ClipboardList,
  ClipboardCheck,
  IdCard,
  ArrowUpRight,
  Clock3,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { approvalQueue } from "@/server/services/dashboard";

import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  Stat,
  Table,
  Td,
  Th,
} from "@/components/ui";

import {
  MODULE_LABELS,
  MODULE_PATHS,
  PASS_TYPE_LABELS,
} from "@/lib/constants";

import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Approvals",
};

export const dynamic = "force-dynamic";

const queueLinkClass = cn(
  "inline-flex max-w-full items-center gap-1.5",
  "font-semibold leading-relaxed text-ink",
  "underline decoration-ink/25 underline-offset-4",
  "transition-colors duration-150",
  "hover:decoration-current",
);

const queueRowClass = cn(
  "transition-colors duration-150",
  "hover:bg-mist/40",
  "[&:last-child>td]:border-b-0",
);

interface QueueEmptyProps {
  title: string;
  description: string;
}

function QueueEmpty({
  title,
  description,
}: QueueEmptyProps) {
  return (
    <div className="px-5 py-10 text-center sm:py-12">
      <div
        className={cn(
          "mx-auto mb-3.5 flex size-11",
          "items-center justify-center",
          "rounded-[3px] border border-ok/20",
          "bg-ok-soft text-ok",
        )}
      >
        <ClipboardCheck
          className="size-5"
          aria-hidden="true"
        />
      </div>

      <p className="text-sm font-bold leading-snug text-ink">
        {title}
      </p>

      <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-steel">
        {description}
      </p>
    </div>
  );
}

export default async function ApprovalsPage() {
  const actor = await requireAdminPage();

  // Fetch the existing approval queue only once.
  const q = await approvalQueue(actor);

  const pendingForms = q.modules.length;

  const pendingPasses = q.passes.length;

  const totalPending =
    pendingForms + pendingPasses;

  return (
    <div className="min-w-0">

      {/* ===============================================
          PAGE HEADER
          =============================================== */}

      <PageHeader
        title="Approvals"
        description="Review submitted exhibition forms and passes. Oldest submissions are displayed first."
        actions={
          <div
            className={cn(
              "inline-flex items-center gap-2",
              "rounded-[3px] border border-line",
              "bg-white px-3 py-2.5",
              "text-xs font-medium text-steel",
            )}
          >
            <Clock3
              className="size-3.5 shrink-0"
              aria-hidden="true"
            />

            Oldest First
          </div>
        }
      />

      <div className="space-y-5 sm:space-y-6">

        {/* =============================================
            APPROVAL OVERVIEW
            ============================================= */}

        <section
          aria-label="Approval queue overview"
          className={cn(
            "grid min-w-0 grid-cols-1 gap-3",
            "min-[400px]:grid-cols-2",
            "lg:grid-cols-3 lg:gap-4",
          )}
        >
          <Stat
            label="Total Pending"
            value={totalPending}
            tone={
              totalPending
                ? "warn"
                : "ok"
            }
            hint="Items currently in this queue"
          />

          <Stat
            label="Pending Forms"
            value={pendingForms}
            tone={
              pendingForms
                ? "warn"
                : "ok"
            }
            hint="Exhibitor submissions"
          />

          <Stat
            label="Pending Passes"
            value={pendingPasses}
            tone={
              pendingPasses
                ? "warn"
                : "ok"
            }
            hint="Pass applications"
          />
        </section>

        {/* =============================================
            FORMS AWAITING APPROVAL
            ============================================= */}

        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2.5">
                <ClipboardList
                  className="size-[18px] shrink-0 text-steel"
                  aria-hidden="true"
                />

                Forms Awaiting Approval
              </span>
            }
            description="Stall designs and stall possession authorizations."
            actions={
              <Badge
                tone={
                  pendingForms
                    ? "warn"
                    : "ok"
                }
              >
                {pendingForms
                  ? `${pendingForms} pending`
                  : "Queue clear"}
              </Badge>
            }
          />

          <CardBody className="p-0 sm:p-0">
            {pendingForms ? (
              <Table
                aria-label="Forms awaiting approval"
                className="min-w-[740px]"
              >
                <thead>
                  <tr>
                    <Th className="min-w-[180px]">
                      Exhibitor
                    </Th>

                    <Th className="min-w-[150px]">
                      Form
                    </Th>

                    <Th className="w-[100px] text-center">
                      Revision
                    </Th>

                    <Th className="min-w-[170px] whitespace-nowrap">
                      Submitted
                    </Th>

                    <Th className="min-w-[120px]">
                      Flags
                    </Th>
                  </tr>
                </thead>

                <tbody>
                  {q.modules.map((m) => (
                    <tr
                      key={m.id}
                      className={queueRowClass}
                    >

                      {/* Exhibitor */}
                      <Td className="align-middle">
                        <Link
                          href={`/admin/exhibitors/${m.companyId}/${MODULE_PATHS[m.module]}`}
                          className={queueLinkClass}
                        >
                          <span className="min-w-0 break-words">
                            {m.companyName}
                          </span>

                          <ArrowUpRight
                            className="size-3.5 shrink-0 text-steel"
                            aria-hidden="true"
                          />
                        </Link>
                      </Td>

                      {/* Module */}
                      <Td className="align-middle">
                        <span className="text-sm leading-relaxed text-ink-2">
                          {MODULE_LABELS[m.module]}
                        </span>
                        {m.module === "design" && <div className="mt-1"><Badge tone={m.technicalVerified ? "ok" : "warn"}>{m.technicalVerified ? "Technical verified" : "Technical pending — admin can approve"}</Badge></div>}
                      </Td>

                      {/* Revision */}
                      <Td className="text-center align-middle">
                        <Badge
                          tone="neutral"
                          className="tabular"
                        >
                          Rev. {m.revision}
                        </Badge>
                      </Td>

                      {/* Submitted date */}
                      <Td className="align-middle">
                        <span className="tabular whitespace-nowrap text-xs leading-relaxed text-steel">
                          {formatIST(
                            m.submittedAt,
                          )}
                        </span>
                      </Td>

                      {/* Flags */}
                      <Td className="align-middle">
                        {m.flags ? (
                          <Badge
                            tone="warn"
                            className="max-w-[220px] whitespace-normal break-words leading-relaxed"
                          >
                            {m.flags}
                          </Badge>
                        ) : (
                          <span className="text-sm text-steel">
                            —
                          </span>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <QueueEmpty
                title="No forms awaiting approval"
                description="Submitted forms requiring organizer approval will appear here."
              />
            )}
          </CardBody>
        </Card>

        {/* =============================================
            PASSES AWAITING APPROVAL
            ============================================= */}

        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-2.5">
                <IdCard
                  className="size-[18px] shrink-0 text-steel"
                  aria-hidden="true"
                />

                Passes Awaiting Approval
              </span>
            }
            description="Review pass applications submitted by exhibitors."
            actions={
              <Badge
                tone={
                  pendingPasses
                    ? "warn"
                    : "ok"
                }
              >
                {pendingPasses
                  ? `${pendingPasses} pending`
                  : "Queue clear"}
              </Badge>
            }
          />

          <CardBody className="p-0 sm:p-0">
            {pendingPasses ? (
              <Table
                aria-label="Passes awaiting approval"
                className="min-w-[820px]"
              >
                <thead>
                  <tr>
                    <Th className="min-w-[130px]">
                      Pass
                    </Th>

                    <Th className="min-w-[130px]">
                      Type
                    </Th>

                    <Th className="min-w-[180px]">
                      Exhibitor
                    </Th>

                    <Th className="w-[90px] text-center">
                      Version
                    </Th>

                    <Th className="min-w-[170px] whitespace-nowrap">
                      Submitted
                    </Th>

                    <Th className="min-w-[120px]">
                      Warnings
                    </Th>
                  </tr>
                </thead>

                <tbody>
                  {q.passes.map((p) => (
                    <tr
                      key={p.id}
                      className={queueRowClass}
                    >

                      {/* Pass number */}
                      <Td className="align-middle">
                        <Link
                          href={`/admin/passes/${p.id}`}
                          className={cn(
                            queueLinkClass,
                            "tabular",
                          )}
                        >
                          <span className="min-w-0 break-words">
                            {p.passNumber}
                          </span>

                          <ArrowUpRight
                            className="size-3.5 shrink-0 text-steel"
                            aria-hidden="true"
                          />
                        </Link>
                      </Td>

                      {/* Pass type */}
                      <Td className="align-middle">
                        <span className="text-sm leading-relaxed text-ink-2">
                          {PASS_TYPE_LABELS[p.type]}
                        </span>
                      </Td>

                      {/* Exhibitor */}
                      <Td className="align-middle">
                        <span className="break-words font-medium leading-relaxed">
                          {p.companyName}
                        </span>
                      </Td>

                      {/* Pass version */}
                      <Td className="text-center align-middle">
                        <Badge
                          tone="neutral"
                          className="tabular"
                        >
                          V{p.version}
                        </Badge>
                      </Td>

                      {/* Submission date */}
                      <Td className="align-middle">
                        <span className="tabular whitespace-nowrap text-xs leading-relaxed text-steel">
                          {formatIST(
                            p.submittedAt,
                          )}
                        </span>
                      </Td>

                      {/* Pass warnings */}
                      <Td className="align-middle">
                        {p.warnings ? (
                          <Badge
                            tone="warn"
                            className="max-w-[220px] whitespace-normal break-words leading-relaxed"
                          >
                            {p.warnings}
                          </Badge>
                        ) : (
                          <span className="text-sm text-steel">
                            —
                          </span>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <QueueEmpty
                title="No passes awaiting approval"
                description="New pass applications requiring approval will appear here."
              />
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
