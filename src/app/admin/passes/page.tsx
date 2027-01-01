
import type { Metadata } from "next";
import Link from "next/link";

import {
  ScanLine,
  Search,
  RotateCcw,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { listPassesAdmin } from "@/server/services/passes";

import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  PageHeader,
  Select,
  Table,
  Td,
  Th,
  buttonVariants,
} from "@/components/ui";

import { PassStatusBadge } from "@/components/status-badge";

import {
  PASS_TYPES,
  PASS_TYPE_LABELS,
} from "@/lib/constants";

import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Passes",
};

export const dynamic = "force-dynamic";

const PASS_STATUSES = [
  ["draft", "Draft"],
  ["submitted", "Submitted"],
  ["approved", "Approved"],
  ["changes_requested", "Changes Requested"],
  ["rejected", "Rejected"],
  ["revoked", "Revoked"],
] as const;

interface AdminPassesPageProps {
  searchParams: Promise<
    Record<string, string | undefined>
  >;
}

const tableRowClass =
  "transition-colors duration-150 hover:bg-mist/40 [&:last-child>td]:border-b-0";

export default async function AdminPassesPage({
  searchParams,
}: AdminPassesPageProps) {
  const actor = await requireAdminPage();
  const sp = await searchParams;

  const requestedPage = Number(sp.page);

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage >= 1
      ? requestedPage
      : 1;

  const selectedType =
    PASS_TYPES.find((type) => type === sp.type) ?? "";

  const selectedStatus =
    PASS_STATUSES.find(
      ([status]) => status === sp.status,
    )?.[0] ?? "";

  // Preserve existing server-side filtering and pagination.
  const res = await listPassesAdmin(actor, {
    status: selectedStatus || undefined,
    type: selectedType || undefined,
    page,
  });

  const pages = Math.max(
    1,
    Math.ceil(res.total / res.pageSize),
  );

  const hasFilters = Boolean(
    selectedType || selectedStatus,
  );

  const firstItem = res.items.length
    ? (res.page - 1) * res.pageSize + 1
    : 0;

  const lastItem = res.items.length
    ? (res.page - 1) * res.pageSize +
      res.items.length
    : 0;

  function qs(targetPage: number) {
    const params = new URLSearchParams();

    if (selectedStatus) {
      params.set("status", selectedStatus);
    }

    if (selectedType) {
      params.set("type", selectedType);
    }

    if (targetPage > 1) {
      params.set("page", String(targetPage));
    }

    const query = params.toString();

    return query
      ? `/admin/passes?${query}`
      : "/admin/passes";
  }

  return (
    <div className="min-w-0">
      {/* Page header */}
      <PageHeader
        title="Passes"
        description="Manage material entry, removal and exit passes, review applications and verify issued passes."
        actions={
          <Link
            href="/admin/verify"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-auto min-h-10 w-full",
              "whitespace-normal py-2 sm:w-auto",
            )}
          >
            <ScanLine
              className="size-4 shrink-0"
              aria-hidden="true"
            />

            Verify Pass
          </Link>
        }
      />

      <div className="space-y-5 sm:space-y-6">
        {/* =========================================
            PASS FILTERS
            ========================================= */}

        <Card>
          <CardHeader
            title="Filter Passes"
            description="Find passes by application type and current status."
          />

          <CardBody>
            <form
              method="get"
              action="/admin/passes"
              aria-label="Filter passes"
              className={cn(
                "grid min-w-0 items-end gap-4",
                "sm:grid-cols-2",
                "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]",
              )}
            >
              <Field
                label="Pass Type"
                htmlFor="type"
              >
                <Select
                  id="type"
                  name="type"
                  defaultValue={selectedType}
                  className="min-w-0"
                >
                  <option value="">
                    All Types
                  </option>

                  {PASS_TYPES.map((type) => (
                    <option
                      key={type}
                      value={type}
                    >
                      {PASS_TYPE_LABELS[type]}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field
                label="Pass Status"
                htmlFor="status"
              >
                <Select
                  id="status"
                  name="status"
                  defaultValue={selectedStatus}
                  className="min-w-0"
                >
                  <option value="">
                    All Statuses
                  </option>

                  {PASS_STATUSES.map(
                    ([value, label]) => (
                      <option
                        key={value}
                        value={value}
                      >
                        {label}
                      </option>
                    ),
                  )}
                </Select>
              </Field>

              <div className="flex flex-wrap items-center gap-2 sm:col-span-2 xl:col-span-1">
                <Button
                  type="submit"
                  variant="dark"
                  className="flex-1 sm:flex-none"
                >
                  <Search
                    className="size-4 shrink-0"
                    aria-hidden="true"
                  />

                  Filter
                </Button>

                {hasFilters ? (
                  <Link
                    href="/admin/passes"
                    className={cn(
                      buttonVariants({
                        variant: "outline",
                      }),
                      "flex-1 sm:flex-none",
                    )}
                  >
                    <RotateCcw
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Reset
                  </Link>
                ) : null}
              </div>
            </form>
          </CardBody>
        </Card>

        {/* =========================================
            PASS DIRECTORY
            ========================================= */}

        <Card>
          <CardHeader
            title="Pass Directory"
            description={
              hasFilters
                ? "Showing passes matching your selected filters."
                : "View pass applications and their current approval status."
            }
            actions={
              <Badge tone="neutral">
                {res.total}{" "}
                {res.total === 1 ? "pass" : "passes"}
              </Badge>
            }
          />

          <CardBody className="p-0 sm:p-0">
            {res.items.length ? (
              <Table
                aria-label="Pass directory"
                className="min-w-[780px]"
              >
                <thead>
                  <tr>
                    <Th className="min-w-[130px]">
                      Pass Number
                    </Th>

                    <Th className="min-w-[140px]">
                      Type
                    </Th>

                    <Th className="min-w-[180px]">
                      Exhibitor
                    </Th>

                    <Th className="w-20 text-center">
                      Version
                    </Th>

                    <Th className="min-w-[120px]">
                      Status
                    </Th>

                    <Th className="min-w-[150px]">
                      Updated
                    </Th>
                  </tr>
                </thead>

                <tbody>
                  {res.items.map((pass) => (
                    <tr
                      key={pass._id.toString()}
                      className={tableRowClass}
                    >
                      {/* Pass number */}
                      <Td className="align-middle">
                        <Link
                          href={`/admin/passes/${pass._id}`}
                          className={cn(
                            "group inline-flex max-w-full",
                            "items-center gap-1.5",
                            "font-semibold leading-snug",
                            "text-ink underline",
                            "decoration-ink/25 underline-offset-4",
                            "transition-colors duration-150",
                            "hover:decoration-current",
                          )}
                        >
                          <span className="tabular min-w-0 break-words">
                            {pass.passNumber}
                          </span>

                          <ArrowUpRight
                            className={cn(
                              "size-3.5 shrink-0 text-steel",
                              "transition-transform duration-150",
                              "motion-safe:group-hover:-translate-y-0.5",
                              "motion-safe:group-hover:translate-x-0.5",
                            )}
                            aria-hidden="true"
                          />
                        </Link>
                      </Td>

                      {/* Pass type */}
                      <Td className="align-middle">
                        <span className="text-sm leading-relaxed text-ink-2">
                          {PASS_TYPE_LABELS[pass.type]}
                        </span>
                        <p className="mt-1 break-words text-xs text-steel">{[(pass.submitted ?? pass.draft)?.vehicleType, (pass.submitted ?? pass.draft)?.vehicleNumber].filter(Boolean).join(" · ") || "Vehicle details pending"}</p>
                      </Td>

                      {/* Exhibitor */}
                      <Td className="max-w-[260px] align-middle">
                        <span className="break-words font-medium leading-relaxed">
                          {pass.companyName}
                        </span>
                      </Td>

                      {/* Version */}
                      <Td className="text-center align-middle">
                        <Badge
                          tone="neutral"
                          className="tabular"
                        >
                          V{pass.version}
                        </Badge>
                      </Td>

                      {/* Status */}
                      <Td className="align-middle">
                        <PassStatusBadge
                          status={pass.status}
                        />
                      </Td>

                      {/* Updated date */}
                      <Td className="align-middle">
                        <span className="tabular whitespace-nowrap text-xs leading-relaxed text-steel">
                          {formatIST(pass.updatedAt)}
                        </span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <div className="p-4 sm:p-5">
                <EmptyState
                  title="No passes found"
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      {hasFilters ? (
                        <Link
                          href="/admin/passes"
                          className={buttonVariants({
                            variant: "outline",
                            size: "sm",
                          })}
                        >
                          Clear Filters
                        </Link>
                      ) : null}

                      {res.page > 1 ? (
                        <Link
                          href={qs(1)}
                          className={buttonVariants({
                            variant: "outline",
                            size: "sm",
                          })}
                        >
                          First Page
                        </Link>
                      ) : null}
                    </div>
                  }
                >
                  {hasFilters
                    ? "Try changing the selected pass type or status."
                    : "Pass applications submitted by exhibitors will appear here."}
                </EmptyState>
              </div>
            )}

            {/* =====================================
                PAGINATION
                ===================================== */}

            <div
              className={cn(
                "flex flex-col items-start",
                "justify-between gap-3",
                "border-t border-line",
                "px-4 py-4 sm:px-5",
                "sm:flex-row sm:items-center",
              )}
            >
              <div className="space-y-0.5">
                <p className="tabular text-xs font-medium text-ink">
                  Showing {firstItem}–{lastItem} of{" "}
                  {res.total}
                </p>

                <p className="tabular text-xs text-steel">
                  Page {res.page} of {pages}
                </p>
              </div>

              <nav
                aria-label="Pass pagination"
                className="flex flex-wrap items-center gap-2"
              >
                {res.page > 1 ? (
                  <Link
                    href={qs(res.page - 1)}
                    prefetch={false}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    <ChevronLeft
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Previous
                  </Link>
                ) : null}

                {res.page < pages ? (
                  <Link
                    href={qs(res.page + 1)}
                    prefetch={false}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    Next

                    <ChevronRight
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />
                  </Link>
                ) : null}
              </nav>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
