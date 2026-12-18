import Link from "next/link";
import { requireDepartmentPage } from "@/server/session";
import { designQueue, paymentQueue } from "@/server/services/department";
import { verifyDesignAction, verifyPaymentAction } from "@/app/actions/department";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { Badge, Card, CardBody, CardHeader, PageHeader, Select, Textarea } from "@/components/ui";
import { formatIST } from "@/lib/dates";
import type { DesignData } from "@/lib/schemas";

export default async function DepartmentPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const actor = await requireDepartmentPage();
  if (actor.role === "accounts") {
    const all = await paymentQueue(actor);
    const view = (await searchParams).view ?? "requests";
    const rows = all.filter(({clearance}) => view === "all" || (view === "verified" ? clearance?.fullPayment?.value || clearance?.paymentReview?.status === "verified" : !clearance?.fullPayment?.value && clearance?.paymentReview?.status === "requested"));
    return <>
      <PageHeader title="Payment Verification" description="Check payments in your accounts records. Verify here when full payment is received." />
      <div className="mb-4 flex flex-wrap gap-3 text-sm font-semibold">
        <Link className={view === "requests" ? "underline" : ""} href="/department">Payment Requests ({all.filter(r => !r.clearance?.fullPayment?.value && r.clearance?.paymentReview?.status === "requested").length})</Link>
        <Link className={view === "all" ? "underline" : ""} href="/department?view=all">All Exhibitors</Link>
        <Link className={view === "verified" ? "underline" : ""} href="/department?view=verified">Verified / Approved</Link>
      </div>
      <div className="space-y-3">
        {rows.map(({company, clearance}) => {
          const status = clearance?.paymentReview?.status;
          const done = !!clearance?.fullPayment?.value;
          return <Card key={String(company._id)}>
            <CardHeader title={company.displayName || company.legalName} actions={<Badge tone={done || status === "verified" ? "ok" : "warn"}>{done ? "Final approved" : status === "verified" ? "Awaiting admin approval" : status === "requested" ? "Verification requested" : status === "not_received" ? "Payment not confirmed" : "No request yet"}</Badge>} />
            <CardBody>
              {clearance?.paymentReview?.at && <p className="text-xs text-steel mb-3">{formatIST(clearance.paymentReview.at)} · {clearance.paymentReview.byName}</p>}
              {!done && status !== "verified" && <ActionForm action={verifyPaymentAction.bind(null, String(company._id))}>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select name="decision" aria-label="Payment decision" required defaultValue=""><option value="" disabled>Choose payment decision</option><option value="verified">Full payment received — verify</option><option value="not_received">Payment not confirmed</option></Select>
                  <Textarea name="note" aria-label="Remarks" placeholder="Reason if payment not confirmed" maxLength={500} rows={2}/>
                </div>
                <SubmitButton>Save Verification</SubmitButton>
              </ActionForm>}
            </CardBody>
          </Card>;
        })}
        {!rows.length && <p>No payment requests in this view.</p>}
      </div>
    </>;
  }
  const rows = (await designQueue(actor)).sort((a,b) => Number(b.sub.status === "submitted" && b.sub.technicalReview?.decision !== "approved") - Number(a.sub.status === "submitted" && a.sub.technicalReview?.decision !== "approved"));
  return <>
    <PageHeader title="Stall Design Verification" description="Review submitted stall designs and dimensions. Admin gives the final approval." />
    <div className="space-y-3">
      {rows.map(({company, stall, sub}) => {
        const data = sub.submitted as unknown as DesignData;
        const verified = sub.technicalReview?.decision === "approved" && sub.technicalReview.revision === sub.revision;
        return <Card key={String(sub._id)}>
          <CardHeader title={company.displayName || company.legalName} description={`Stall ${stall.hall} / ${stall.stallNumber} · ${stall.areaSqm} m² · Revision ${sub.revision}`} actions={<Badge tone={verified || sub.status === "approved" ? "ok" : "warn"}>{sub.status === "approved" ? "Final approved" : verified ? "Awaiting admin approval" : sub.status === "submitted" ? "Needs review" : sub.status === "changes_requested" ? "Changes requested" : "Rejected"}</Badge>}/>
          <CardBody className="space-y-3">
            <div className="text-sm space-y-1"><p>Stall height: {data.heightFeet || "—"} ft</p><p>Fabricator: {data.fabricatorType === "self" ? "Self" : data.fabricator?.companyName || "—"}</p>{data.fabricatorType === "external" && <p>{data.fabricator?.contactName} · {data.fabricator?.phone} · {data.fabricator?.email}</p>}{data.notes && <p>Notes: {data.notes}</p>}</div>
            {data.designPdfAssetId && <a href={`/api/assets/${data.designPdfAssetId}`} className="font-semibold underline">Download submitted design PDF</a>}
            {sub.technicalReview && <p className="text-xs text-steel">{sub.technicalReview.byName} · {formatIST(sub.technicalReview.at)} {sub.technicalReview.reason}</p>}
            {sub.status === "submitted" && !verified && <ActionForm action={verifyDesignAction.bind(null, String(company._id), sub.revision, sub.version)}>
              <div className="grid gap-2 sm:grid-cols-2"><Select name="decision" aria-label="Technical decision" required defaultValue=""><option value="" disabled>Choose design decision</option><option value="approved">Verify design</option><option value="changes_requested">Request changes</option></Select><Textarea name="note" aria-label="Technical remarks" placeholder="Required for changes" maxLength={500} rows={2}/></div>
              <SubmitButton>Save Verification</SubmitButton>
            </ActionForm>}
          </CardBody>
        </Card>;
      })}
      {!rows.length && <p>No submitted designs yet.</p>}
    </div>
  </>;
}
