
import {
  Armchair,
  Table2,
  Lightbulb,
  Trash2,
  Plug,
  Info,
  Ruler,
} from "lucide-react";

import {
  Alert,
  Badge,
  Card,
  CardBody,
  CardHeader,
} from "@/components/ui";

import {
  shellFacilities,
  type ShellAllocation,
  type ShellBand,
} from "@/lib/calc";

import { cn } from "@/lib/utils";

const FACILITIES = [
  {
    key: "table",
    label: "Table",
    icon: Table2,
  },
  {
    key: "chair",
    label: "Chairs",
    icon: Armchair,
  },
  {
    key: "spotlight",
    label: "Spotlights",
    icon: Lightbulb,
  },
  {
    key: "dustbin",
    label: "Dustbin",
    icon: Trash2,
  },
  {
    key: "socket",
    label: "5A Socket",
    icon: Plug,
  },
] as const satisfies ReadonlyArray<{
  key: keyof ShellAllocation;
  label: string;
  icon: typeof Armchair;
}>;

interface ShellFacilitiesProps {
  stall: {
    areaSqm: number;
    scheme: string;
    shellAllocation: ShellAllocation | null;
  } | null;

  bands: ShellBand[];
  compact?: boolean;
}

export function ShellFacilities({
  stall,
  bands,
  compact = false,
}: ShellFacilitiesProps) {
  if (
    !stall ||
    stall.scheme !== "indoor_shell"
  ) {
    return null;
  }

  const result = shellFacilities(
    stall.areaSqm,
    bands,
    stall.shellAllocation,
  );

  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader
        title="Included Shell Scheme Facilities"
        description="Standard facilities included with your stall allocation."
        actions={
          result.status === "matched" &&
          result.provisional ? (
            <Badge tone="warn">
              Provisional
            </Badge>
          ) : result.status === "override" ? (
            <Badge tone="info">
              Allocated by Organizer
            </Badge>
          ) : null
        }
      />

      <CardBody
        className={cn(
          "min-w-0 space-y-4",
          compact && "space-y-3 p-3",
        )}
      >
        {/* Stall area summary */}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[3px] border border-line bg-mist/40 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <Ruler
              className="size-4 shrink-0 text-steel"
              aria-hidden="true"
            />

            <span className="text-xs font-medium text-steel">
              Allocated Stall Area
            </span>
          </div>

          <span className="tabular text-sm font-bold text-ink">
            {stall.areaSqm} m²
          </span>
        </div>

        {/* Allocation pending */}
        {result.status === "unmatched" ? (
          <Alert
            tone="warn"
            title="Allocation Pending"
          >
            The organizers will confirm the
            facilities for your stall size.
          </Alert>
        ) : result.status === "no_area" ? (
          <div className="rounded-[3px] border border-dashed border-line bg-mist/30 px-3 py-4">
            <p className="text-sm leading-relaxed text-steel">
              Add your stall area to see included
              facilities.
            </p>
          </div>
        ) : (
          <ul
            aria-label="Included stall facilities"
            className={cn(
              "grid min-w-0 grid-cols-2 gap-2.5",
              compact
                ? "sm:grid-cols-3"
                : "sm:grid-cols-3 xl:grid-cols-5",
            )}
          >
            {FACILITIES.map((facility) => {
              const Icon = facility.icon;

              const quantity =
                result.allocation[facility.key];

              return (
                <li
                  key={facility.key}
                  className={cn(
                    "min-w-0 rounded-[3px]",
                    "border border-line bg-white",
                    "transition-colors duration-150",
                    "hover:border-hazard/60",
                    compact ? "p-2.5" : "p-3.5",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={cn(
                        "flex shrink-0 items-center justify-center",
                        "rounded-[3px] bg-hazard-soft text-ink",
                        compact ? "size-8" : "size-9",
                      )}
                    >
                      <Icon
                        className="size-4"
                        aria-hidden="true"
                      />
                    </div>

                    <span
                      className={cn(
                        "tabular font-bold leading-none text-ink",
                        compact
                          ? "text-xl"
                          : "text-2xl",
                      )}
                    >
                      {quantity}
                    </span>
                  </div>

                  <p className="mt-2.5 break-words text-xs font-semibold leading-snug text-ink-2">
                    {facility.label}
                  </p>

                  {!compact ? (
                    <p className="mt-1 text-[10px] leading-snug text-steel">
                      Included
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        {/* Facility notes */}
        <div className="flex min-w-0 items-start gap-2.5 border-t border-line pt-3">
          <Info
            className="mt-0.5 size-4 shrink-0 text-steel"
            aria-hidden="true"
          />

          <div className="min-w-0 space-y-1 text-xs leading-relaxed text-steel">
            <p>
              The standard socket is for laptops,
              TVs and phones only.
            </p>

            <p>
              No credit is provided for unused
              included facilities.
            </p>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
