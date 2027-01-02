
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Types } from "mongoose";

import { CompanyFiles } from "@/components/admin/company-files";
import { listAdminCompanyAssets } from "@/server/services/admin-assets";
import { requireAdminPage } from "@/server/session";
import { loadModulePage } from "@/server/module-page-data";
import { listApprovals } from "@/server/services/modules";
import { ModuleSubmission } from "@/server/models";
import { oid } from "@/server/actor";
import { AppError } from "@/server/errors";

import {
  acknowledgeFlagsAction,
  badgeEntitlementAction,
  grantUnlockAction,
  reviewModuleAction,
} from "@/app/actions/admin";

import { ModuleChrome } from "@/components/modules/module-chrome";
import { ModuleForm } from "@/components/modules/module-form";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";

import {
  Badge,
  Card,
  CardBody,
  CardHeader,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/ui";

import {
  MODULE_KEYS,
  MODULE_LABELS,
  type ModuleKey,
} from "@/lib/constants";

import { formatIST, toISTLocalInput } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Form review",
};

export const dynamic = "force-dynamic";

function defaultUnlockExpiry() {
  return toISTLocalInput(
    new Date(Date.now() + 2 * 86400_000),
  );
}

const actionClass =
  "h-auto min-h-10 w-full whitespace-normal px-3 py-2.5 leading-snug sm:w-auto";

