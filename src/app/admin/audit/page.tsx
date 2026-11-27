
import type { Metadata } from "next";
import Link from "next/link";

import {
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";

import { requireAdminPage } from "@/server/session";
import { AuditEvent, Company } from "@/server/models";
import { oid } from "@/server/actor";
import { escapeRegex } from "@/lib/sanitize";

import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Table,
  Td,
  Th,
  buttonVariants,
} from "@/components/ui";

import { formatIST } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Audit Log",
};

export const dynamic = "force-dynamic";

const PAGE = 50;

interface AuditPageProps {
  searchParams: Promise<
    Record<string, string | undefined>
  >;
}

export default async function AuditPage({
  searchParams,
}: AuditPageProps) {
  const actor = await requireAdminPage();
  const sp = await searchParams;

  // Normalize and validate filters.
  const actionFilter =
    sp.action?.trim().slice(0, 60) || "";

  const actorFilter =
    sp.actor?.trim().slice(0, 100) || "";

  const requestedPage = Number(sp.page);

  const page =
    Number.isSafeInteger(requestedPage) &&
    requestedPage >= 1 &&
    Number.isSafeInteger(
      (requestedPage - 1) * PAGE,
    )
      ? requestedPage
      : 1;

  const hasFilters = Boolean(
    actionFilter || actorFilter,
  );

  // Preserve event-level data isolation.
  const q: Record<string, unknown> = {
    eventId: oid(actor.eventId),
  };

  if (actionFilter) {
    q.action = {
      $regex: `^${escapeRegex(actionFilter)}`,
    };
  }

  if (actorFilter) {
    q.actorEmail = {
      $regex: escapeRegex(actorFilter),
      $options: "i",
    };
  }

  // Execute independent database queries concurrently.
  const [items, total] = await Promise.all([
    AuditEvent.find(q)
      .select(
        "_id createdAt actorEmail actorRole action companyId details",
      )
      .sort({
        createdAt: -1,
        _id: -1,
      })
      .skip((page - 1) * PAGE)
      .limit(PAGE)
      .lean(),

    AuditEvent.countDocuments(q),
  ]);

  // Avoid duplicate company IDs.
  const companyIds = [
    ...new Set(
      items.flatMap((item) =>
        item.companyId
          ? [item.companyId.toString()]
          : [],
      ),
    ),
  ];

  // Skip the database lookup if no company is referenced.
  const companies = companyIds.length
    ? await Company.find(
        {
          _id: {
            $in: companyIds,
          },
          eventId: oid(actor.eventId),
        },
        {
          legalName: 1,
          displayName: 1,
        },
      ).lean()
    : [];

  const names = new Map(
    companies.map((company) => [
      company._id.toString(),
      company.displayName ||
        company.legalName,
    ]),
  );

  const totalPages = Math.max(
    1,
    Math.ceil(total / PAGE),
  );

  const firstItem = items.length
    ? (page - 1) * PAGE + 1
    : 0;

  const lastItem = items.length
    ? (page - 1) * PAGE + items.length
    : 0;

  function pageHref(targetPage: number) {
    const params = new URLSearchParams();

    if (actionFilter) {
      params.set("action", actionFilter);
    }

    if (actorFilter) {
      params.set("actor", actorFilter);
    }

    params.set("page", String(targetPage));

    return `/admin/audit?${params.toString()}`;
  }

  return (
    <div className="min-w-0">
      <PageHeader
        title="Audit Log"
        description="Track administrative actions, account activity and changes across the exhibition."
        actions={
          <Link
            href="/admin/reports"
            className={cn(
              buttonVariants({
                variant: "outline",
              }),
              "w-full sm:w-auto",
            )}
          >
            Reports & Exports
          </Link>
        }
      />

      <div className="space-y-5 sm:space-y-6">

        {/* Security information */}
        <div
          className={cn(
            "flex items-start gap-3",
            "rounded-[3px] border border-line",
            "bg-mist/50 px-4 py-3",
          )}
        >
          <ShieldCheck
            className="mt-0.5 size-[18px] shrink-0 text-ok"
            aria-hidden="true"
          />

          <div className="min-w-0">
            <p className="text-sm font-semibold leading-snug">
              Activity and Accountability
            </p>

            <p className="mt-1 text-xs leading-relaxed text-steel">
              Secrets are never recorded in the audit log.
              Export the full activity log from Reports.
            </p>
          </div>
        </div>

        {/* Search and filters */}
        <Card>
          <CardHeader
            title="Filter Activity"
            description="Search by action prefix or administrator email."
          />

          <CardBody>
            <form
              method="get"
              action="/admin/audit"
              className={cn(
                "grid min-w-0 items-end gap-4",
                "sm:grid-cols-2",
                "xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]",
              )}
            >
              <Field
                label="Action"
                htmlFor="action"
              >
                <Input
                  id="action"
                  name="action"
                  placeholder="e.g. module. or account."
                  defaultValue={actionFilter}
                  maxLength={60}
                  autoComplete="off"
                  className="w-full min-w-0"
                />
              </Field>

              <Field
                label="Actor Email"
                htmlFor="actor"
              >
                <Input
                  id="actor"
                  name="actor"
                  placeholder="Search by email"
                  defaultValue={actorFilter}
                  maxLength={100}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="w-full min-w-0"
                />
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
                    href="/admin/audit"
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

        {/* Audit records */}
        <Card>
          <CardHeader
            title="Activity History"
            description="Most recent events are displayed first."
            actions={
              <Badge tone="neutral">
                {total} {total === 1 ? "event" : "events"}
              </Badge>
            }
          />

          <CardBody className="p-0 sm:p-0">
            {items.length ? (
              <Table
                aria-label="Audit activity history"
                className="min-w-[900px]"
              >
                <thead>
                  <tr>
                    <Th className="min-w-[150px]">
                      When
                    </Th>

                    <Th className="min-w-[180px]">
                      Actor
                    </Th>

                    <Th className="min-w-[180px]">
                      Action
                    </Th>

                    <Th className="min-w-[160px]">
                      Company
                    </Th>

                    <Th className="min-w-[230px]">
                      Details
                    </Th>
                  </tr>
                </thead>

                <tbody>
                  {items.map((entry) => {
                    const details =
                      JSON.stringify(
                        entry.details,
                        null,
                        2,
                      ) ?? "—";

                    return (
                      <tr
                        key={entry._id.toString()}
                        className={cn(
                          "transition-colors duration-150",
                          "hover:bg-mist/40",
                          "[&:last-child>td]:border-b-0",
                        )}
                      >
                        {/* Timestamp */}
                        <Td className="align-top">
                          <span className="tabular whitespace-nowrap text-xs leading-relaxed text-steel">
                            {formatIST(
                              entry.createdAt,
                            )}
                          </span>
                        </Td>

                        {/* Actor */}
                        <Td className="align-top">
                          <div className="flex min-w-0 flex-col gap-1.5">
                            <span className="max-w-[240px] break-all text-xs font-semibold leading-relaxed">
                              {entry.actorEmail ||
                                "System"}
                            </span>

                            <div>
                              <Badge
                                tone={
                                  entry.actorRole ===
                                  "super_admin"
                                    ? "dark"
                                    : "neutral"
                                }
                                className="capitalize"
                              >
                                {String(
                                  entry.actorRole ||
                                    "system",
                                ).replace(/_/g, " ")}
                              </Badge>
                            </div>
                          </div>
                        </Td>

                        {/* Action */}
                        <Td className="align-top">
                          <code
                            className={cn(
                              "inline-block max-w-[240px]",
                              "break-all rounded-[2px]",
                              "border border-line bg-mist",
                              "px-2 py-1",
                              "font-mono text-xs leading-relaxed",
                              "text-ink-2",
                            )}
                          >
                            {entry.action}
                          </code>
                        </Td>

                        {/* Company */}
                        <Td className="align-top">
                          {entry.companyId ? (
                            <Link
                              href={`/admin/exhibitors/${entry.companyId}`}
                              className={cn(
                                "break-words text-sm font-medium",
                                "underline decoration-ink/25",
                                "underline-offset-4",
                                "transition-colors duration-150",
                                "hover:decoration-current",
                              )}
                            >
                              {names.get(
                                entry.companyId.toString(),
                              ) ?? "Deleted"}
                            </Link>
                          ) : (
                            <span className="text-steel">
                              —
                            </span>
                          )}
                        </Td>

                        {/* Expandable details */}
                        <Td className="align-top">
                          {entry.details == null ? (
                            <span className="text-steel">
                              —
                            </span>
                          ) : (
                            <details className="group w-full max-w-[320px] min-w-0">
                              <summary
                                className={cn(
                                  "cursor-pointer rounded-[3px]",
                                  "border border-line bg-white",
                                  "px-3 py-2 text-xs font-medium",
                                  "leading-snug text-ink-2",
                                  "transition-colors duration-150",
                                  "hover:bg-mist",
                                )}
                              >
                                View Details
                              </summary>

                              <pre
                                className={cn(
                                  "mt-2 max-h-64 overflow-auto",
                                  "whitespace-pre-wrap break-all",
                                  "rounded-[3px] border border-line",
                                  "bg-mist p-3",
                                  "font-mono text-[11px]",
                                  "leading-relaxed text-ink-2",
                                  "scrollbar-subtle",
                                )}
                              >
                                {details}
                              </pre>
                            </details>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            ) : (
              <div className="p-4 sm:p-5">
                <EmptyState
                  title={
                    hasFilters
                      ? "No matching activity"
                      : "No activity on this page"
                  }
                  action={
                    hasFilters ? (
                      <Link
                        href="/admin/audit"
                        className={buttonVariants({
                          variant: "outline",
                          size: "sm",
                        })}
                      >
                        Reset Filters
                      </Link>
                    ) : page > 1 ? (
                      <Link
                        href={pageHref(1)}
                        className={buttonVariants({
                          variant: "outline",
                          size: "sm",
                        })}
                      >
                        First Page
                      </Link>
                    ) : null
                  }
                >
                  {hasFilters
                    ? "Try a different action prefix or email address."
                    : "Recorded administrative activity will appear here."}
                </EmptyState>
              </div>
            )}

            {/* Pagination */}
            <div
              className={cn(
                "flex flex-col items-start justify-between",
                "gap-3 border-t border-line",
                "px-4 py-4 sm:px-5",
                "sm:flex-row sm:items-center",
              )}
            >
              <div className="space-y-0.5">
                <p className="tabular text-xs font-medium text-ink">
                  Showing {firstItem}–{lastItem} of {total}
                </p>

                <p className="tabular text-xs text-steel">
                  Page {page} of {totalPages}
                </p>
              </div>

              <nav
                aria-label="Audit log pagination"
                className="flex flex-wrap items-center gap-2"
              >
                {page > 1 ? (
                  <Link
                    href={pageHref(page - 1)}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                    prefetch={false}
                  >
                    <ChevronLeft
                      className="size-4"
                      aria-hidden="true"
                    />

                    Newer
                  </Link>
                ) : null}

                {page < totalPages ? (
                  <Link
                    href={pageHref(page + 1)}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                    prefetch={false}
                  >
                    Older

                    <ChevronRight
                      className="size-4"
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
