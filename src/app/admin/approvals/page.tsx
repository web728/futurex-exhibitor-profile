import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/server/session";
import { approvalQueue } from "@/server/services/dashboard";
import { Badge, Card, CardBody, CardHeader, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { MODULE_LABELS, MODULE_PATHS, PASS_TYPE_LABELS } from "@/lib/constants";
import { formatIST } from "@/lib/dates";

export const metadata: Metadata = { title: "Approvals" };
export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  const actor = await requireAdminPage();
  const q = await approvalQueue(actor);
  return (
    <>
      <PageHeader title="Approvals" description="Oldest first." />
      <div className="space-y-6">
        <Card>
          <CardHeader title={`Forms Awaiting Approval (${q.modules.length})`} description="Stall designs and stall possession authorizations." />
          <CardBody className="p-0">
            {q.modules.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Exhibitor</Th>
                    <Th>Form</Th>
                    <Th>Revision</Th>
                    <Th>Submitted</Th>
                    <Th>Flags</Th>
                  </tr>
                </thead>
                <tbody>
                  {q.modules.map((m) => (
                    <tr key={m.id}>
                      <Td>
                        <Link className="font-semibold underline" href={`/admin/exhibitors/${m.companyId}/${MODULE_PATHS[m.module]}`}>
                          {m.companyName}
                        </Link>
                      </Td>
                      <Td>{MODULE_LABELS[m.module]}</Td>
                      <Td className="tabular">{m.revision}</Td>
                      <Td>{formatIST(m.submittedAt)}</Td>
                      <Td>{m.flags ? <Badge tone="warn">{m.flags}</Badge> : "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <div className="p-5">
                <EmptyState title="Nothing waiting" />
              </div>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={`Passes Awaiting Approval (${q.passes.length})`} />
          <CardBody className="p-0">
            {q.passes.length ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Pass</Th>
                    <Th>Type</Th>
                    <Th>Exhibitor</Th>
                    <Th>Version</Th>
                    <Th>Submitted</Th>
                    <Th>Warnings</Th>
                  </tr>
                </thead>
                <tbody>
                  {q.passes.map((p) => (
                    <tr key={p.id}>
                      <Td>
                        <Link className="font-semibold underline" href={`/admin/passes/${p.id}`}>
                          {p.passNumber}
                        </Link>
                      </Td>
                      <Td>{PASS_TYPE_LABELS[p.type]}</Td>
                      <Td>{p.companyName}</Td>
                      <Td className="tabular">{p.version}</Td>
                      <Td>{formatIST(p.submittedAt)}</Td>
                      <Td>{p.warnings ? <Badge tone="warn">{p.warnings}</Badge> : "—"}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <div className="p-5">
                <EmptyState title="Nothing waiting" />
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
