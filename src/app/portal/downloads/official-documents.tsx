import Link from "next/link";
import { Download, FileText, Eye } from "lucide-react";
import { Badge, buttonVariants } from "@/components/ui";
import { formatISTDate } from "@/lib/dates";
import type { IssuedDocument } from "@/server/services/clearance";

const NAMES = { possession: "Stall Possession Authorization", bonafide: "Bonafide Exhibitor Certificate" } as const;

export function OfficialDocuments({ documents }: { documents: IssuedDocument[] }) {
  return (
    <section id="official-documents" aria-labelledby="official-documents-title" className="scroll-mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="official-documents-title" className="text-lg font-bold">Official Exhibition Documents</h2>
        <span className="text-xs text-steel">{documents.filter(d => d.available).length} of {documents.length} issued</span>
      </div>
      <p className="text-sm text-steel">Official PDFs become available after organizer approval or release.</p>
      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        {documents.map(d => (
          <article key={d.kind} className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-white p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-md bg-hazard-soft"><FileText className="size-5" aria-hidden="true" /></div>
              <div className="min-w-0 flex-1 space-y-2">
                <h3 className="break-words font-bold">{NAMES[d.kind]}</h3>
                {d.available ? <Badge tone="ok">Issued</Badge> : <Badge>Pending</Badge>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-xs">
              <div><p className="text-steel">Document Number</p><p className="break-all font-semibold">{d.available ? d.number ?? "—" : "—"}</p></div>
              <div><p className="text-steel">Issue Date</p><p className="font-semibold">{d.available ? formatISTDate(d.issuedAt) : "—"}</p></div>
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-2">
              {d.available ? <>
                <a href={`/api/documents/${d.kind}?inline=1`} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}><Eye className="size-4" /> View PDF</a>
                <a href={`/api/documents/${d.kind}`} className={buttonVariants({ variant: "dark", size: "sm" })}><Download className="size-4" /> Download PDF</a>
              </> : d.kind === "possession" ? <Link href="/portal/possession" className={buttonVariants({ variant: "outline", size: "sm" })}>Open Authorization Form</Link> : <p className="text-xs text-steel">Awaiting organizer release</p>}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
