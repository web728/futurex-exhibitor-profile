import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/server/session";
import { listExhibitors } from "@/server/services/dashboard";
import { Badge, Button, EmptyState, Input, PageHeader, Progress, Select, Table, Td, Th, buttonVariants } from "@/components/ui";
import { StatusBadge } from "@/components/status-badge";
import { MODULE_KEYS, MODULE_LABELS, SCHEMES, SCHEME_LABELS } from "@/lib/constants";

export const metadata: Metadata = { title: "Exhibitors" };
export const dynamic = "force-dynamic";

const STATES = [
  ["", "Any State"],
  ["pending", "Pending"],
  ["overdue", "Overdue"],
  ["awaiting_approval", "Awaiting Approval"],
  ["revised", "Revised"],
  ["flagged", "Flagged or Duplicate Stall"],
  ["complete", "Complete"],
] as const;

export default async function ExhibitorsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const res = await listExhibitors(actor, {
    q: sp.q,
    scheme: sp.scheme,
    hall: sp.hall,
    account: sp.account,
    module: sp.module,
    state: sp.state,
    companyStatus: sp.status,
    page: Number(sp.page) || 1,
  });
  const pages = Math.max(1, Math.ceil(res.total / res.pageSize));
  const qs = (patch: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v !== undefined && v !== "") p.set(k, String(v));
    return `?${p.toString()}`;
  };
  const focus = MODULE_KEYS.find((m) => m === sp.module);
  return (
    <>
      <PageHeader
        title="Exhibitors"
        description={`${res.total} match${res.total === 1 ? "" : "es"}`}
        actions={
          <Link href="/admin/exhibitors/new" className={buttonVariants({ variant: "primary" })}>
            Add Exhibitors
          </Link>
        }
      />
      <form className="mb-4 grid gap-2 border border-line bg-mist/50 p-3 md:grid-cols-[2fr_repeat(5,1fr)_auto]" role="search" aria-label="Filter exhibitors">
        <label className="sr-only" htmlFor="q">
          Search
        </label>
        <Input id="q" name="q" placeholder="Search company, email or stall" defaultValue={sp.q} />
        <label className="sr-only" htmlFor="scheme">
          Scheme
        </label>
        <Select id="scheme" name="scheme" defaultValue={sp.scheme ?? ""}>
          <option value="">All Schemes</option>
          {SCHEMES.map((s) => (
            <option key={s} value={s}>
              {SCHEME_LABELS[s]}
            </option>
          ))}
          <option value="none">No Stall Yet</option>
        </Select>
        <label className="sr-only" htmlFor="hall">
          Hall
        </label>
        <Select id="hall" name="hall" defaultValue={sp.hall ?? ""}>
          <option value="">All Halls</option>
          {res.halls.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </Select>
        <label className="sr-only" htmlFor="module">
          Form
        </label>
        <Select id="module" name="module" defaultValue={sp.module ?? ""}>
          <option value="">Any Form</option>
          {MODULE_KEYS.map((m) => (
            <option key={m} value={m}>
              {MODULE_LABELS[m]}
            </option>
          ))}
        </Select>
        <label className="sr-only" htmlFor="state">
          State
        </label>
        <Select id="state" name="state" defaultValue={sp.state ?? ""}>
          {STATES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </Select>
        <label className="sr-only" htmlFor="account">
          Account
        </label>
        <Select id="account" name="account" defaultValue={sp.account ?? ""}>
          <option value="">Any Account</option>
          <option value="invited">Invited</option>
          <option value="active">Active</option>
          <option value="deactivated">Deactivated</option>
        </Select>
        <div className="flex gap-2">
          <Button type="submit" variant="dark">
            Filter
          </Button>
          <Link href="/admin/exhibitors" className={buttonVariants({ variant: "ghost" })}>
            Reset
          </Link>
        </div>
        <div className="md:col-span-7">
          <label className="inline-flex items-center gap-2 text-xs">
            <input type="checkbox" name="status" value="cancelled" defaultChecked={sp.status === "cancelled"} className="accent-ink" /> Cancelled participations only
          </label>
        </div>
      </form>

      {res.rows.length ? (
        <form action="/admin/reports" method="get">
          <Table>
            <thead>
              <tr>
                <Th className="w-8">
                  <span className="sr-only">Select</span>
                </Th>
                <Th>Company</Th>
                <Th>Stall</Th>
                <Th>Account</Th>
                <Th className="min-w-36">Progress</Th>
                <Th>{focus ? MODULE_LABELS[focus] : "Attention"}</Th>
              </tr>
            </thead>
            <tbody>
              {res.rows.map((r) => {
                const cell = focus ? r.modules.find((m) => m.module === focus) : null;
                return (
                  <tr key={r.company._id.toString()}>
                    <Td>
                      <input type="checkbox" name="ids" value={r.company._id.toString()} aria-label={`Select ${r.company.legalName}`} className="accent-ink" />
                    </Td>
                    <Td>
                      <Link href={`/admin/exhibitors/${r.company._id}`} className="font-semibold underline">
                        {r.company.displayName || r.company.legalName}
                      </Link>
                      <p className="text-xs text-steel">{r.company.accountEmail}</p>
                      {r.company.status === "cancelled" ? <Badge tone="bad">Cancelled</Badge> : null}
                    </Td>
                    <Td>
                      {r.stall ? (
                        <>
                          <span className="font-semibold">
                            {r.stall.hall} · {r.stall.stallNumber}
                          </span>
                          <p className="text-xs text-steel">
                            {r.stall.areaSqm} m² · {SCHEME_LABELS[r.stall.scheme]}
                          </p>
                          {r.duplicateStall ? <Badge tone="warn">Duplicate Stall</Badge> : null}
                        </>
                      ) : (
                        <span className="text-steel">Not Added</span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={r.account?.status === "active" ? "ok" : r.account?.status === "deactivated" ? "bad" : "neutral"}>{r.account?.status ?? "none"}</Badge>
                    </Td>
                    <Td>
                      <Progress value={r.progress} label={`Progress for ${r.company.legalName}`} />
                    </Td>
                    <Td>
                      {cell ? (
                        <StatusBadge status={cell.status} applicability={cell.applicability} overdue={cell.overdue} awaitingApproval={cell.awaitingApproval} />
                      ) : (
                        <span className="flex flex-wrap gap-1">
                          {r.overdueCount ? <Badge tone="bad">{r.overdueCount} overdue</Badge> : null}
                          {r.awaitingApprovalCount ? <Badge tone="info">{r.awaitingApprovalCount} to approve</Badge> : null}
                          {r.flaggedCount ? <Badge tone="warn">{r.flaggedCount} flags</Badge> : null}
                          {!r.overdueCount && !r.awaitingApprovalCount && !r.flaggedCount ? <span className="text-xs text-steel">—</span> : null}
                        </span>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <Button type="submit" variant="outline" size="sm">
              Report on Selected
            </Button>
            <nav aria-label="Pagination" className="flex items-center gap-2 text-sm">
              {res.page > 1 ? (
                <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={qs({ page: res.page - 1 })}>
                  Previous
                </Link>
              ) : null}
              <span>
                Page {res.page} of {pages}
              </span>
              {res.page < pages ? (
                <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={qs({ page: res.page + 1 })}>
                  Next
                </Link>
              ) : null}
            </nav>
          </div>
        </form>
      ) : (
        <EmptyState title="No exhibitors found" action={<Link href="/admin/exhibitors/new" className={buttonVariants({})}>Add Exhibitors</Link>}>
          Try clearing filters, or add exhibitors individually, by pasted list or XLSX.
        </EmptyState>
      )}
    </>
  );
}
