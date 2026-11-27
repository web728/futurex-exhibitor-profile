import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/server/session";
import { AuditEvent, Company } from "@/server/models";
import { oid } from "@/server/actor";
import { escapeRegex } from "@/lib/sanitize";
import { Button, Input, PageHeader, Table, Td, Th, buttonVariants } from "@/components/ui";
import { formatIST } from "@/lib/dates";

export const metadata: Metadata = { title: "Audit Log" };
export const dynamic = "force-dynamic";

const PAGE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const q: Record<string, unknown> = { eventId: oid(actor.eventId) };
  if (sp.action?.trim()) q.action = { $regex: `^${escapeRegex(sp.action.trim().slice(0, 60))}` };
  if (sp.actor?.trim()) q.actorEmail = { $regex: escapeRegex(sp.actor.trim().slice(0, 100)), $options: "i" };
  const [items, total] = await Promise.all([AuditEvent.find(q).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE).lean(), AuditEvent.countDocuments(q)]);
  const companies = await Company.find({ _id: { $in: items.map((i) => i.companyId).filter(Boolean) } }, { legalName: 1, displayName: 1 }).lean();
  const names = new Map(companies.map((c) => [c._id.toString(), c.displayName || c.legalName]));
  const next = new URLSearchParams({ ...(sp.action ? { action: sp.action } : {}), ...(sp.actor ? { actor: sp.actor } : {}), page: String(page + 1) });
  return (
    <>
      <PageHeader title="Audit Log" description={`${total} event(s). Secrets are never recorded. Export the full log from Reports.`} />
      <form className="mb-4 flex flex-wrap gap-2 border border-line bg-mist/50 p-3">
        <label className="sr-only" htmlFor="action">
          Action prefix
        </label>
        <Input id="action" name="action" placeholder="Action prefix, e.g. module. or account." defaultValue={sp.action} className="w-72" />
        <label className="sr-only" htmlFor="actor">
          Actor email
        </label>
        <Input id="actor" name="actor" placeholder="Actor email" defaultValue={sp.actor} className="w-64" />
        <Button type="submit" variant="dark">
          Filter
        </Button>
      </form>
      <Table>
        <thead>
          <tr>
            <Th>When</Th>
            <Th>Actor</Th>
            <Th>Action</Th>
            <Th>Company</Th>
            <Th>Details</Th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e._id.toString()}>
              <Td className="whitespace-nowrap">{formatIST(e.createdAt)}</Td>
              <Td>
                {e.actorEmail || "system"} <span className="text-xs text-steel">({e.actorRole})</span>
              </Td>
              <Td className="font-mono text-xs">{e.action}</Td>
              <Td>{e.companyId ? <Link className="underline" href={`/admin/exhibitors/${e.companyId}`}>{names.get(e.companyId.toString()) ?? "deleted"}</Link> : "—"}</Td>
              <Td className="max-w-md truncate font-mono text-xs" title={JSON.stringify(e.details)}>
                {JSON.stringify(e.details)}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {total > page * PAGE ? (
        <div className="mt-3 flex justify-end">
          <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={`?${next}`}>
            Older
          </Link>
        </div>
      ) : null}
    </>
  );
}
