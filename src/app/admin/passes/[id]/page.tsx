import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Types } from "mongoose";
import { requireAdminPage } from "@/server/session";
import { getPass } from "@/server/services/passes";
import { Approval, Company, Revision } from "@/server/models";
import { AppError } from "@/server/errors";
import { reviewPassAction, revokePassAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { PassStatusBadge } from "@/components/status-badge";
import { Alert, Card, CardBody, CardHeader, Field, Input, KeyValue, PageHeader, Select, Table, Td, Textarea, Th, buttonVariants } from "@/components/ui";
import { PASS_TYPE_LABELS } from "@/lib/constants";
import { formatIST } from "@/lib/dates";
import type { PassDraft } from "@/lib/schemas";

export const metadata: Metadata = { title: "Pass" };
export const dynamic = "force-dynamic";

export default async function AdminPassPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdminPage();
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) notFound();
  let pass;
  try {
    pass = await getPass(actor, id);
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
  const [company, history, versions] = await Promise.all([
    Company.findById(pass.companyId, { legalName: 1, displayName: 1 }).lean(),
    Approval.find({ subjectType: "pass", subjectId: pass._id }).sort({ createdAt: -1 }).lean(),
    Revision.find({ subjectType: "pass", subjectId: pass._id }).sort({ revision: -1 }).lean(),
  ]);
  const data = (pass.submitted ?? pass.draft) as PassDraft;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link className="underline" href={`/admin/exhibitors/${pass.companyId}`}>
            {company?.displayName || company?.legalName}
          </Link>
        }
        title={pass.passNumber}
        description={`${PASS_TYPE_LABELS[pass.type]} · version ${pass.version}${pass.submittedAt ? ` · submitted ${formatIST(pass.submittedAt)}` : ""}`}
        actions={
          <div className="flex items-center gap-2">
            <PassStatusBadge status={pass.status} />
            {pass.status === "approved" ? (
              <a className={buttonVariants({ variant: "dark", size: "sm" })} href={`/api/passes/${pass._id}/pdf`}>
                Download PDF
              </a>
            ) : null}
          </div>
        }
      />
      {pass.status === "draft" ? <Alert tone="info" className="mb-6">The exhibitor has not submitted this pass yet.</Alert> : null}
      {pass.warnings?.length ? (
        <Alert tone="warn" className="mb-6" title="Differences from Material Entry Pass">
          <ul className="list-disc pl-5">
            {pass.warnings.map((w, i) => (
              <li key={i}>
                {w.kind.replace(/_/g, " ")}: {w.description} {w.entryQty !== undefined ? `(entry ${w.entryQty})` : ""} {w.exitQty !== undefined ? `(exit ${w.exitQty})` : ""}
              </li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={`Items (version ${pass.version || "draft"})`} />
          <CardBody className="space-y-4">
            <Table>
              <thead>
                <tr>
                  <Th>#</Th>
                  <Th>Description</Th>
                  <Th>Qty</Th>
                  <Th>Unit</Th>
                  <Th>Serial</Th>
                  <Th>Remarks</Th>
                </tr>
              </thead>
              <tbody>
                {(data?.items ?? []).map((it, i) => (
                  <tr key={i}>
                    <Td>{i + 1}</Td>
                    <Td>{it.description}</Td>
                    <Td className="tabular">{it.qty}</Td>
                    <Td>{it.unit}</Td>
                    <Td>{it.serial || "—"}</Td>
                    <Td>{it.remarks || "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <KeyValue
              items={[
                ["Reason", data?.reason || "—"],
                ["Vehicle", data?.vehicleNumber || "—"],
                ["Driver", [data?.driverName, data?.driverPhone].filter(Boolean).join(" · ") || "—"],
                ["Approved", pass.approvedAt ? `${formatIST(pass.approvedAt)} by ${pass.approvedByName} (version ${pass.approvedVersion})` : "—"],
              ]}
            />
          </CardBody>
        </Card>
        <div className="space-y-6">
          {pass.status === "submitted" ? (
            <Card className="border-t-4 border-t-hazard">
              <CardHeader title={`Review Version ${pass.version}`} />
              <CardBody>
                <ActionForm action={reviewPassAction.bind(null, pass._id.toString(), pass.version)}>
                  <Field label="Decision" htmlFor="decision" required>
                    <Select id="decision" name="decision" defaultValue="">
                      <option value="" disabled>
                        Choose…
                      </option>
                      <option value="approved">Approve and Issue</option>
                      <option value="changes_requested">Request Changes</option>
                      <option value="rejected">Reject</option>
                    </Select>
                  </Field>
                  <Field label="Reason / note" htmlFor="reason">
                    <Textarea id="reason" name="reason" rows={2} />
                  </Field>
                  <SubmitButton variant="dark">Record Decision</SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
          {pass.status === "approved" ? (
            <Card>
              <CardHeader title="Revoke" description="The QR code stops verifying immediately." />
              <CardBody>
                <ActionForm action={revokePassAction.bind(null, pass._id.toString())} confirm="Revoke this pass?">
                  <Field label="Reason" htmlFor="revoke-reason" required>
                    <Input id="revoke-reason" name="reason" />
                  </Field>
                  <SubmitButton variant="danger" size="sm">
                    Revoke Pass
                  </SubmitButton>
                </ActionForm>
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="History" />
            <CardBody>
              <ul className="space-y-1 text-xs">
                {versions.map((v) => (
                  <li key={v._id.toString()}>
                    v{v.revision} submitted {formatIST(v.createdAt)} by {v.actorName}
                  </li>
                ))}
                {history.map((h) => (
                  <li key={h._id.toString()}>
                    v{h.revision} {h.decision.replace("_", " ")} by {h.actorName} {formatIST(h.createdAt)}
                    {h.reason ? ` – ${h.reason}` : ""}
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
