import type { Metadata } from "next";
import { requireAdminPage } from "@/server/session";
import { REPORTS } from "@/server/reports/definitions";
import { Company } from "@/server/models";
import { oid } from "@/server/actor";
import { Alert, Button, Card, CardBody, CardHeader, Checkbox, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Reports and Exports" };
export const dynamic = "force-dynamic";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const ids = (Array.isArray(sp.ids) ? sp.ids : sp.ids ? [sp.ids] : []).filter((i) => /^[a-f0-9]{24}$/.test(i)).slice(0, 1000);
  const selected = ids.length ? await Company.find({ _id: { $in: ids.map(oid) }, eventId: oid(actor.eventId) }, { legalName: 1, displayName: 1 }).lean() : [];
  return (
    <>
      <PageHeader title="Reports and Exports" description="Excel and PDF reports for one exhibitor, a selection or everyone. All exports are audited." />
      {selected.length ? (
        <Alert tone="info" className="mb-6" title={`${selected.length} exhibitor(s) selected from the exhibitor list`}>
          {selected
            .slice(0, 12)
            .map((c) => c.displayName || c.legalName)
            .join(", ")}
          {selected.length > 12 ? ` and ${selected.length - 12} more` : ""}
        </Alert>
      ) : (
        <Alert tone="info" className="mb-6">
          To report on a selection, tick exhibitors in the Exhibitors list and choose “Report on selected”. Individual reports are also available on each exhibitor page.
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((r) => (
          <Card key={r.key}>
            <CardHeader title={r.title} description={r.description} />
            <CardBody>
              <form method="post" action="/api/reports" className="space-y-3">
                <input type="hidden" name="key" value={r.key} />
                {selected.map((c) => (
                  <input key={c._id.toString()} type="hidden" name="ids" value={c._id.toString()} />
                ))}
                <fieldset className="flex flex-wrap gap-4 text-sm">
                  <legend className="sr-only">Scope</legend>
                  <label className="flex items-center gap-1.5">
                    <input type="radio" name="scope" value="consolidated" defaultChecked={!selected.length} className="accent-ink" /> All Exhibitors
                  </label>
                  <label className={`flex items-center gap-1.5 ${selected.length ? "" : "opacity-50"}`}>
                    <input type="radio" name="scope" value="selected" defaultChecked={!!selected.length} disabled={!selected.length} className="accent-ink" /> Selected ({selected.length})
                  </label>
                </fieldset>
                <div className="flex gap-2">
                  <Button type="submit" name="format" value="xlsx" variant="dark" size="sm">
                    Excel
                  </Button>
                  <Button type="submit" name="format" value="pdf" variant="outline" size="sm">
                    PDF
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        ))}
        <Card className="border-t-4 border-t-hazard">
          <CardHeader title="Media ZIP Export" description="Company-wise folders with submitted logos, brochures, videos, product photos and design PDFs, plus a manifest." />
          <CardBody>
            <form method="post" action="/api/exports/media" className="space-y-3">
              {selected.map((c) => (
                <input key={c._id.toString()} type="hidden" name="ids" value={c._id.toString()} />
              ))}
              <input type="hidden" name="scope" value={selected.length ? "selected" : "all"} />
              <Checkbox id="onlyConsented" name="onlyConsented" defaultChecked label="Only include marketing assets of companies that gave publication consent" />
              <Button type="submit" variant="dark" size="sm">
                Download ZIP ({selected.length ? `${selected.length} selected` : "all"})
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
