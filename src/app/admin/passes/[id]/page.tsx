
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Types } from "mongoose";

import {
  ArrowLeft,
  Download,
  ClipboardCheck,
  History,
  Ban,
  Package,
  Truck,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { getPass, submittedExitWarnings } from "@/server/services/passes";

import {
  Approval,
  Company,
  Revision,
} from "@/server/models";

import { AppError } from "@/server/errors";

import {
  reviewPassAction,
  revokePassAction,
} from "@/app/actions/admin";

import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { PassStatusBadge } from "@/components/status-badge";

import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  KeyValue,
  PageHeader,
  Select,
  Table,
  Td,
  Textarea,
  Th,
  buttonVariants,
} from "@/components/ui";

import { PASS_TYPE_LABELS } from "@/lib/constants";
import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

import type { PassDraft } from "@/lib/schemas";

export const metadata: Metadata = {
  title: "Pass",
};

export const dynamic = "force-dynamic";

interface AdminPassPageProps {
  params: Promise<{
    id: string;
  }>;
}

const actionClass = cn(
  "h-auto min-h-10 w-full",
  "whitespace-normal px-3 py-2.5",
  "leading-snug",
);

const rowClass =
  "transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0";

function decisionTone(decision: string) {
  switch (decision) {
    case "approved":
      return "ok" as const;

    case "rejected":
      return "bad" as const;

    case "changes_requested":
      return "warn" as const;

    case "revoked":
      return "bad" as const;

    default:
      return "neutral" as const;
  }
}