export default async function AdminModulePage({
  params,
}: {
  params: Promise<{
    companyId: string;
    module: string;
  }>;
}) {
  const actor = await requireAdminPage();
  const { companyId, module: m } = await params;

  if (
    !Types.ObjectId.isValid(companyId) ||
    !(MODULE_KEYS as readonly string[]).includes(m)
  ) {
    notFound();
  }

  const moduleKey = m as ModuleKey;

  let page;

  try {
    page = await loadModulePage(
      actor,
      moduleKey,
      companyId,
    );
  } catch (error) {
    if (error instanceof AppError) notFound();
    throw error;
  }

  const v = page.view;
  const files = ["catalogue", "design", "possession"].includes(moduleKey) ? await listAdminCompanyAssets(actor, companyId) : null;
  const relevantFiles = files?.files.filter(file => moduleKey === "catalogue" ? ["logo", "brochure", "video", "product_photo"].includes(file.kind) : file.kind === "design_pdf") ?? [];
  const tech = moduleKey === "design" ? await ModuleSubmission.findOne({ eventId: oid(actor.eventId), companyId: oid(companyId), module: "design" }, { technicalReview: 1 }).lean() : null;
  const technicallyVerified = tech?.technicalReview?.decision === "approved" && tech.technicalReview.revision === v.revision;

  const name =
    page.bundle.company.displayName ||
    page.bundle.company.legalName;

  const canReview =
    v.requiresApproval &&
    !!v.submitted &&
    v.status !== "not_required";

  // Approval history is displayed only in the review panel.
  const approvals = canReview
    ? await listApprovals(actor, moduleKey, companyId)
    : [];

  const unflagged = v.flags.filter(
    (flag) => !flag.acknowledged,
  ).length;

  return (
    <ModuleChrome
      view={v}
      audience="admin"
      eyebrow={
        <Link
          className="break-words underline decoration-ink/30 underline-offset-4 transition-colors hover:text-ink"
          href={`/admin/exhibitors/${companyId}`}
        >
          {name}
        </Link>
      }
      description={`Admin view of ${
        MODULE_LABELS[moduleKey]
      }. Editing below creates a new revision with a reason${
        v.requiresApproval
          ? " and resets approval"
          : ""
      }.`}
      revisions={page.revisions} revisionLabels={page.revisionLabels}
    >
      {moduleKey === "possession" && v.status === "approved" && <Card className="mb-5"><CardHeader title="Approved Stall Possession Authorization" /><CardBody><a className="text-sm font-semibold underline" href={`/api/documents/possession?companyId=${companyId}`}>Download authorization PDF</a></CardBody></Card>}
      {moduleKey === "badges" && page.bundle.stall && <Card className="mb-5">
        <CardHeader title="Badge Entitlement" description="Set the total number of badges this exhibitor may enter. Existing badges are not deleted." />
        <CardBody>
          <ActionForm key={page.bundle.stall.version} action={badgeEntitlementAction.bind(null, companyId, page.bundle.stall.version)}>
            <Field label="Total badges allowed" htmlFor="totalBadges" hint={`Currently ${page.badgeCap} allowed. To allot 3 more, enter ${page.badgeCap + 3}.`}>
              <Input id="totalBadges" name="totalBadges" type="number" min={0} max={500} step={1} defaultValue={page.badgeCap} required />
            </Field>
            <SubmitButton variant="dark">Save Badge Entitlement</SubmitButton>
            {v.lock.locked && <p className="text-sm text-steel">The deadline has passed. Use Reopen Form below to let the exhibitor add more badges.</p>}
          </ActionForm>
        </CardBody>
      </Card>}
      {files && <CompanyFiles files={relevantFiles} olderTruncated={files.olderTruncated} title={moduleKey === "possession" ? "Supporting Stall Design Files" : "Uploaded Files"} />}
      <div
        className={cn(
          "mb-6 grid min-w-0 items-start gap-5",
          "sm:mb-8 sm:gap-6",
          canReview
            ? "2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
            : "xl:grid-cols-2",
        )}
      >
        {/* Review submitted revision */}
        {canReview ? (
          <Card className="min-w-0 border-t-4 border-t-hazard">
            <CardHeader
              title={`Review Revision ${v.revision}`}
              description={
                moduleKey === "possession"
                  ? "Requires full payment confirmation and, for bare stalls, an approved stall design."
                  : "The decision applies to this revision; a later revision resets it."
              }
            />

            <CardBody>
              {moduleKey === "design" && <div className="mb-4 rounded border border-line p-3"><Badge tone={technicallyVerified || v.status === "approved" ? "ok" : "warn"}>{technicallyVerified ? "Technical Team verified" : v.status === "approved" ? "Final approved" : "Technical verification pending"}</Badge>{technicallyVerified && <p className="mt-2 text-sm">{tech?.technicalReview?.byName} · {formatIST(tech?.technicalReview?.at)}</p>}{!technicallyVerified && v.status !== "approved" && <p className="mt-2 text-sm">You may review the submitted design and approve it directly if Technical Team is unavailable.</p>}</div>}
              <ActionForm
                action={reviewModuleAction.bind(
                  null,
                  companyId,
                  moduleKey,
                  v.revision,
                )}
                className="space-y-4"
              >
                <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(170px,200px)_minmax(0,1fr)]">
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
                        Choose…
                      </option>

                      <option value="approved">
                        {moduleKey === "design" && !technicallyVerified && v.status !== "approved" ? "Approve directly (Admin)" : "Approve"}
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
                    label="Reason / Comments"
                    htmlFor="reason"
                    hint="Required when requesting changes or rejecting. Sent to the exhibitor."
                  >
                    <Textarea
                      id="reason"
                      name="reason"
                      rows={3}
                      placeholder="Enter review comments..."
                      className="min-h-28"
                    />
                  </Field>
                </div>

                <div className="border-t border-line pt-4">
                  <SubmitButton
                    variant="dark"
                    className={actionClass}
                  >
                    Record Decision
                  </SubmitButton>
                </div>
              </ActionForm>

              {/* Approval history */}
              {approvals.length ? (
                <section className="mt-5 border-t border-line pt-4">
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-steel">
                    Decision History
                  </h3>

                  <ul className="divide-y divide-line">
                    {approvals.map((approval) => (
                      <li
                        key={approval._id.toString()}
                        className="space-y-2 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="neutral">
                            Rev. {approval.revision}
                          </Badge>

                          <Badge
                            tone={
                              approval.decision === "approved"
                                ? "ok"
                                : approval.decision === "rejected"
                                  ? "bad"
                                  : "warn"
                            }
                            className="capitalize"
                          >
                            {approval.decision.replace(
                              /_/g,
                              " ",
                            )}
                          </Badge>
                        </div>

                        <p className="break-words text-xs leading-relaxed text-steel">
                          By {approval.actorName} ·{" "}
                          {formatIST(approval.createdAt)}
                        </p>

                        {approval.reason ? (
                          <p className="break-words rounded-[3px] bg-mist/60 px-3 py-2.5 text-sm leading-relaxed text-ink-2">
                            {approval.reason}
                          </p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </CardBody>
          </Card>
        ) : null}

        <div className="min-w-0 space-y-5 sm:space-y-6">
          {/* Reopen form */}
          <Card>
            <CardHeader
              title="Reopen Form"
              description={
                v.lock.deadline
                  ? `Deadline: ${formatIST(v.lock.deadline)}`
                  : "No deadline set – form is open."
              }
            />

            <CardBody>
              <ActionForm
                action={grantUnlockAction.bind(
                  null,
                  companyId,
                  moduleKey,
                )}
                resetOnSuccess
                className="space-y-4"
              >
                <Field
                  label="Reason"
                  htmlFor="unlock-reason"
                  required
                >
                  <Input
                    id="unlock-reason"
                    name="reason"
                    placeholder="Reason for reopening"
                    required
                  />
                </Field>

                <Field
                  label="Reopen Until (IST)"
                  htmlFor="unlock-exp"
                  required
                  hint="Maximum unlock window: 30 days."
                >
                  <Input
                    id="unlock-exp"
                    name="expiresAt"
                    type="datetime-local"
                    defaultValue={defaultUnlockExpiry()}
                    className="min-w-0"
                    required
                  />
                </Field>

                <div className="border-t border-line pt-4">
                  <SubmitButton
                    size="sm"
                    variant="outline"
                    className={actionClass}
                  >
                    Reopen Form
                  </SubmitButton>
                </div>
              </ActionForm>
            </CardBody>
          </Card>

          {/* Outstanding flags */}
          {unflagged ? (
            <Card>
              <CardHeader
                title="Flags"
                actions={
                  <Badge tone="warn">
                    {unflagged} pending
                  </Badge>
                }
              />

              <CardBody>
                <ActionForm
                  action={acknowledgeFlagsAction.bind(
                    null,
                    companyId,
                    moduleKey,
                  )}
                  className="space-y-4"
                >
                  <p className="text-sm leading-relaxed text-ink-2">
                    {unflagged} unacknowledged{" "}
                    {unflagged === 1 ? "flag" : "flags"}{" "}
                    shown above.
                  </p>

                  <SubmitButton
                    size="sm"
                    variant="outline"
                    className={actionClass}
                  >
                    Acknowledge Flags
                  </SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
        </div>
      </div>

      {/* Submitted data */}
      <section className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <h2 className="text-sm font-bold uppercase tracking-[0.08em] text-ink">
            Submitted Data
          </h2>

          <Badge tone="neutral">
            {v.submitted
              ? `Revision ${v.revision}`
              : "Not submitted yet"}
          </Badge>
        </div>

        <ModuleForm
          moduleKey={moduleKey}
          page={page}
          mode="admin"
        />
      </section>
    </ModuleChrome>
  );
}
