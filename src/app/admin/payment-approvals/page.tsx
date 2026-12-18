import Link from "next/link";
import { requireAdminPage } from "@/server/session";
import { paymentQueue } from "@/server/services/department";
import { clearanceAction } from "@/app/actions/admin";
import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/form-bits";
import { Card, CardBody, CardHeader, PageHeader, Badge } from "@/components/ui";
import { formatIST } from "@/lib/dates";

export default async function PaymentApprovalsPage() {
  const actor = await requireAdminPage();
  const rows = (await paymentQueue(actor)).filter(r => !r.clearance?.fullPayment?.value && r.clearance?.paymentReview);
  return <>
    <PageHeader title="Payment Approvals" description="Approve payments verified by Accounts Team, or confirm full payment yourself if the team is unavailable."/>
    <div className="space-y-3">
      {rows.map(({company, clearance}) => {
        const review = clearance!.paymentReview!;
        const ready = review.status === "verified";
        return <Card key={String(company._id)}>
          <CardHeader title={company.displayName || company.legalName} actions={<Badge tone={ready ? "ok" : "warn"}>{ready ? "Ready for final approval" : review.status === "requested" ? "Awaiting Accounts" : "Payment not confirmed"}</Badge>}/>
          <CardBody className="space-y-3">
            <p className="text-sm">{review.byName} · {formatIST(review.at)} {review.note}</p>
            <Link href={`/admin/exhibitors/${company._id}`} className="underline text-sm">Open exhibitor</Link>
            <ActionForm action={clearanceAction.bind(null, String(company._id), "fullPayment", true)} confirm={ready ? "Confirm final payment approval?" : "Have you independently confirmed full payment was received? This records final approval."}><SubmitButton>{ready ? "Final Approve Payment" : "Approve Payment Directly"}</SubmitButton></ActionForm>
          </CardBody>
        </Card>;
      })}
      {!rows.length && <p>No pending payment requests. You can also approve payment directly from an exhibitor’s Clearances section.</p>}
    </div>
  </>;
}
