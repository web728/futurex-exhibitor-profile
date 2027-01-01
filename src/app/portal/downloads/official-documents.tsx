import Link from "next/link";
import { Download, FileText, Eye } from "lucide-react";
import { Badge, buttonVariants } from "@/components/ui";
import { formatISTDate } from "@/lib/dates";
import type { IssuedDocument } from "@/server/services/clearance";

const NAMES = { possession: "Stall Possession Authorization", bonafide: "Bonafide Exhibitor Certificate" } as const;

interface ExitDocument {
  id: string;
  status: string;
  number: string;
  version: number;
  approvedAt: Date | null;
}

export function OfficialDocuments({ documents, exitPasses }: { documents: IssuedDocument[]; exitPasses: ExitDocument[] }) {

  const entries = [
    ...documents.map(d => ({ ...d, name: NAMES[d.kind], href: `/api/documents/${d.kind}`, pendingHref: d.kind === "possession" ? "/portal/possession" : null, pendingText: d.kind === "possession" ? "Open Authorization Form" : "Awaiting organizer release", status: d.available ? "Issued" : "Pending" })),
    ...(exitPasses.length ? exitPasses : [null]).map(exitPass => {
      const exitAvailable = exitPass?.status === "approved";
      return { kind: exitPass ? `exit-${exitPass.id}` : "exit", name: "Exit Gate Pass", available: exitAvailable, number: exitPass ? `${exitPass.number}${exitPass.version ? ` · V${exitPass.version}` : ""}` : null, issuedAt: exitPass?.approvedAt ?? null, href: exitPass ? `/api/passes/${exitPass.id}/pdf` : "", pendingHref: exitPass ? `/portal/passes/${exitPass.id}` : "/portal/passes/exit", pendingText: exitPass ? "Open Exit Gate Pass" : "Prepare Exit Gate Pass", status: exitAvailable ? "Approved" : exitPass?.status === "submitted" ? "Awaiting approval" : exitPass?.status === "revoked" ? "Revoked" : exitPass?.status === "changes_requested" ? "Changes requested" : exitPass?.status === "rejected" ? "Rejected" : "Pending" };
    }),
  ];
  return (
    <section id="official-documents" aria-labelledby="official-documents-title" className="scroll-mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="official-documents-title" className="text-lg font-bold">Official Exhibition Documents</h2>
        <span className="text-xs text-steel">{entries.filter(d => d.available).length} of {entries.length} issued</span>
      </div>
      <p className="text-sm text-steel">Official PDFs become available after organizer approval or release.</p>
      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        {entries.map(d => (
          <article key={d.kind} className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-white p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-md bg-hazard-soft"><FileText className="size-5" aria-hidden="true" /></div>
              <div className="min-w-0 flex-1 space-y-2">
                <h3 className="break-words font-bold">{d.name}</h3>
                {d.available ? <Badge tone="ok">{d.status}</Badge> : <Badge>{d.status}</Badge>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-xs">
              <div><p className="text-steel">Document Number</p><p className="break-all font-semibold">{d.available ? d.number ?? "—" : "—"}</p></div>
              <div><p className="text-steel">Issue Date</p><p className="font-semibold">{d.available ? formatISTDate(d.issuedAt) : "—"}</p></div>
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-2">
              {d.available ? <>
                <a href={`${d.href}?inline=1`} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}><Eye className="size-4" /> View PDF</a>
                <a href={d.href} className={buttonVariants({ variant: "dark", size: "sm" })}><Download className="size-4" /> Download PDF</a>
              </> : d.pendingHref ? <Link href={d.pendingHref} className={buttonVariants({ variant: "outline", size: "sm" })}>{d.pendingText}</Link> : <p className="text-xs text-steel">{d.pendingText}</p>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
