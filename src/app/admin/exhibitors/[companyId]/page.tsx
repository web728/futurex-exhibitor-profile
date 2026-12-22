import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Types } from "mongoose";
import { CompanyFiles } from "@/components/admin/company-files";
import { listAdminCompanyAssets } from "@/server/services/admin-assets";
import { requireAdminPage } from "@/server/session";
import { getCompanyBundle } from "@/server/services/profile";
import { buildCompanyRows } from "@/server/services/dashboard";
import { getCompanyPasses } from "@/server/services/passes";
import { listUnlocks } from "@/server/services/modules";
import { inviteStatus } from "@/server/services/accounts";
import { getConfig } from "@/server/services/event";
import { AuditEvent, Membership } from "@/server/models";
import { AppError } from "@/server/errors";
import { oid } from "@/server/actor";
import {
  cancelCompanyAction,
  clearanceAction,
  notifyPaymentWithdrawalAction,
  deleteCompanyAction,
  resendInviteAction,
  revokeInviteAction,
  revokeSessionsAction,
  revokeUnlockAction,
  setUserActiveAction,
  stallAdminFieldsAction,
  tempPasswordAction,
} from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { ProfileForm, StallForm } from "@/components/profile-forms";
import { ShellFacilities } from "@/components/shell-facilities";
import { PassStatusBadge, StatusBadge } from "@/components/status-badge";
import { Alert, Badge, Card, CardBody, CardHeader, Checkbox, Field, Input, KeyValue, PageHeader, Table, Td, Th, buttonVariants } from "@/components/ui";
import { MODULE_LABELS, MODULE_PATHS, PASS_TYPE_LABELS, SCHEME_LABELS } from "@/lib/constants";
import { badgeCap, defaultBadgeCap, shellFacilities } from "@/lib/calc";
import { formatIST } from "@/lib/dates";
import { toProfileInput } from "@/lib/profile-input";
import type { ClearanceField } from "@/server/services/clearance";
import type { Confirmation } from "@/server/models";

export const metadata: Metadata = { title: "Exhibitor" };
export const dynamic = "force-dynamic";

function ClearanceRow({ companyId, field, label, conf, extra, confirm, approveLabel = "Confirm" }: { companyId: string; field: ClearanceField; label: string; conf?: Confirmation & { notApplicable?: boolean }; extra?: React.ReactNode; confirm?: string; approveLabel?: string }) {
  const on = !!conf?.value;
  return (
    <li className="grid min-w-0 gap-3 border-b border-line py-4 first:pt-0 last:border-b-0">
      <div>
        <p className="flex flex-wrap items-center gap-2 font-semibold leading-snug">
          {label} {on ? <Badge tone="ok">Yes</Badge> : conf?.notApplicable ? <Badge tone="neutral">Not applicable</Badge> : <Badge>No</Badge>}
        </p>
        {conf?.at ? (
          <p className="break-words text-xs leading-relaxed text-steel">
            {formatIST(conf.at)} by {conf.byName}
            {conf.note ? ` · ${conf.note}` : ""}
          </p>
        ) : null}
      </div>
      <ActionForm action={clearanceAction.bind(null, companyId, field, !on)} confirm={on ? "Withdraw this approval? Dependent approvals may be withdrawn and the exhibitor will be notified." : confirm} className="flex min-w-0 flex-wrap items-center gap-2 space-y-0">
        <label className="sr-only" htmlFor={`${field}-note`}>
          Note
        </label>
        <Input id={`${field}-note`} name="note" placeholder={on ? "Reason for withdrawal" : "Note (optional)"} className="h-10 min-w-0 flex-1 basis-48" />
        {extra}
        <SubmitButton size="sm" variant={on ? "outline" : "dark"} className="min-h-10 px-3">
          {on ? "Withdraw" : approveLabel}
        </SubmitButton>
      </ActionForm>
    </li>
  );
}

