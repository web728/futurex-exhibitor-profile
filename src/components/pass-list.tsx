
import Link from "next/link";

import {
  ArrowUpRight,
  Download,
  FileText,
  Eye,
} from "lucide-react";

import {
  Badge,
  EmptyState,
  Table,
  Td,
  Th,
  buttonVariants,
} from "@/components/ui";

import { PassStatusBadge } from "@/components/status-badge";
import { formatIST } from "@/lib/dates";

import type { PassDoc } from "@/server/models";

import { cn } from "@/lib/utils";

const pdfActionClass = cn(
  buttonVariants({
    variant: "outline",
    size: "sm",
  }),
  "h-auto min-h-8 gap-1.5",
  "whitespace-nowrap px-2.5 py-1.5",
  "text-xs leading-snug",
);

export function PassTable({
  passes,
}: {
  passes: PassDoc[];
}) {
  if (!passes.length) {
    return (
      <EmptyState title="No passes yet">
        Your created passes will appear here
        along with their approval status.
      </EmptyState>
    );
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-[3px] border border-line bg-white">

      <Table
        aria-label="Exhibitor passes"
        className="min-w-[720px]"
      >
        <thead>
          <tr>
            <Th className="min-w-[210px]">
              Pass Number
            </Th>

            <Th className="w-24">
              Version
            </Th>

            <Th className="min-w-[130px]">
              Status
            </Th>

            <Th className="min-w-[170px]">
              Submitted
            </Th>

            <Th className="min-w-[190px] text-right">
              PDF Actions
            </Th>
          </tr>
        </thead>

        <tbody>
          {passes.map((pass) => {
            const passId =
              pass._id.toString();

            const href =
              `/portal/passes/${passId}`;

            const pdfHref =
              `/api/passes/${passId}/pdf`;

            const approved =
              pass.status === "approved";

            return (
              <tr
                key={passId}
                className="group transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0"
              >
                {/* Pass number */}
                <Td className="align-middle">
                  <Link
                    href={href}
                    className="flex min-w-0 items-center gap-2.5 text-ink no-underline"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[3px] border border-line bg-mist/50 transition-colors duration-150 group-hover:bg-hazard-soft">
                      <FileText
                        className="size-4 text-steel"
                        aria-hidden="true"
                      />
                    </span>

                    <span className="min-w-0">
                      <span className="tabular block break-words text-sm font-semibold leading-snug">
                        {pass.passNumber}
                      </span>

                      <span className="mt-1 flex items-center gap-1 text-[10px] font-medium leading-snug text-steel">
                        {[(pass.submitted ?? pass.draft)?.vehicleType, (pass.submitted ?? pass.draft)?.vehicleNumber].filter(Boolean).join(" · ") || "Vehicle details pending"}
                      </span>
                      <span className="mt-1 flex items-center gap-1 text-[10px] font-medium leading-snug text-steel">
                        Open Pass

                        <ArrowUpRight
                          className="size-3"
                          aria-hidden="true"
                        />
                      </span>
                    </span>
                  </Link>
                </Td>

                {/* Revision version */}
                <Td className="align-middle">
                  {pass.version ? (
                    <Badge tone="neutral">
                      V{pass.version}
                    </Badge>
                  ) : (
                    <span className="text-xs text-steel">
                      —
                    </span>
                  )}
                </Td>

                {/* Approval status */}
                <Td className="align-middle">
                  <PassStatusBadge
                    status={pass.status}
                  />
                </Td>

                {/* Submission timestamp */}
                <Td className="tabular whitespace-nowrap align-middle text-xs text-ink-2">
                  {pass.submittedAt
                    ? formatIST(pass.submittedAt)
                    : "—"}
                </Td>

                {/* PDF actions */}
                <Td className="text-right align-middle">
                  {approved ? (
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <a
                        href={`${pdfHref}?inline=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={pdfActionClass}
                        aria-label={`View pass ${pass.passNumber}`}
                      >
                        <Eye
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />

                        View
                      </a>

                      <a
                        href={pdfHref}
                        className={cn(
                          pdfActionClass,
                          "border-ink bg-ink text-white",
                          "hover:border-ink-2 hover:bg-ink-2 hover:text-white",
                        )}
                        aria-label={`Download pass ${pass.passNumber}`}
                      >
                        <Download
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />

                        Download
                      </a>
                    </div>
                  ) : (
                    <span className="text-xs leading-relaxed text-steel">
                      Not available
                    </span>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      {/* Compact table footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-mist/30 px-4 py-3">
        <p className="text-xs font-medium text-steel">
          Showing{" "}
          <span className="tabular font-semibold text-ink">
            {passes.length}
          </span>{" "}
          {passes.length === 1
            ? "pass"
            : "passes"}
        </p>

        <p className="text-[11px] text-steel">
          PDF available for approved passes only.
        </p>
      </div>
    </div>
  );
}