export default async function AdminPassPage({
  params,
}: AdminPassPageProps) {
  const actor = await requireAdminPage();
  const { id } = await params;

  if (!Types.ObjectId.isValid(id)) {
    notFound();
  }

  let pass;

  try {
    pass = await getPass(actor, id);
  } catch (error) {
    if (error instanceof AppError) {
      notFound();
    }

    throw error;
  }

  // Fetch only the fields needed by this page.
  // Independent database queries execute concurrently.
  const [company, history, versions, warnings] =
    await Promise.all([
      Company.findById(pass.companyId, {
        legalName: 1,
        displayName: 1,
      }).lean(),

      Approval.find({
        subjectType: "pass",
        subjectId: pass._id,
      })
        .select(
          "_id revision decision actorName createdAt reason",
        )
        .sort({ createdAt: -1 })
        .lean(),

      Revision.find({
        subjectType: "pass",
        subjectId: pass._id,
      })
        .select(
          "_id revision createdAt actorName",
        )
        .sort({ revision: -1 })
        .lean(),

      pass.type === "exit" && pass.status === "submitted"
        ? submittedExitWarnings(pass)
        : Promise.resolve(pass.warnings ?? []),
    ]);

  const data = (
    pass.submitted ?? pass.draft
  ) as PassDraft;

  const items = data?.items ?? [];

  const passId = pass._id.toString();

  const isApproved =
    pass.status === "approved";

  const isSubmitted =
    pass.status === "submitted";

  const companyName =
    company?.displayName ||
    company?.legalName ||
    "Exhibitor";

  return (
    <div className="min-w-0">

      {/* =========================================
          PAGE HEADER
          ========================================= */}

      <PageHeader
        eyebrow={
          <Link
            href={`/admin/exhibitors/${pass.companyId}`}
            className={cn(
              "break-words underline",
              "decoration-ink/30 underline-offset-4",
              "transition-colors duration-150",
              "hover:text-ink",
            )}
          >
            {companyName}
          </Link>
        }
        title={pass.passNumber}
        description={
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-ink-2">
              {PASS_TYPE_LABELS[pass.type]}
            </span>

            <span aria-hidden="true">·</span>

            <span>
              Version {pass.version}
            </span>

            {pass.submittedAt ? (
              <>
                <span aria-hidden="true">·</span>

                <span className="tabular">
                  Submitted{" "}
                  {formatIST(pass.submittedAt)}
                </span>
              </>
            ) : null}
          </div>
        }
        actions={
          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
            <PassStatusBadge status={pass.status} />

            {isApproved ? (
              <a
                href={`/api/passes/${passId}/pdf`}
                className={cn(
                  buttonVariants({
                    variant: "dark",
                    size: "sm",
                  }),
                  "h-auto min-h-9",
                  "whitespace-normal py-2",
                  "leading-snug",
                )}
              >
                <Download
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />

                Download PDF
              </a>
            ) : null}

            <Link
              href="/admin/passes"
              className={cn(
                buttonVariants({
                  variant: "outline",
                  size: "sm",
                }),
                "h-auto min-h-9 py-2",
              )}
            >
              <ArrowLeft
                className="size-4 shrink-0"
                aria-hidden="true"
              />

              All Passes
            </Link>
          </div>
        }
      />

      <div className="space-y-5 sm:space-y-6">

        {/* =======================================
            PASS ALERTS
            ======================================= */}

        {pass.status === "draft" ? (
          <Alert
            tone="info"
            title="Draft Pass"
          >
            The exhibitor has not submitted this
            pass yet.
          </Alert>
        ) : null}

        {warnings.length ? (
          <Alert
            tone="warn"
            title="Differences from Material Entry Pass"
          >
            <ul className="mt-2 space-y-2.5">
              {warnings.map((warning, index) => (
                <li
                  key={index}
                  className="min-w-0 rounded-[3px] border border-hazard/20 bg-white/50 px-3 py-2.5"
                >
                  <p className="break-words text-sm font-semibold capitalize leading-snug">
                    {warning.kind.replace(/_/g, " ")}
                  </p>

                  <p className="mt-1 break-words text-xs leading-relaxed">
                    {warning.description}
                  </p>

                  {warning.entryQty !== undefined ||
                  warning.exitQty !== undefined ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {warning.entryQty !== undefined ? (
                        <Badge
                          tone="neutral"
                          className="tabular"
                        >
                          Entry: {warning.entryQty}
                        </Badge>
                      ) : null}

                      {warning.exitQty !== undefined ? (
                        <Badge
                          tone="warn"
                          className="tabular"
                        >
                          Exit: {warning.exitQty}
                        </Badge>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {/* =======================================
            MAIN PASS LAYOUT
            ======================================= */}

        <div
          className={cn(
            "grid min-w-0 items-start gap-5",
            "sm:gap-6",
            "2xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]",
          )}
        >
          {/* =====================================
              MATERIAL ITEMS AND PASS DETAILS
              ===================================== */}

          <div className="min-w-0 space-y-5 sm:space-y-6">
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2.5">
                    <Package
                      className="size-[18px] shrink-0 text-steel"
                      aria-hidden="true"
                    />

                    Material Items
                  </span>
                }
                description={`Items recorded in version ${
                  pass.version || "draft"
                }.`}
                actions={
                  <Badge tone="neutral">
                    {items.length}{" "}
                    {items.length === 1
                      ? "item"
                      : "items"}
                  </Badge>
                }
              />

              <CardBody className="p-0 sm:p-0">
                {items.length ? (
                  <Table
                    aria-label="Pass material items"
                    className="min-w-[650px]"
                  >
                    <thead>
                      <tr>
                        <Th className="w-12 text-center">
                          #
                        </Th>

                        <Th className="min-w-[170px]">
                          Description
                        </Th>

                        <Th className="w-20 text-right">
                          Qty
                        </Th>

                        <Th className="min-w-[70px]">
                          Unit
                        </Th>

                        <Th className="min-w-[110px]">
                          Serial
                        </Th>

                        <Th className="min-w-[130px]">
                          Remarks
                        </Th>
                      </tr>
                    </thead>

                    <tbody>
                      {items.map((item, index) => (
                        <tr
                          key={index}
                          className={rowClass}
                        >
                          <Td className="text-center align-middle">
                            <span className="tabular text-xs text-steel">
                              {index + 1}
                            </span>
                          </Td>

                          <Td className="max-w-[280px] align-middle">
                            <span className="break-words font-semibold leading-relaxed">
                              {item.description}
                            </span>
                          </Td>

                          <Td className="tabular text-right align-middle font-semibold">
                            {item.qty}
                          </Td>

                          <Td className="align-middle">
                            <span className="text-xs text-ink-2">
                              {item.unit}
                            </span>
                          </Td>

                          <Td className="max-w-[180px] align-middle">
                            <span className="break-all font-mono text-xs leading-relaxed">
                              {item.serial || "—"}
                            </span>
                          </Td>

                          <Td className="max-w-[220px] align-middle">
                            <span className="break-words text-xs leading-relaxed text-steel">
                              {item.remarks || "—"}
                            </span>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                ) : (
                  <div className="p-4 sm:p-5">
                    <EmptyState title="No material items">
                      No items have been recorded
                      in this pass version.
                    </EmptyState>
                  </div>
                )}
              </CardBody>
            </Card>

            {/* ===================================
                ADDITIONAL PASS INFORMATION
                =================================== */}

            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2.5">
                    <Truck
                      className="size-[18px] shrink-0 text-steel"
                      aria-hidden="true"
                    />

                    Pass Information
                  </span>
                }
                description="Reason, transport details and approval information."
              />

              <CardBody>
                <KeyValue
                  className="gap-y-3 sm:gap-y-4"
                  items={[
                    [
                      "Reason",
                      data?.reason || "—",
                    ],
                    [
                      "Vehicle Number",
                      data?.vehicleNumber || "—",
                    ],
                    [
                      "Driver",
                      [
                        data?.driverName,
                        data?.driverPhone,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—",
                    ],
                    [
                      "Approved",
                      pass.approvedAt ? (
                        <div className="space-y-1.5">
                          <Badge tone="ok">
                            Approved
                          </Badge>

                          <p className="break-words text-xs leading-relaxed text-steel">
                            {formatIST(pass.approvedAt)}
                            {" · "}
                            {pass.approvedByName}
                            {" · Version "}
                            {pass.approvedVersion}
                          </p>
                        </div>
                      ) : (
                        "—"
                      ),
                    ],
                  ]}
                />
              </CardBody>
            </Card>
          </div>

          {/* =====================================
              REVIEW AND MANAGEMENT
              ===================================== */}

          <div className="min-w-0 space-y-5 sm:space-y-6">

            {/* Review submitted pass */}
            {isSubmitted ? (
              <Card className="border-t-4 border-t-hazard">
                <CardHeader
                  title={
                    <span className="flex items-center gap-2.5">
                      <ClipboardCheck
                        className="size-[18px] shrink-0 text-steel"
                        aria-hidden="true"
                      />

                      Review Version {pass.version}
                    </span>
                  }
                  description="Review the submitted pass and record your decision."
                />

                <CardBody>
                  <ActionForm
                    action={reviewPassAction.bind(
                      null,
                      passId,
                      pass.version,
                    )}
                    className="space-y-4"
                  >
                    <Field
                      label="Decision"
                      htmlFor="decision"
                      required
                    >
                      <Select
                        id="decision"
                        name="decision"
                        defaultValue=""
                        required
                      >
                        <option value="" disabled>
                          Choose a decision
                        </option>

                        <option value="approved">
                          Approve and Issue
                        </option>

                        <option value="changes_requested">
                          Request Changes
                        </option>

                        <option value="rejected">
                          Reject
                        </option>
                      </Select>
                    </Field>

                    <Field
                      label="Reason / Note"
                      htmlFor="reason"
                    >
                      <Textarea
                        id="reason"
                        name="reason"
                        rows={3}
                        placeholder="Enter review comments..."
                        className="min-h-28"
                      />
                    </Field>

                    <div className="border-t border-line pt-4">
                      <SubmitButton
                        variant="dark"
                        className={actionClass}
                      >
                        <ClipboardCheck
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />

                        Record Decision
                      </SubmitButton>
                    </div>
                  </ActionForm>
                </CardBody>
              </Card>
            ) : null}

            {/* ===================================
                REVOKE APPROVED PASS
                =================================== */}

            {isApproved ? (
              <Card className="border-bad/30">
                <CardHeader
                  title={
                    <span className="flex items-center gap-2.5 text-bad">
                      <Ban
                        className="size-[18px] shrink-0"
                        aria-hidden="true"
                      />

                      Revoke Pass
                    </span>
                  }
                  description="Revoking this pass immediately invalidates its QR code."
                />

                <CardBody>
                  <ActionForm
                    action={revokePassAction.bind(
                      null,
                      passId,
                    )}
                    confirm="Revoke this pass?"
                    className="space-y-4"
                  >
                    <Field
                      label="Reason"
                      htmlFor="revoke-reason"
                      required
                    >
                      <Input
                        id="revoke-reason"
                        name="reason"
                        placeholder="Reason for revocation"
                        required
                      />
                    </Field>

                    <div className="border-t border-line pt-4">
                      <SubmitButton
                        variant="danger"
                        size="sm"
                        className={actionClass}
                      >
                        <Ban
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />

                        Revoke Pass
                      </SubmitButton>
                    </div>
                  </ActionForm>
                </CardBody>
              </Card>
            ) : null}

            {/* ===================================
                VERSION AND APPROVAL HISTORY
                =================================== */}

            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2.5">
                    <History
                      className="size-[18px] shrink-0 text-steel"
                      aria-hidden="true"
                    />

                    Pass History
                  </span>
                }
                description="Submission versions and recorded decisions."
              />

              <CardBody className="space-y-5">

                {!versions.length && !history.length ? (
                  <EmptyState title="No history yet">
                    Submission and review activity
                    will appear here.
                  </EmptyState>
                ) : null}

                {/* Submission versions */}
                {versions.length ? (
                  <section>
                    <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-steel">
                      Submission Versions
                    </h3>

                    <ul className="divide-y divide-line">
                      {versions.map((version) => (
                        <li
                          key={version._id.toString()}
                          className="relative space-y-2 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="neutral">
                              V{version.revision}
                            </Badge>

                            <span className="text-xs font-semibold">
                              Submitted
                            </span>
                          </div>

                          <p className="break-words text-xs leading-relaxed text-ink-2">
                            By {version.actorName}
                          </p>

                          <p className="tabular text-[11px] leading-relaxed text-steel">
                            {formatIST(version.createdAt)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* Approval decisions */}
                {history.length ? (
                  <section
                    className={cn(
                      versions.length > 0 &&
                        "border-t border-line pt-5",
                    )}
                  >
                    <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-steel">
                      Review Decisions
                    </h3>

                    <ul className="divide-y divide-line">
                      {history.map((decision) => (
                        <li
                          key={decision._id.toString()}
                          className="min-w-0 space-y-2 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="neutral">
                              V{decision.revision}
                            </Badge>

                            <Badge
                              tone={decisionTone(
                                decision.decision,
                              )}
                              className="whitespace-normal capitalize leading-snug"
                            >
                              {decision.decision.replace(
                                /_/g,
                                " ",
                              )}
                            </Badge>
                          </div>

                          <p className="break-words text-xs leading-relaxed text-ink-2">
                            By {decision.actorName}
                          </p>

                          <p className="tabular text-[11px] leading-relaxed text-steel">
                            {formatIST(decision.createdAt)}
                          </p>

                          {decision.reason ? (
                            <p className="break-words rounded-[3px] border border-line bg-mist/50 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
                              {decision.reason}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </CardBody>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
