
import type { Metadata } from "next";
import Link from "next/link";

import {
  Plus,
  Search,
  RotateCcw,
  FileDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { listExhibitors } from "@/server/services/dashboard";

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Progress,
  Select,
  Table,
  Td,
  Th,
  buttonVariants,
} from "@/components/ui";

import { StatusBadge } from "@/components/status-badge";
import { ExhibitorEmailSelection } from "@/components/admin/exhibitor-email-selection";

import {
  MODULE_KEYS,
  MODULE_LABELS,
  SCHEMES,
  SCHEME_LABELS,
} from "@/lib/constants";

import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Exhibitors",
};

export const dynamic = "force-dynamic";

const STATES = [
  ["", "Any State"],
  ["pending", "Pending"],
  ["overdue", "Overdue"],
  ["awaiting_approval", "Awaiting Approval"],
  ["revised", "Revised"],
  ["flagged", "Flagged or Duplicate Stall"],
  ["complete", "Forms complete"],
] as const;

interface ExhibitorsPageProps {
  searchParams: Promise<
    Record<string, string | undefined>
  >;
}

export default async function ExhibitorsPage({
  searchParams,
}: ExhibitorsPageProps) {
  const actor = await requireAdminPage();
  const sp = await searchParams;

  const requestedPage = Number(sp.page);

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage >= 1
      ? requestedPage
      : 1;

  // Preserve existing search and filtering service.
  const res = await listExhibitors(actor, {
    q: sp.q,
    scheme: sp.scheme,
    hall: sp.hall,
    account: sp.account,
    module: sp.module,
    state: sp.state,
    companyStatus: sp.status,
    page,
    pageSize: 100,
  });

  const pages = Math.max(
    1,
    Math.ceil(res.total / res.pageSize),
  );

  const focus = MODULE_KEYS.find(
    (module) => module === sp.module,
  );

  const hasFilters = Boolean(
    sp.q ||
    sp.scheme ||
    sp.hall ||
    sp.account ||
    sp.module ||
    sp.state ||
    sp.status,
  );

  const firstItem = res.rows.length
    ? (res.page - 1) * res.pageSize + 1
    : 0;

  const lastItem = res.rows.length
    ? (res.page - 1) * res.pageSize +
      res.rows.length
    : 0;

  function qs(
    patch: Record<
      string,
      string | number | undefined
    >,
  ) {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries({
      ...sp,
      deleted: undefined,
      missing: undefined,
      ...patch,
    })) {
      if (
        value !== undefined &&
        value !== ""
      ) {
        params.set(key, String(value));
      }
    }

    return `/admin/exhibitors?${params.toString()}`;
  }

  return (
    <div className="min-w-0">
      {/* =========================================
          PAGE HEADER
          ========================================= */}

      <PageHeader
        title="Exhibitors"
        description="Manage exhibitor accounts, stall allocations and submission progress."
        actions={
          <div className="flex flex-wrap gap-2">
            {actor.role === "super_admin" ? (
              <Link href="/admin/settings#deadlines" className={buttonVariants({ variant: "outline" })}>Extend Form Deadlines</Link>
            ) : null}
          <Link
            href="/admin/exhibitors/new"
            className={cn(
              buttonVariants({
                variant: "primary",
              }),
              "w-full sm:w-auto",
            )}
          >
            <Plus
              className="size-4 shrink-0"
              aria-hidden="true"
            />

            Add Exhibitors
          </Link>
          </div>
        }
      />

      <div className="space-y-5 sm:space-y-6">
        {sp.deleted === "1" ? <Alert tone="ok" title="Exhibitor deleted successfully.">The exhibitor record has been removed.</Alert> : null}
        {sp.missing === "1" ? <Alert tone="warn" title="Exhibitor no longer available.">This record may have been deleted. Select an existing exhibitor below.</Alert> : null}
        {/* =======================================
            SEARCH AND FILTERS
            ======================================= */}

        <Card>
          <CardHeader
            title="Search & Filters"
            description="Find exhibitors by company, account, stall or form status."
          />

          <CardBody>
            <form
              method="get"
              action="/admin/exhibitors"
              role="search"
              aria-label="Filter exhibitors"
              className="min-w-0 space-y-4"
            >
              <div
                className={cn(
                  "grid min-w-0 gap-4",
                  "sm:grid-cols-2",
                  "xl:grid-cols-3",
                )}
              >
                {/* Search */}
                <Field
                  label="Search"
                  htmlFor="q"
                  className="sm:col-span-2"
                >
                  <div className="relative min-w-0">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-steel"
                      aria-hidden="true"
                    />

                    <Input
                      id="q"
                      name="q"
                      placeholder="Search company, email or stall"
                      defaultValue={sp.q}
                      className="pl-10"
                      autoComplete="off"
                    />
                  </div>
                </Field>

                {/* Scheme */}
                <Field
                  label="Scheme"
                  htmlFor="scheme"
                >
                  <Select
                    id="scheme"
                    name="scheme"
                    defaultValue={sp.scheme ?? ""}
                  >
                    <option value="">
                      All Schemes
                    </option>

                    {SCHEMES.map((scheme) => (
                      <option
                        key={scheme}
                        value={scheme}
                      >
                        {SCHEME_LABELS[scheme]}
                      </option>
                    ))}

                    <option value="none">
                      No Stall Yet
                    </option>
                  </Select>
                </Field>

                {/* Hall */}
                <Field
                  label="Hall"
                  htmlFor="hall"
                >
                  <Select
                    id="hall"
                    name="hall"
                    defaultValue={sp.hall ?? ""}
                  >
                    <option value="">
                      All Halls
                    </option>

                    {res.halls.map((hall) => (
                      <option
                        key={hall}
                        value={hall}
                      >
                        {hall}
                      </option>
                    ))}
                  </Select>
                </Field>

                {/* Form */}
                <Field
                  label="Form"
                  htmlFor="module"
                >
                  <Select
                    id="module"
                    name="module"
                    defaultValue={sp.module ?? ""}
                  >
                    <option value="">
                      Any Form
                    </option>

                    {MODULE_KEYS.map((module) => (
                      <option
                        key={module}
                        value={module}
                      >
                        {MODULE_LABELS[module]}
                      </option>
                    ))}
                  </Select>
                </Field>

                {/* Form state */}
                <Field
                  label="Form State"
                  htmlFor="state"
                >
                  <Select
                    id="state"
                    name="state"
                    defaultValue={sp.state ?? ""}
                  >
                    {STATES.map(([value, label]) => (
                      <option
                        key={value}
                        value={value}
                      >
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>

                {/* Account status */}
                <Field
                  label="Account Status"
                  htmlFor="account"
                >
                  <Select
                    id="account"
                    name="account"
                    defaultValue={sp.account ?? ""}
                  >
                    <option value="">
                      Any Account
                    </option>

                    <option value="invited">
                      Invited
                    </option>

                    <option value="active">
                      Active
                    </option>

                    <option value="deactivated">
                      Deactivated
                    </option>
                  </Select>
                </Field>
              </div>

              {/* Filter actions */}
              <div
                className={cn(
                  "flex flex-col items-start gap-4",
                  "border-t border-line pt-4",
                  "sm:flex-row sm:flex-wrap",
                  "sm:items-center sm:justify-between",
                )}
              >
                <label className="flex min-w-0 cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink-2">
                  <input
                    type="checkbox"
                    name="status"
                    value="cancelled"
                    defaultChecked={
                      sp.status === "cancelled"
                    }
                    className="mt-0.5 size-4 shrink-0 accent-ink"
                  />

                  <span>
                    Cancelled participations only
                  </span>
                </label>

                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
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

                  <Link
                    href="/admin/exhibitors"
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
                </div>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* =======================================
            EXHIBITOR DIRECTORY
            ======================================= */}

        <Card>
          <CardHeader
            title="Exhibitor Directory"
            description={
              hasFilters
                ? "Displaying exhibitors matching your selected filters."
                : "View company details, account status and exhibition progress."
            }
            actions={
              <Badge tone="neutral">
                {res.total}{" "}
                {res.total === 1
                  ? "exhibitor"
                  : "exhibitors"}
              </Badge>
            }
          />

          <CardBody className="p-0 sm:p-0">
            {res.rows.length ? (
              <ExhibitorEmailSelection key={qs({})} scope={`${actor.eventId}:${actor.userId}`}>
                <Table
                  aria-label="Exhibitor directory"
                  className="min-w-[860px]"
                >
                  <thead>
                    <tr>
                      <Th className="w-12 text-center">
                        <span className="sr-only">
                          Select
                        </span>
                      </Th>

                      <Th className="min-w-[190px]">
                        Company
                      </Th>

                      <Th className="min-w-[150px]">
                        Stall
                      </Th>

                      <Th className="min-w-[110px]">
                        Account
                      </Th>

                      <Th className="min-w-[150px]">
                        Forms Completion & Clearance
                      </Th>

                      <Th className="min-w-[160px]">
                        {focus
                          ? MODULE_LABELS[focus]
                          : "Attention"}
                      </Th>
                    </tr>
                  </thead>

                  <tbody>
                    {res.rows.map((r) => {
                      const cell = focus
                        ? r.modules.find(
                            (module) =>
                              module.module === focus,
                          )
                        : null;

                      const companyName =
                        r.company.displayName ||
                        r.company.legalName;

                      const accountStatus =
                        r.account?.status ?? "none";

                      return (
                        <tr
                          key={r.company._id.toString()}
                          className={cn(
                            "transition-colors duration-150",
                            "hover:bg-mist/40",
                            "[&:last-child>td]:border-b-0",
                          )}
                        >
                          {/* Selection checkbox */}
                          <Td className="text-center align-middle">
                            <input
                              type="checkbox"
                              name="ids"
                              value={r.company._id.toString()}
                              aria-label={`Select ${r.company.legalName}`}
                              className="size-4 cursor-pointer accent-ink"
                            />
                          </Td>

                          {/* Company information */}
                          <Td className="max-w-[300px] align-middle">
                            <div className="min-w-0 space-y-1.5">
                              <Link
                                href={`/admin/exhibitors/${r.company._id}`}
                                className={cn(
                                  "break-words text-sm",
                                  "font-semibold leading-snug",
                                  "text-ink underline",
                                  "decoration-ink/25",
                                  "underline-offset-4",
                                  "transition-colors",
                                  "hover:decoration-current",
                                )}
                              >
                                {companyName}
                              </Link>

                              <p className="break-all text-xs leading-relaxed text-steel">
                                {r.company.accountEmail}
                              </p>

                              {r.company.status ===
                              "cancelled" ? (
                                <Badge tone="bad">
                                  Cancelled
                                </Badge>
                              ) : null}
                            </div>
                          </Td>

                          {/* Stall information */}
                          <Td className="align-middle">
                            {r.stall ? (
                              <div className="space-y-1.5">
                                <p className="break-words text-sm font-semibold leading-snug">
                                  {r.stall.hall} ·{" "}
                                  {r.stall.stallNumber}
                                </p>

                                <p className="text-xs leading-relaxed text-steel">
                                  <span className="tabular">
                                    {r.stall.areaSqm} m²
                                  </span>
                                  {" · "}
                                  {
                                    SCHEME_LABELS[
                                      r.stall.scheme
                                    ]
                                  }
                                </p>

                                {r.duplicateStall ? (
                                  <Badge
                                    tone="warn"
                                    className="whitespace-normal leading-snug"
                                  >
                                    Duplicate Stall
                                  </Badge>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-xs text-steel">
                                Not Added
                              </span>
                            )}
                          </Td>

                          {/* Account status */}
                          <Td className="align-middle">
                            <Badge
                              tone={
                                accountStatus ===
                                "active"
                                  ? "ok"
                                  : accountStatus ===
                                      "deactivated"
                                    ? "bad"
                                    : accountStatus ===
                                        "invited"
                                      ? "warn"
                                      : "neutral"
                              }
                              className="capitalize"
                            >
                              <span
                                className="size-1.5 shrink-0 rounded-full bg-current"
                                aria-hidden="true"
                              />

                              {accountStatus}
                            </Badge>
                          </Td>

                          {/* Progress */}
                          <Td className="align-middle">
                            <div className="min-w-[120px]">
                              <Progress
                                value={r.progress}
                                label={`Form completion for ${r.company.legalName}`}
                              />
                              <div className="mt-1 flex flex-wrap gap-1"><Badge tone={r.clearance.payment ? "ok" : "warn"}>{r.clearance.paymentLabel}</Badge><Badge tone={r.clearance.allCleared ? "ok" : "warn"}>{r.clearance.allCleared ? "All cleared" : "Clearances pending"}</Badge></div>
                            </div>
                          </Td>

                          {/* Form status or attention */}
                          <Td className="align-middle">
                            {cell ? (
                              <StatusBadge
                                status={cell.status}
                                applicability={
                                  cell.applicability
                                }
                                overdue={cell.overdue}
                                awaitingApproval={
                                  cell.awaitingApproval
                                }
                              />
                            ) : (
                              <div className="flex max-w-[240px] flex-wrap items-center gap-1.5">
                                {r.overdueCount ? (
                                  <Badge tone="bad">
                                    {r.overdueCount} overdue
                                  </Badge>
                                ) : null}

                                {r.awaitingApprovalCount ? (
                                  <Badge tone="info">
                                    {r.awaitingApprovalCount} to approve
                                  </Badge>
                                ) : null}

                                {r.flaggedCount ? (
                                  <Badge tone="warn">
                                    {r.flaggedCount}{" "}
                                    {r.flaggedCount === 1
                                      ? "flag"
                                      : "flags"}
                                  </Badge>
                                ) : null}

                                {!r.overdueCount &&
                                !r.awaitingApprovalCount &&
                                !r.flaggedCount ? (
                                  <span className="text-xs text-steel">
                                    —
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>

                {/* Reports and pagination */}
                <div
                  className={cn(
                    "flex flex-col items-start gap-4",
                    "border-t border-line px-4 py-4",
                    "sm:px-5",
                    "lg:flex-row lg:flex-wrap",
                    "lg:items-center lg:justify-between",
                  )}
                >
                  <Button
                    type="submit"
                    formAction="/admin/reports"
                    formMethod="get"
                    variant="outline"
                    size="sm"
                    className={cn(
                      "h-auto min-h-10 w-full",
                      "whitespace-normal px-3 py-2",
                      "leading-snug sm:w-auto",
                    )}
                  >
                    <FileDown
                      className="size-4 shrink-0"
                      aria-hidden="true"
                    />

                    Report on Selected
                  </Button>

                  <div className="flex w-full flex-wrap items-center justify-between gap-3 lg:w-auto lg:justify-end">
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
                      aria-label="Pagination"
                      className="flex flex-wrap items-center gap-2"
                    >
                      {res.page > 1 ? (
                        <Link
                          href={qs({
                            page: res.page - 1,
                          })}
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
                          href={qs({
                            page: res.page + 1,
                          })}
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
                </div>
              </ExhibitorEmailSelection>
            ) : (
              <div className="p-4 sm:p-5">
                <EmptyState
                  title="No exhibitors found"
                  action={
                    <>
                      {hasFilters ? (
                        <Link
                          href="/admin/exhibitors"
                          className={buttonVariants({
                            variant: "outline",
                          })}
                        >
                          <RotateCcw
                            className="size-4"
                            aria-hidden="true"
                          />

                          Clear Filters
                        </Link>
                      ) : null}

                      {res.page > 1 ? (
                        <Link
                          href={qs({ page: 1 })}
                          className={buttonVariants({
                            variant: "outline",
                          })}
                        >
                          First Page
                        </Link>
                      ) : null}

                      <Link
                        href="/admin/exhibitors/new"
                        className={buttonVariants({
                          variant: "primary",
                        })}
                      >
                        <Plus
                          className="size-4"
                          aria-hidden="true"
                        />

                        Add Exhibitors
                      </Link>
                    </>
                  }
                >
                  {hasFilters
                    ? "Try adjusting or clearing your filters."
                    : "Add exhibitors individually, using a pasted list or an XLSX file."}
                </EmptyState>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
