import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { Company, Stall, ModuleSubmission, Asset, Pass } from "@/server/models";
import { oid, resolveCompanyId } from "@/server/actor";
import { notFound } from "@/server/errors";
import { documentAvailability } from "@/server/services/clearance";
import { OfficialDocuments } from "./official-documents";
import { PageHeader } from "@/components/ui";
import { canDownloadShellSpecifications } from "@/lib/download-resources";
import { ShellSpecifications } from "./shell-specifications";
import { InvitationEditor } from "./invitation-editor";

export const metadata: Metadata = { title: "Downloads & Resources" };
export const dynamic = "force-dynamic";

export default async function DownloadsPage() {
  const actor = await requireExhibitorPage();
  const companyId = resolveCompanyId(actor);
  const eventId = oid(actor.eventId);
  const [company, stall, catalogue, availability, exitPass] = await Promise.all([
    Company.findOne({ _id: companyId, eventId }, { legalName: 1, displayName: 1 }).lean(),
    Stall.findOne({ eventId, companyId }, { hall: 1, stallNumber: 1, scheme: 1 }).lean(),
    ModuleSubmission.findOne({ eventId, companyId, module: "catalogue" }, { draft: 1, submitted: 1 }).lean(),
    documentAvailability(actor.eventId, companyId.toString()),
    Pass.findOne({ eventId, companyId, type: "exit" }, { status: 1, passNumber: 1, version: 1, approvedAt: 1 }).lean(),
  ]);
  if (!company) throw notFound("Company not found.");
  const logoId = (catalogue?.draft ?? catalogue?.submitted)?.logoAssetId;
  const logo = typeof logoId === "string" && /^[a-f0-9]{24}$/i.test(logoId)
    ? await Asset.findOne({ _id: oid(logoId), eventId, companyId, kind: "logo", deletedAt: null, scanStatus: { $ne: "infected" }, mime: { $in: ["image/png", "image/jpeg"] } }, { _id: 1 }).lean()
    : null;
  const companyName = company.displayName || company.legalName;
  const shell = canDownloadShellSpecifications(stall?.scheme);
  const bookingLabel = shell ? "Shell Scheme" : stall?.scheme === "indoor_bare" ? "Indoor Bare Space" : stall?.scheme === "outdoor_bare" ? "Outdoor Bare Space" : "Booking not allocated";
  return (
    <div className="min-w-0 space-y-6">
      <PageHeader title="Downloads & Resources" description="Access documents and promotional resources applicable to your exhibition booking." actions={<div className="text-xs leading-relaxed text-steel sm:text-right"><strong className="block text-ink">07–10 January 2027</strong>Baramunda Exhibition Ground, Bhubaneswar, Odisha</div>} />
      <section aria-label="Exhibitor details" className="flex flex-wrap items-center gap-4 rounded-lg border border-line bg-white p-4 sm:p-5">
        <div className="grid size-12 shrink-0 place-items-center rounded-lg bg-hazard-soft text-xl font-bold text-ink">{companyName.trim().charAt(0).toUpperCase()}</div>
        <div className="min-w-0 flex-1"><p className="break-words font-bold">{companyName}</p><p className="text-xs text-steel">{bookingLabel}</p></div>
        <div className="flex w-full flex-wrap gap-6 border-t border-line pt-3 sm:w-auto sm:border-0 sm:pt-0"><div><p className="text-xs text-steel">Hall</p><p className="break-all font-bold">{stall?.hall || "—"}</p></div><div><p className="text-xs text-steel">Stall No.</p><p className="break-all font-bold">{stall?.stallNumber || "—"}</p></div></div>
      </section>
      <section aria-label="Available Downloads" className="space-y-4">
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">Available Downloads</h2><span className="text-xs text-steel">{shell ? "2 resources" : "1 resource"}</span></div>
        <div className="grid min-w-0 items-start gap-5 xl:grid-cols-2">
          <InvitationEditor companyName={companyName} initialHall={stall?.hall ?? ""} initialStall={stall?.stallNumber ?? ""} savedLogoUrl={logo ? `/api/invitation-logo/${logo._id.toString()}` : null} />
          {shell && <ShellSpecifications />}
        </div>
      </section>
      <OfficialDocuments documents={availability.documents} exitPass={exitPass ? { id: exitPass._id.toString(), status: exitPass.status, number: exitPass.passNumber, version: exitPass.version, approvedAt: exitPass.approvedAt } : null} />
      <p className="border-t border-line pt-5 text-xs text-steel"><strong>Need assistance?</strong> For exhibition-related queries, visit the <a href="https://www.odishaminingexpo.com" target="_blank" rel="noopener noreferrer" className="font-semibold underline">official expo website</a>.</p>
    </div>
  );
}
