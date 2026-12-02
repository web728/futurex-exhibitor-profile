import type { Metadata } from "next";
import Link from "next/link";
import { requireExhibitorPage } from "@/server/session";
import { documentAvailability } from "@/server/services/clearance";
import { Badge, PageHeader, Table, Td, Th } from "@/components/ui";
import { formatISTDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Documents" };
export const dynamic = "force-dynamic";

const NAMES = { possession: "Stall Possession Authorization", bonafide: "Bonafide Exhibitor Certificate" } as const;

export default async function DocumentsPage() {
  const actor = await requireExhibitorPage();
  const { documents } = await documentAvailability(actor.eventId, actor.companyId!);
  return (
    <>
      <PageHeader title="Documents" description="Submit your stall possession details at any time before the deadline. Official documents become available after organizer approval or release." />
      <Table>
        <thead>
          <tr>
            <Th>Document</Th>
            <Th>Document Number</Th>
            <Th>Status</Th>
            <Th>Issue Date</Th>
            <Th className="text-right">Actions</Th>
          </tr>
        </thead>
        <tbody>
          {documents.map((d) => (
            <tr key={d.kind}>
              <Td className="font-semibold">{NAMES[d.kind]}</Td>
              <Td className="tabular">{d.available ? d.number : "—"}</Td>
              <Td>{d.available ? <Badge tone="ok">Issued</Badge> : <Badge>Pending</Badge>}</Td>
              <Td className="whitespace-nowrap">{d.available ? formatISTDate(d.issuedAt) : "—"}</Td>
              <Td className="text-right">
                {d.available ? (
                  <span className="inline-flex gap-3">
                    <a href={`/api/documents/${d.kind}?inline=1`} target="_blank" rel="noopener" className="underline">
                      View
                    </a>
                    <a href={`/api/documents/${d.kind}`} className="underline">
                      Download
                    </a>
                  </span>
                ) : (
                  d.kind === "possession" ? (
                    <Link href="/portal/possession" className="underline underline-offset-4">Open Authorization Form</Link>
                  ) : (
                    <span className="text-steel">Awaiting organizer release</span>
                  )
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
