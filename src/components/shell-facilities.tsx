import { Alert, Badge, Card, CardBody, CardHeader } from "@/components/ui";
import { shellFacilities, type ShellAllocation, type ShellBand } from "@/lib/calc";

const LABELS: [keyof ShellAllocation, string][] = [
  ["table", "Table"],
  ["chair", "Chairs"],
  ["spotlight", "Spotlights"],
  ["dustbin", "Dustbin"],
  ["socket", "5A Socket"],
];

export function ShellFacilities({
  stall,
  bands,
}: {
  stall: { areaSqm: number; scheme: string; shellAllocation: ShellAllocation | null } | null;
  bands: ShellBand[];
  compact?: boolean;
}) {
  if (!stall || stall.scheme !== "indoor_shell") return null;
  const r = shellFacilities(stall.areaSqm, bands, stall.shellAllocation);
  return (
    <Card>
      <CardHeader
        title="Included Shell Scheme Facilities"
        description={`${stall.areaSqm} m² · No credit for unused items`}
        actions={r.status === "matched" && r.provisional ? <Badge tone="warn">Provisional</Badge> : r.status === "override" ? <Badge tone="info">Allocated by Organizer</Badge> : null}
      />
      <CardBody>
        {r.status === "unmatched" ? (
          <Alert tone="warn" title="Allocation pending">
            The organizers will confirm the facilities for your stall size.
          </Alert>
        ) : r.status === "no_area" ? (
          <p className="text-sm text-steel">Add your stall area to see facilities.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {LABELS.map(([k, label]) => (
              <li key={k} className="flex items-baseline gap-1.5 border border-line px-3 py-1.5 text-sm">
                <span className="tabular text-base font-bold">{r.allocation[k]}</span>
                <span className="text-steel">{label}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-steel">The standard socket is for laptops, TVs and phones only.</p>
      </CardBody>
    </Card>
  );
}
