
import type { Metadata } from "next";
import Link from "next/link";

import {
  FileSpreadsheet,
  FileText,
  FileArchive,
  Download,
  Users,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { REPORTS } from "@/server/reports/definitions";
import { Company } from "@/server/models";
import { oid } from "@/server/actor";

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  PageHeader,
  buttonVariants,
} from "@/components/ui";

import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Reports and Exports",
};

export const dynamic = "force-dynamic";

interface ReportsPageProps {
  searchParams: Promise<
    Record<string, string | string[] | undefined>
  >;
}

const exportButtonClass = cn(
  "h-auto min-h-10 min-w-0",
  "whitespace-normal px-3 py-2",
  "text-xs leading-snug",
);

const scopeOptionClass = cn(
  "flex min-h-10 min-w-0 cursor-pointer",
  "items-center gap-2.5",
  "rounded-[3px] border border-line",
  "bg-white px-3 py-2.5",
  "text-xs font-medium leading-relaxed",
  "transition-colors duration-150",
  "hover:border-steel",
  "has-checked:border-hazard",
  "has-checked:bg-hazard-soft/40",
);

export default async function ReportsPage({
  searchParams,
}: ReportsPageProps) {
  const actor = await requireAdminPage();
  const sp = await searchParams;

  const rawIds = Array.isArray(sp.ids)
    ? sp.ids
    : sp.ids
      ? [sp.ids]
      : [];

  // Validate and remove duplicate company IDs.
  const ids = [
    ...new Set(
      rawIds.filter((id) =>
        /^[a-f0-9]{24}$/.test(id),
      ),
    ),
  ].slice(0, 1000);

  // Skip the company query when no selection exists.
  const selected = ids.length
    ? await Company.find(
        {
          _id: {
            $in: ids.map(oid),
          },
          eventId: oid(actor.eventId),
        },
        {
          legalName: 1,
          displayName: 1,
        },
      ).lean()
    : [];

  const selectedIds = selected.map(
    (company) => company._id.toString(),
  );

  const selectedCount = selectedIds.length;
  const hasSelection = selectedCount > 0;

  return (
    <div className="min-w-0">
      <PageHeader
        title="Reports and Exports"
        description="Generate Excel, PDF and media exports for exhibition operations. All exports are audited."
        actions={
          <Link
            href="/admin/exhibitors"
            className={cn(
              buttonVariants({
                variant: "outline",
              }),
              "h-auto min-h-10 w-full",
              "whitespace-normal py-2 sm:w-auto",
            )}
          >
            <Users
              className="size-4 shrink-0"
              aria-hidden="true"
            />

            Exhibitor List
          </Link>
        }
      />

      <div className="space-y-5 sm:space-y-6">
        {/* Export selection */}
        {hasSelection ? (
          <Alert
            tone="info"
            title={`${selectedCount} ${
              selectedCount === 1
                ? "exhibitor"
                : "exhibitors"
            } selected`}
          >
            <p className="break-words leading-relaxed">
              {selected
                .slice(0, 12)
                .map(
                  (company) =>
                    company.displayName ||
                    company.legalName,
                )
                .join(", ")}

              {selectedCount > 12
                ? ` and ${selectedCount - 12} more`
                : ""}
            </p>

            <Link
              href="/admin/reports"
              className="mt-2 inline-block text-xs font-semibold underline underline-offset-4"
            >
              Clear Selection
            </Link>
          </Alert>
        ) : (
          <Alert
            tone="info"
            title="Report Scope"
          >
            To export selected exhibitors, select
            companies from the{" "}

            <Link
              href="/admin/exhibitors"
              className="font-semibold underline underline-offset-4"
            >
              Exhibitors list
            </Link>

            {" "}and choose Report on Selected.
            Individual reports are also available
            on each exhibitor page.
          </Alert>
        )}

        {/* Report cards */}
        <section
          aria-label="Available reports"
          className={cn(
            "grid min-w-0 items-stretch gap-4",
            "md:grid-cols-2",
            "2xl:grid-cols-3",
          )}
        >
          {REPORTS.map((report) => (
            <Card
              key={report.key}
              className="flex h-full min-w-0 flex-col"
            >
              <CardHeader
                title={
                  <span className="flex items-start gap-2.5">
                    <FileText
                      className="mt-0.5 size-[18px] shrink-0 text-steel"
                      aria-hidden="true"
                    />

                    <span className="min-w-0 break-words">
                      {report.title}
                    </span>
                  </span>
                }
                description={report.description}
                className="flex-1"
              />

              <CardBody className="mt-auto">
                <form
                  method="post"
                  action="/api/reports"
                  className="min-w-0 space-y-4"
                >
                  <input
                    type="hidden"
                    name="key"
                    value={report.key}
                  />

                  {selectedIds.map((id) => (
                    <input
                      key={id}
                      type="hidden"
                      name="ids"
                      value={id}
                    />
                  ))}

                  <fieldset className="min-w-0">
                    <legend className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-steel">
                      Export Scope
                    </legend>

                    <div className="grid gap-2">
                      <label className={scopeOptionClass}>
                        <input
                          type="radio"
                          name="scope"
                          value="consolidated"
                          defaultChecked={!hasSelection}
                          className="size-4 shrink-0 accent-ink"
                        />

                        <span className="min-w-0">
                          All Exhibitors
                        </span>
                      </label>

                      <label
                        className={cn(
                          scopeOptionClass,
                          !hasSelection &&
                            "cursor-not-allowed bg-mist/50 opacity-60",
                        )}
                      >
                        <input
                          type="radio"
                          name="scope"
                          value="selected"
                          defaultChecked={hasSelection}
                          disabled={!hasSelection}
                          className="size-4 shrink-0 accent-ink"
                        />

                        <span className="min-w-0">
                          Selected ({selectedCount})
                        </span>
                      </label>
                    </div>
                  </fieldset>

                  {/* Export buttons */}
                  <div className="grid grid-cols-2 gap-2 border-t border-line pt-4">
                    <Button
                      type="submit"
                      name="format"
                      value="xlsx"
                      variant="dark"
                      size="sm"
                      className={exportButtonClass}
                    >
                      <FileSpreadsheet
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />

                      Excel
                    </Button>

                    <Button
                      type="submit"
                      name="format"
                      value="pdf"
                      variant="outline"
                      size="sm"
                      className={exportButtonClass}
                    >
                      <FileText
                        className="size-4 shrink-0"
                        aria-hidden="true"
                      />

                      PDF
                    </Button>
                  </div>
                </form>
              </CardBody>
            </Card>
          ))}

          {/* Media archive */}
          <Card className="flex h-full min-w-0 flex-col border-t-4 border-t-hazard">
            <CardHeader
              title={
                <span className="flex items-center gap-2.5">
                  <FileArchive
                    className="size-[18px] shrink-0 text-steel"
                    aria-hidden="true"
                  />

                  Media ZIP Export
                </span>
              }
              description="Company-wise folders containing submitted logos, brochures, videos, product photos and design PDFs, plus a manifest."
              actions={
                <Badge tone="neutral">
                  ZIP
                </Badge>
              }
              className="flex-1"
            />

            <CardBody className="mt-auto">
              <form
                method="post"
                action="/api/exports/media"
                className="min-w-0 space-y-4"
              >
                {selectedIds.map((id) => (
                  <input
                    key={id}
                    type="hidden"
                    name="ids"
                    value={id}
                  />
                ))}

                <input
                  type="hidden"
                  name="scope"
                  value={
                    hasSelection
                      ? "selected"
                      : "all"
                  }
                />

                <div className="rounded-[3px] border border-line bg-mist/40 p-3.5">
                  <Checkbox
                    id="onlyConsented"
                    name="onlyConsented"
                    defaultChecked
                    label="Only include marketing assets of companies that gave publication consent"
                  />
                </div>

                <p className="text-xs leading-relaxed text-steel">
                  Export scope:{" "}
                  <span className="font-semibold text-ink-2">
                    {hasSelection
                      ? `${selectedCount} selected`
                      : "All exhibitors"}
                  </span>
                </p>

                <div className="border-t border-line pt-4">
                  <Button
                    type="submit"
                    variant="dark"
                    size="sm"
                    className={cn(
                      exportButtonClass,
                      "w-full",
                    )}
                  >
                    <Download
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Download ZIP
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        </section>

        <p className="text-xs leading-relaxed text-steel">
          Large reports and media archives may take
          longer to generate depending on the number
          of exhibitors and submitted files.
        </p>
      </div>
    </div>
  );
}
