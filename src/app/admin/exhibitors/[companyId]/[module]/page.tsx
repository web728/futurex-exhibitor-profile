import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Types } from "mongoose";
import { requireAdminPage } from "@/server/session";
import { loadModulePage } from "@/server/module-page-data";
import { listApprovals } from "@/server/services/modules";
import { AppError } from "@/server/errors";
import { acknowledgeFlagsAction, grantUnlockAction, reviewModuleAction } from "@/app/actions/admin";
import { ModuleChrome } from "@/components/modules/module-chrome";
import { ModuleForm } from "@/components/modules/module-form";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { Card, CardBody, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { MODULE_KEYS, MODULE_LABELS, type ModuleKey } from "@/lib/constants";
import { formatIST, toISTLocalInput } from "@/lib/dates";

export const metadata: Metadata = { title: "Form review" };
export const dynamic = "force-dynamic";

/** Default unlock window: 48 hours from now (computed per request on the server). */
function defaultUnlockExpiry() {
  return toISTLocalInput(new Date(Date.now() + 2 * 86400_000));
}

export default async function AdminModulePage({ params }: { params: Promise<{ companyId: string; module: string }> }) {
  const actor = await requireAdminPage();
  const { companyId, module: m } = await params;
  if (!Types.ObjectId.isValid(companyId) || !(MODULE_KEYS as readonly string[]).includes(m)) notFound();
  const moduleKey = m as ModuleKey;
  let page;
  try {
    page = await loadModulePage(actor, moduleKey, companyId);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const approvals = await listApprovals(actor, moduleKey, companyId);
  const v = page.view;
  const name = page.bundle.company.displayName || page.bundle.company.legalName;
  const canReview = v.requiresApproval && !!v.submitted && v.status !== "not_required";
  const unflagged = v.flags.filter((f) => !f.acknowledged).length;
  return (
    <ModuleChrome
      view={v}
      audience="admin"
      eyebrow={
        <Link className="underline" href={`/admin/exhibitors/${companyId}`}>
          {name}
        </Link>
      }
      description={`Admin view of ${MODULE_LABELS[moduleKey]}. Editing below creates a new revision with a reason${v.requiresApproval ? " and resets approval" : ""}.`}
      revisions={page.revisions}
    >
      <div className="mb-8 grid gap-6 xl:grid-cols-3">
        {canReview ? (
          <Card className="border-t-4 border-t-hazard xl:col-span-2">
            <CardHeader title={`Review Revision ${v.revision}`} description={moduleKey === "possession" ? "Requires full payment confirmation and, for bare stalls, an approved stall design." : "The decision applies to this revision; a later revision resets it."} />
            <CardBody>
              <ActionForm action={reviewModuleAction.bind(null, companyId, moduleKey, v.revision)}>
                <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
                  <Field label="Decision" htmlFor="decision" required>
                    <Select id="decision" name="decision" defaultValue="">
                      <option value="" disabled>
                        Choose…
                      </option>
                      <option value="approved">Approve</option>
                      <option value="changes_requested">Request Changes</option>
                      <option value="rejected">Reject</option>
                    </Select>
                  </Field>
                  <Field label="Reason / comments" htmlFor="reason" hint="Required for request changes and reject; sent to the exhibitor.">
                    <Textarea id="reason" name="reason" rows={2} />
                  </Field>
                </div>
                <SubmitButton variant="dark">Record Decision</SubmitButton>
              </ActionForm>
              {approvals.length ? (
                <ul className="mt-4 space-y-1 border-t border-line pt-3 text-xs text-steel">
                  {approvals.map((a) => (
                    <li key={a._id.toString()}>
                      r{a.revision}: {a.decision.replace("_", " ")} by {a.actorName} · {formatIST(a.createdAt)}
                      {a.reason ? ` – ${a.reason}` : ""}
                    </li>
                  ))}
                </ul>
              ) : null}
            </CardBody>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="Reopen Form" description={v.lock.deadline ? `Deadline ${formatIST(v.lock.deadline)}` : "No deadline set – form is open."} />
          <CardBody>
            <ActionForm action={grantUnlockAction.bind(null, companyId, moduleKey)} resetOnSuccess>
              <Field label="Reason" htmlFor="unlock-reason" required>
                <Input id="unlock-reason" name="reason" />
              </Field>
              <Field label="Reopen Until (IST)" htmlFor="unlock-exp" required hint="Max 30 days.">
                <Input id="unlock-exp" name="expiresAt" type="datetime-local" defaultValue={defaultUnlockExpiry()} />
              </Field>
              <SubmitButton size="sm" variant="outline">
                Reopen for Exhibitor
              </SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
        {unflagged ? (
          <Card>
            <CardHeader title="Flags" />
            <CardBody>
              <ActionForm action={acknowledgeFlagsAction.bind(null, companyId, moduleKey)}>
                <p className="text-sm">{unflagged} unacknowledged flag(s) shown above.</p>
                <SubmitButton size="sm" variant="outline">
                  Acknowledge Flags
                </SubmitButton>
              </ActionForm>
            </CardBody>
          </Card>
        ) : null}
      </div>
      <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.14em]">Submitted data {v.submitted ? `(revision ${v.revision})` : "(nothing submitted yet)"}</h2>
      <ModuleForm moduleKey={moduleKey} page={page} mode="admin" />
    </ModuleChrome>
  );
}
