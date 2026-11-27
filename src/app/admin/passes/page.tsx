import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/server/session";
import { listPassesAdmin } from "@/server/services/passes";
import { Button, EmptyState, PageHeader, Select, Table, Td, Th, buttonVariants } from "@/components/ui";
import { PassStatusBadge } from "@/components/status-badge";
import { PASS_TYPES, PASS_TYPE_LABELS } from "@/lib/constants";
import { formatIST } from "@/lib/dates";

export const metadata: Metadata = { title: "Passes" };
export const dynamic = "force-dynamic";

export default async function AdminPassesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const res = await listPassesAdmin(actor, { status: sp.status, type: sp.type, page: Number(sp.page) || 1 });
  const pages = Math.max(1, Math.ceil(res.total / res.pageSize));
  const qs = (page: number) => `?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(sp.type ? { type: sp.type } : {}), page: String(page) })}`;
  return (
    <>
      <PageHeader title="Passes" description={`${res.total} pass(es)`} actions={<Link href="/admin/verify" className={buttonVariants({ variant: "outline" })}>Verify Pass</Link>} />
      <form className="mb-4 flex flex-wrap gap-2 border border-line bg-mist/50 p-3">
        <label className="sr-only" htmlFor="type">
          Type
        </label>
        <Select id="type" name="type" defaultValue={sp.type ?? ""} className="w-56">
          <option value="">All Types</option>
          {PASS_TYPES.map((t) => (
            <option key={t} value={t}>
              {PASS_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
        <label className="sr-only" htmlFor="status">
          Status
        </label>
        <Select id="status" name="status" defaultValue={sp.status ?? ""} className="w-48">
          <option value="">All Statuses</option>
          {["draft", "submitted", "approved", "changes_requested", "rejected", "revoked"].map((s) => (
            <option key={s} value={s}>
              {s.replace("_", " ")}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="dark">
          Filter
        </Button>
      </form>
      {res.items.length ? (
        <>
          <Table>
            <thead>
              <tr>
                <Th>Pass</Th>
                <Th>Type</Th>
                <Th>Exhibitor</Th>
                <Th>Ver.</Th>
                <Th>Status</Th>
                <Th>Updated</Th>
              </tr>
            </thead>
            <tbody>
              {res.items.map((p) => (
                <tr key={p._id.toString()}>
                  <Td>
                    <Link className="font-semibold underline" href={`/admin/passes/${p._id}`}>
                      {p.passNumber}
                    </Link>
                  </Td>
                  <Td>{PASS_TYPE_LABELS[p.type]}</Td>
                  <Td>{p.companyName}</Td>
                  <Td className="tabular">{p.version}</Td>
                  <Td>
                    <PassStatusBadge status={p.status} />
                  </Td>
                  <Td>{formatIST(p.updatedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <nav aria-label="Pagination" className="mt-3 flex justify-end gap-2 text-sm">
            {res.page > 1 ? <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={qs(res.page - 1)}>Previous</Link> : null}
            <span className="self-center">
              Page {res.page} of {pages}
            </span>
            {res.page < pages ? <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={qs(res.page + 1)}>Next</Link> : null}
          </nav>
        </>
      ) : (
        <EmptyState title="No passes" />
      )}
    </>
  );
}
