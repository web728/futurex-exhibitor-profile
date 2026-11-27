import Link from "next/link";
import { EmptyState, Table, Td, Th } from "@/components/ui";
import { PassStatusBadge } from "@/components/status-badge";
import { formatIST } from "@/lib/dates";
import type { PassDoc } from "@/server/models";

export function PassTable({ passes }: { passes: PassDoc[] }) {
  if (!passes.length) return <EmptyState title="No passes yet" />;
  return (
    <Table>
      <thead>
        <tr>
          <Th>Pass Number</Th>
          <Th>Version</Th>
          <Th>Status</Th>
          <Th>Submitted</Th>
          <Th className="text-right">Pass</Th>
        </tr>
      </thead>
      <tbody>
        {passes.map((p) => (
          <tr key={p._id.toString()}>
            <Td className="font-semibold tabular">
              <Link href={`/portal/passes/${p._id}`} className="underline">
                {p.passNumber}
              </Link>
            </Td>
            <Td className="tabular">{p.version || "—"}</Td>
            <Td>
              <PassStatusBadge status={p.status} />
            </Td>
            <Td className="whitespace-nowrap">{formatIST(p.submittedAt)}</Td>
            <Td className="text-right">
              {p.status === "approved" ? (
                <span className="inline-flex gap-3">
                  <a href={`/api/passes/${p._id}/pdf?inline=1`} target="_blank" rel="noopener" className="underline">
                    View
                  </a>
                  <a href={`/api/passes/${p._id}/pdf`} className="underline">
                    Download
                  </a>
                </span>
              ) : (
                <span className="text-steel">—</span>
              )}
            </Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