export default async function ExhibitorDetail({ params }: { params: Promise<{ companyId: string }> }) {
  const actor = await requireAdminPage();
  const { companyId } = await params;
  if (!Types.ObjectId.isValid(companyId)) notFound();
  let bundle;
  try {
    bundle = await getCompanyBundle(oid(actor.eventId), oid(companyId));
  } catch (e) {
    if (e instanceof AppError && e.code === "not_found") redirect("/admin/exhibitors?missing=1");
    if (e instanceof AppError) notFound();
    throw e;
  }
  const [rows, passes, unlocks, config, membership, assets, audit] = await Promise.all([
    buildCompanyRows(oid(actor.eventId), { _id: oid(companyId) }),
    getCompanyPasses(actor, companyId),
    listUnlocks(actor, companyId),
    getConfig(actor.eventId),
    Membership.findOne({ eventId: oid(actor.eventId), companyId: oid(companyId) }).lean(),
    listAdminCompanyAssets(actor, companyId),
    AuditEvent.find({ eventId: oid(actor.eventId), companyId: oid(companyId) }).select("_id createdAt actorEmail action").sort({ createdAt: -1 }).limit(25).lean(),
  ]);
  const row = rows[0];
  const { company, stall, clearance, account } = bundle;
  const invite = membership ? await inviteStatus(membership.userId) : { state: "none" as const };
  const isSuper = actor.role === "super_admin";
  const userId = membership?.userId.toString();
  const shell = stall ? shellFacilities(stall.areaSqm, config.shellBands, stall.shellAllocation) : null;
  const now = new Date();
  const activeUnlocks = unlocks.filter((u) => !u.revokedAt && u.expiresAt > now);
  const passList = [passes.entry, ...passes.removals, passes.exit].filter((p): p is NonNullable<typeof p> => !!p);

  return (
    <div className="min-w-0">
      <PageHeader
        eyebrow={<Link href="/admin/exhibitors" className="break-words underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-current">Exhibitors</Link>}
        title={company.displayName || company.legalName}
        description={
          <span>
            {company.legalName} · {company.accountEmail}
            {stall ? ` · ${stall.hall}/${stall.stallNumber} · ${stall.areaSqm} m² · ${SCHEME_LABELS[stall.scheme]}` : " · no stall yet"}
          </span>
        }
        actions={
          <>
            {company.status === "cancelled" ? <Badge tone="bad">Participation Cancelled</Badge> : null}
            <a className={buttonVariants({ variant: "outline", size: "sm" })} href={`/api/reports?key=master&scope=individual&companyId=${companyId}&format=pdf`}>
              Company Summary PDF
            </a>
          </>
        }
      />
      {bundle.duplicateStallCompanies.length ? (
        <Alert tone="warn" className="mb-6" title="Duplicate Stall Number">
          Also recorded for:{" "}
          {bundle.duplicateStallCompanies.map((d, i) => (
            <span key={d.id}>
              {i ? ", " : ""}
              <Link className="break-words underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-current" href={`/admin/exhibitors/${d.id}`}>
                {d.name}
              </Link>
            </span>
          ))}
        </Alert>
      ) : null}

      {row && <Card className="mb-5">
        <CardHeader title="Approval Status" actions={<Badge tone={row.clearance.allCleared ? "ok" : "warn"}>{row.clearance.allCleared ? "All clearances complete" : "Clearances pending"}</Badge>} />
        <CardBody className="flex flex-wrap gap-2">
          <Badge tone={row.clearance.payment ? "ok" : "warn"}>{row.clearance.paymentLabel}</Badge>
          <Badge tone={row.clearance.possessionApproved ? "ok" : "warn"}>{row.clearance.possessionApproved ? "Possession approved" : "Possession pending"}</Badge>
          <Badge tone={row.clearance.bonafide ? "ok" : "warn"}>{row.clearance.bonafide ? "Bonafide issued" : "Bonafide pending"}</Badge>
          <Badge tone={row.clearance.exitReleased ? "ok" : "warn"}>{row.clearance.exitReleased ? "Exit released" : "Exit pending"}</Badge>
        </CardBody>
      </Card>}
      <CompanyFiles files={assets.files} olderTruncated={assets.olderTruncated} />
      <Card>
        <CardHeader title="Forms & Profile Completion" description={row ? `${row.progress}% complete · ${row.doneCount}/${row.applicableCount} forms` : ""} />
        <CardBody className="p-0 sm:p-0">
          <Table className="min-w-[540px]">
            <thead>
              <tr>
                <Th>Form</Th>
                <Th>Status</Th>
                <Th>Rev.</Th>
                <Th>Flags</Th>
                <Th>Unlock</Th>
              </tr>
            </thead>
            <tbody>
              {row?.modules.map((m) => {
                const u = activeUnlocks.find((x) => x.module === m.module);
                return (
                  <tr key={m.module} className="transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0">
                    <Td>
                      <Link href={`/admin/exhibitors/${companyId}/${MODULE_PATHS[m.module]}`} className="break-words font-semibold underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-current">
                        {MODULE_LABELS[m.module]}
                      </Link>
                    </Td>
                    <Td>
                      <StatusBadge status={m.status} applicability={m.applicability} overdue={m.overdue} awaitingApproval={m.awaitingApproval} />
                    </Td>
                    <Td className="tabular">{m.revision || "—"}</Td>
                    <Td>{m.flags ? <Badge tone="warn" className="max-w-[200px] whitespace-normal break-words leading-relaxed">{m.flags}</Badge> : "—"}</Td>
                    <Td className="text-xs">
                      {u ? (
                        <ActionForm action={revokeUnlockAction.bind(null, companyId, u._id.toString())} className="space-y-1">
                          <span>Until {formatIST(u.expiresAt)}</span>
                          <SubmitButton size="sm" variant="ghost">
                            Revoke
                          </SubmitButton>
                        </ActionForm>
                      ) : (
                        "—"
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </CardBody>
      </Card>

      <div className="mt-5 grid min-w-0 items-start gap-5 sm:mt-6 sm:gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Stall" description="Admin corrections confirm the stall and flag dependent forms." />
          <CardBody className="min-w-0 space-y-5">
            <StallForm
              companyId={companyId}
              version={stall?.version}
              initial={{ stallNumber: stall?.stallNumber ?? "", hall: stall?.hall ?? "", zone: stall?.zone ?? "", areaSqm: stall ? String(stall.areaSqm) : "", scheme: stall?.scheme ?? "" }}
            />
            {stall ? (
              <ActionForm action={stallAdminFieldsAction.bind(null, companyId)} className="border-t border-line pt-4">
                <div className="grid min-w-0 items-start gap-4 sm:grid-cols-2">
                  <Field label="Badge Entitlement Override" htmlFor="badgeOverride" hint={`Default ceil(area × 2 / 9) = ${defaultBadgeCap(stall.areaSqm)}. Current: ${badgeCap(stall.areaSqm, stall.badgeOverride)}. Leave empty for default.`}>
                    <Input id="badgeOverride" name="badgeOverride" inputMode="numeric" defaultValue={stall.badgeOverride ?? ""} />
                  </Field>
                  <Checkbox id="confirmed" name="confirmed" defaultChecked={stall.confirmed} label="Stall Confirmed (Locked for Exhibitor)" className="self-end" />
                </div>
                {stall.scheme === "indoor_shell" ? (
                  <fieldset className="min-w-0 rounded-[3px] border border-line p-3 sm:p-4">
                    <legend className="max-w-full px-1 text-xs font-bold uppercase leading-relaxed">
                      Shell allocation override {shell?.status === "unmatched" ? <Badge tone="warn" className="whitespace-normal leading-relaxed">Required – size has no standard band</Badge> : null}
                    </legend>
                    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3">
                      {(["table", "chair", "spotlight", "dustbin", "socket"] as const).map((k) => (
                        <Field key={k} label={k} htmlFor={`alloc_${k}`}>
                          <Input id={`alloc_${k}`} name={`alloc_${k}`} inputMode="numeric" defaultValue={stall.shellAllocation?.[k] ?? ""} />
                        </Field>
                      ))}
                    </div>
                    <p className="mt-1 text-xs text-steel">Leave all empty to use the standard band.</p>
                  </fieldset>
                ) : null}
                <SubmitButton variant="dark" size="sm">
                  Save Stall Settings
                </SubmitButton>
              </ActionForm>
            ) : null}
            <ShellFacilities stall={stall ? { areaSqm: stall.areaSqm, scheme: stall.scheme, shellAllocation: stall.shellAllocation } : null} bands={config.shellBands} compact />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Account" />
          <CardBody className="min-w-0 space-y-5 text-sm">
            <KeyValue
              items={[
                ["Login", account?.email ?? "—"],
                ["Status", account ? <Badge key="s" tone={account.status === "active" ? "ok" : account.status === "deactivated" ? "bad" : "neutral"}>{account.status}</Badge> : "—"],
                ["Invitation", invite.state === "pending" ? `Pending, expires ${formatIST(invite.expiresAt)}` : invite.state === "none" ? "None" : `${invite.state} ${"at" in invite && invite.at ? formatIST(invite.at) : ""}`],
                ["Last sign-in", formatIST(account?.lastLoginAt ?? null)],
                ["Must change password", account?.mustChangePassword ? "Yes" : "No"],
              ]}
            />
            {userId ? (
              <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-2">
                <ActionForm action={resendInviteAction.bind(null, userId)}>
                  <SubmitButton size="sm" variant="outline" className="h-auto min-h-9 w-full whitespace-normal px-3 py-2 text-xs leading-snug">
                    Resend Invite
                  </SubmitButton>
                </ActionForm>
                <ActionForm action={revokeInviteAction.bind(null, userId)}>
                  <SubmitButton size="sm" variant="outline" className="h-auto min-h-9 w-full whitespace-normal px-3 py-2 text-xs leading-snug">
                    Revoke Invite
                  </SubmitButton>
                </ActionForm>
                <ActionForm action={tempPasswordAction.bind(null, userId)} confirm="Set a temporary password? The exhibitor must change it at first sign-in and existing sessions end.">
                  <SubmitButton size="sm" variant="outline" className="h-auto min-h-9 w-full whitespace-normal px-3 py-2 text-xs leading-snug">
                    Set Temp Password
                  </SubmitButton>
                </ActionForm>
                <ActionForm action={revokeSessionsAction.bind(null, userId)}>
                  <SubmitButton size="sm" variant="outline" className="h-auto min-h-9 w-full whitespace-normal px-3 py-2 text-xs leading-snug">
                    End Sessions
                  </SubmitButton>
                </ActionForm>
                {isSuper ? (
                  <ActionForm action={setUserActiveAction.bind(null, userId, account?.status === "deactivated")} confirm={account?.status === "deactivated" ? "Reactivate this account?" : "Deactivate this account? All sessions end immediately."}>
                    <SubmitButton size="sm" variant={account?.status === "deactivated" ? "dark" : "danger"} className="h-auto min-h-9 w-full whitespace-normal px-3 py-2 text-xs leading-snug">
                      {account?.status === "deactivated" ? "Reactivate" : "Deactivate"}
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </div>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-5 sm:mt-6">
        <CardHeader title="Company Profile" description="Admin corrections notify the exhibitor." />
        <CardBody>
          <ProfileForm initial={toProfileInput(company)} version={company.version} companyId={companyId} />
          <p className="mt-3 text-xs text-steel">
            Marketing consent: {company.marketing?.publishConsent ? `given ${formatIST(company.marketing.consentAt)}` : company.marketing?.withdrawnAt ? `withdrawn ${formatIST(company.marketing.withdrawnAt)}` : "not given"} · Marketing messages:{" "}
            {company.marketing?.commsOptOut ? "opted out" : "allowed"} (consent can only be changed by the exhibitor)
          </p>
        </CardBody>
      </Card>

      <div className="mt-5 grid min-w-0 items-start gap-5 sm:mt-6 sm:gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Clearances" description="Recorded by the organizers after verification." />
          <CardBody>
            <ul>
              <li className="pb-3 text-sm"><Badge tone={clearance?.paymentReview?.status === "verified" || clearance?.fullPayment?.value ? "ok" : "warn"}>{row?.clearance.paymentLabel ?? "Payment not confirmed"}</Badge>{clearance?.paymentReview?.at && <p className="mt-2 text-xs text-steel">{clearance.paymentReview.byName} · {formatIST(clearance.paymentReview.at)}</p>}</li>
              <ClearanceRow companyId={companyId} field="fullPayment" label="Full Payment Received — Final Approval" conf={clearance?.fullPayment} approveLabel={clearance?.paymentReview?.status === "verified" ? "Final Approve Payment" : "Approve Payment Directly"} confirm="Have you confirmed full payment was received? This records final payment approval." />
              {row?.clearance.paymentWithdrawn && <li className="border-b border-line py-3">
                <ActionForm action={notifyPaymentWithdrawalAction.bind(null, companyId)} confirm="Send a payment withdrawal correction to this exhibitor and remove any remaining invalid possession/bonafide approval?">
                  <Input name="note" aria-label="Correction reason" placeholder="Reason for correction (optional)" defaultValue={clearance?.fullPayment?.note || ""} />
                  <SubmitButton size="sm" variant="outline">Send Withdrawal Correction</SubmitButton>
                </ActionForm>
              </li>}
              <ClearanceRow companyId={companyId} field="bonafideReleased" label="Bonafide Exhibitor Certificate Released" conf={clearance?.bonafideReleased} />
              <ClearanceRow companyId={companyId} field="organizerDues" label="Organizer Dues Cleared" conf={clearance?.organizerDues} />
              <ClearanceRow
                companyId={companyId}
                field="contractorDues"
                label="Contractor Dues Cleared"
                conf={clearance?.contractorDues}
                extra={!clearance?.contractorDues?.value ? <Checkbox id="na" name="notApplicable" label="Not Applicable" /> : null}
              />
              <ClearanceRow companyId={companyId} field="exitReleased" label="Exit Gate Pass Released" conf={clearance?.exitReleased} />
            </ul>
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              {row?.clearance.bonafide ? (
                <a className="break-words underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-current" href={`/api/documents/bonafide?companyId=${companyId}`}>
                  Bonafide Exhibitor Certificate
                </a>
              ) : null}
              {row?.clearance.possessionApproved ? <a className="break-words underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-current" href={`/api/documents/possession?companyId=${companyId}`}>Download Stall Possession Authorization</a> : <Link className="underline" href={`/admin/exhibitors/${companyId}/possession`}>Review Possession — {row?.clearance.payment ? "Approval pending" : "Payment pending"}</Link>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Passes" />
          <CardBody className="p-0 sm:p-0">
            {passList.length ? (
              <Table className="min-w-[540px]">
                <thead>
                  <tr>
                    <Th>Pass</Th>
                    <Th>Type</Th>
                    <Th>Ver.</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {passList.map((p) => (
                    <tr key={p._id.toString()} className="transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0">
                      <Td>
                        <Link className="break-words font-semibold underline decoration-ink/30 underline-offset-4 transition-colors hover:decoration-current" href={`/admin/passes/${p._id}`}>
                          {p.passNumber}
                        </Link>
                      </Td>
                      <Td>{PASS_TYPE_LABELS[p.type]}</Td>
                      <Td>{p.version}</Td>
                      <Td>
                        <PassStatusBadge status={p.status} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="px-5 py-4 text-sm text-steel">No passes yet.</p>
            )}
          </CardBody>
        </Card>
      </div>

      {isSuper ? (
        <Card className="mt-5 border-bad/40 sm:mt-6">
          <CardHeader title="Danger Zone" description="Super admin only. Every action is audited." />
          <CardBody className="grid min-w-0 gap-5 md:grid-cols-2">
            <ActionForm action={cancelCompanyAction.bind(null, companyId, company.status !== "cancelled")} confirm={company.status === "cancelled" ? "Reinstate participation?" : "Cancel Participation? The exhibitor will lose access immediately; data is kept."}>
              <Field label={company.status === "cancelled" ? "Reinstate participation" : "Cancel Participation (reason)"} htmlFor="cancel-reason">
                <Input id="cancel-reason" name="reason" />
              </Field>
              <SubmitButton size="sm" variant={company.status === "cancelled" ? "dark" : "danger"} className="h-auto min-h-10 whitespace-normal px-3 py-2 leading-snug">
                {company.status === "cancelled" ? "Reinstate" : "Cancel Participation"}
              </SubmitButton>
            </ActionForm>
            <ActionForm action={deleteCompanyAction.bind(null, companyId)} confirm="Permanently delete this company, its account, submissions, passes and files? This cannot be undone.">
              <Field label={`Delete all data – type ${company.accountEmail}`} htmlFor="del-confirm">
                <Input id="del-confirm" name="confirmation" autoComplete="off" />
              </Field>
              <SubmitButton size="sm" variant="danger" className="h-auto min-h-10 whitespace-normal px-3 py-2 leading-snug">
                Delete Permanently
              </SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      ) : null}

      <Card className="mt-5 sm:mt-6">
        <CardHeader title="Recent Activity" />
        <CardBody className="p-0 sm:p-0">
          <Table className="min-w-[540px]">
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>Action</Th>
              </tr>
            </thead>
            <tbody>
              {audit.map((a) => (
                <tr key={a._id.toString()} className="transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0">
                  <Td className="whitespace-nowrap">{formatIST(a.createdAt)}</Td>
                  <Td>{a.actorEmail || "system"}</Td>
                  <Td>{a.action}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardBody>
      </Card>
    </div>
  );
}
