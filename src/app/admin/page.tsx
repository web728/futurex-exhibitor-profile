import type { Metadata } from "next";
import Link from "next/link";
import { requireAdminPage } from "@/server/session";
import { adminOverview } from "@/server/services/dashboard";
import { getConfig, getCurrentEvent } from "@/server/services/event";
import { Alert, Card, CardBody, CardHeader, PageHeader, Stat, Table, Td, Th, buttonVariants } from "@/components/ui";
import { MODULE_LABELS, MODULE_PATHS } from "@/lib/constants";
import { formatIST, formatISTDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function AdminHome({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireAdminPage();
  const sp = await searchParams;
  const [o, event, config] = await Promise.all([adminOverview(actor), getCurrentEvent(), getConfig(actor.eventId)]);
  const unsetDeadlines = Object.values(config.deadlines ?? {}).filter((d) => !d).length;
  return (
    <>
      <PageHeader
        eyebrow={`${event.shortName} · ${formatISTDate(event.startDate)} – ${formatISTDate(event.endDate)}`}
        title="Dashboard"
        actions={
          <>
            <Link href="/admin/exhibitors/new" className={buttonVariants({ variant: "primary" })}>
              Add Exhibitors
            </Link>
            <Link href="/admin/reports" className={buttonVariants({ variant: "outline" })}>
              Reports
            </Link>
          </>
        }
      />
      {sp.denied ? <Alert tone="bad" className="mb-6">That page is restricted to the super admin.</Alert> : null}
      {unsetDeadlines ? (
        <Alert tone="info" className="mb-6" title={`${unsetDeadlines} form deadline(s) not published`}>
          Forms without a deadline never lock. {actor.role === "super_admin" ? <Link className="underline" href="/admin/settings#deadlines">Set 2027 deadlines</Link> : "The super admin can set them in Settings."}
        </Alert>
      ) : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Active Exhibitors" value={o.exhibitors} hint={`${o.active} signed up · ${o.invited} invited`} />
        <Stat label="Complete" value={o.complete} tone="ok" />
        <Stat label="Awaiting Approval" value={o.awaitingApproval + o.pendingPasses} tone={o.awaitingApproval + o.pendingPasses ? "warn" : "default"} hint={`${o.awaitingApproval} forms · ${o.pendingPasses} passes`} />
        <Stat label="With Overdue Forms" value={o.overdueCompanies} tone={o.overdueCompanies ? "bad" : "default"} hint={`${o.flagged} flagged for review`} />
      </div>

      <Card className="mt-6">
        <CardHeader title="Forms by Status" description="Applicable exhibitors only." />
        <CardBody className="p-0">
          <Table>
            <thead>
              <tr>
                <Th>Form</Th>
                <Th className="text-right">Applicable</Th>
                <Th className="text-right">Done</Th>
                <Th className="text-right">Pending</Th>
                <Th className="text-right">Awaiting Approval</Th>
                <Th className="text-right">Overdue</Th>
                <Th>Deadline</Th>
              </tr>
            </thead>
            <tbody>
              {o.perModule.map((m) => (
                <tr key={m.module}>
                  <Td className="font-semibold">{MODULE_LABELS[m.module]}</Td>
                  <Td className="tabular text-right">{m.applicable}</Td>
                  <Td className="tabular text-right">{m.done}</Td>
                  <Td className="tabular text-right">
                    <Link className="underline" href={`/admin/exhibitors?module=${m.module}&state=pending`}>
                      {m.pending}
                    </Link>
                  </Td>
                  <Td className="tabular text-right">
                    <Link className="underline" href={`/admin/exhibitors?module=${m.module}&state=awaiting_approval`}>
                      {m.awaiting}
                    </Link>
                  </Td>
                  <Td className={m.overdue ? "tabular text-right font-bold text-bad" : "tabular text-right"}>
                    <Link className="underline" href={`/admin/exhibitors?module=${m.module}&state=overdue`}>
                      {m.overdue}
                    </Link>
                  </Td>
                  <Td>{config.deadlines?.[m.module] ? formatIST(config.deadlines[m.module]) : <span className="text-steel">Not Set</span>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardBody>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent Revisions"  />
          <CardBody className="p-0">
            {o.recentRevisions.length ? (
              <ul className="divide-y divide-line text-sm">
                {o.recentRevisions.map((r) => (
                  <li key={r._id.toString()} className="px-5 py-2.5">
                    <Link href={`/admin/exhibitors/${r.companyId}/${MODULE_PATHS[r.module as keyof typeof MODULE_PATHS] ?? ""}`} className="font-semibold underline">
                      {r.companyName}
                    </Link>{" "}
                    · {r.module ? MODULE_LABELS[r.module as keyof typeof MODULE_LABELS] : r.passType} rev. {r.revision} <span className="text-steel">· {formatIST(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-sm text-steel">No revisions yet.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent Decisions" />
          <CardBody className="p-0">
            {o.recentApprovals.length ? (
              <ul className="divide-y divide-line text-sm">
                {o.recentApprovals.map((a) => (
                  <li key={a._id.toString()} className="px-5 py-2.5">
                    <span className="font-semibold">{a.companyName}</span> · {a.module ? MODULE_LABELS[a.module as keyof typeof MODULE_LABELS] : a.passType} r{a.revision}: {a.decision.replace("_", " ")} by {a.actorName}{" "}
                    <span className="text-steel">· {formatIST(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-sm text-steel">No decisions yet.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
