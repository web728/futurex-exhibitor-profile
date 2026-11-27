import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { requireAdminPage } from "@/server/session";
import { verifyPass } from "@/server/services/passes";
import { Button, Card, CardBody, Field, Input, KeyValue, PageHeader, Table, Td, Th } from "@/components/ui";
import { PASS_TYPE_LABELS, SCHEME_LABELS } from "@/lib/constants";
import { formatIST } from "@/lib/dates";
import type { PassDraft } from "@/lib/schemas";

export const metadata: Metadata = { title: "Verify Pass", referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const checked = sp.n && sp.v && sp.t;
  const result = checked ? await verifyPass(actor, sp.n!, Number(sp.v), sp.t!) : null;
  return (
    <>
      <PageHeader title="Verify Pass" description="Scan a pass QR code with a phone camera while signed in, or enter the details. Only organizer staff can verify; there is no public verification page." />
      {result ? (
        <Card className={result.valid ? "border-4 border-ok" : "border-4 border-bad"}>
          <CardBody>
            <div className="flex items-center gap-3">
              {result.valid ? <CheckCircle2 className="size-12 text-ok" aria-hidden /> : <XCircle className="size-12 text-bad" aria-hidden />}
              <div>
                <p className="font-display text-4xl uppercase">{result.valid ? "Valid" : "Not valid"}</p>
                {!result.valid ? <p className="font-semibold text-bad">{result.reason}</p> : null}
              </div>
            </div>
            {result.pass ? (
              <div className="mt-4 space-y-4">
                <KeyValue
                  items={[
                    ["Pass", `${result.pass.passNumber} · ${PASS_TYPE_LABELS[result.pass.type]} · current version ${result.pass.version}`],
                    ["Exhibitor", result.company ? result.company.displayName || result.company.legalName : "—"],
                    ...(result.valid && result.stall ? ([["Stall", `${result.stall.hall}/${result.stall.stallNumber} · ${SCHEME_LABELS[result.stall.scheme]}`]] as [string, string][]) : []),
                    ["Approved", result.pass.approvedAt ? `${formatIST(result.pass.approvedAt)} by ${result.pass.approvedByName}` : "—"],
                  ]}
                />
                {result.valid ? (
                  <Table>
                    <thead>
                      <tr>
                        <Th>Item</Th>
                        <Th>Qty</Th>
                        <Th>Unit</Th>
                        <Th>Serial</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {((result.pass.submitted as PassDraft | null)?.items ?? []).map((i, idx) => (
                        <tr key={idx}>
                          <Td>{i.description}</Td>
                          <Td>{i.qty}</Td>
                          <Td>{i.unit}</Td>
                          <Td>{i.serial || "—"}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                ) : null}
                <Link className="underline" href={`/admin/passes/${result.pass._id}`}>
                  Open Pass Record
                </Link>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}
      <form className="mt-6 grid max-w-2xl gap-3 sm:grid-cols-[1fr_100px]">
        <Field label="Pass Number" htmlFor="n">
          <Input id="n" name="n" defaultValue={sp.n} placeholder="OMIE27-ME-0001" />
        </Field>
        <Field label="Version" htmlFor="v">
          <Input id="v" name="v" inputMode="numeric" defaultValue={sp.v} />
        </Field>
        <Field label="Token (from QR)" htmlFor="t" className="sm:col-span-2">
          <Input id="t" name="t" defaultValue={sp.t} />
        </Field>
        <Button type="submit" variant="dark" className="w-fit">
          Verify
        </Button>
      </form>
    </>
  );
}
