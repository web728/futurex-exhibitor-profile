import { Badge } from "@/components/ui";
import { formatIST } from "@/lib/dates";
import { revisionHistory, type HistoryLabels, type HistorySubject, type RevisionSnapshot } from "@/lib/revision-history";

interface DisplayRevision extends RevisionSnapshot {
  actorName: string;
  actorRole?: string;
  reason?: string;
  createdAt: Date | string;
}
const roles: Record<string, string> = { exhibitor: "Exhibitor", admin: "Admin", super_admin: "Super Admin", technical: "Technical Team", accounts: "Accounts Team" };

export function RevisionHistoryList({ subject, revisions, labels }: { subject: HistorySubject; revisions: DisplayRevision[]; labels?: HistoryLabels }) {
  const entries = revisionHistory(subject, revisions, labels);
  return (
    <div className="min-w-0 space-y-3">
      {entries.map(({ revision: r, rows, changes, previousRevision }, index) => (
        <details key={r.revision} id={`revision-${r.revision}`} open={index === 0} className="min-w-0 rounded border border-line bg-white">
          <summary className="cursor-pointer px-3 py-3 text-sm hover:bg-mist/40 sm:px-4">
            <span className="inline-flex flex-wrap items-center gap-2 align-middle">
              <Badge tone="neutral">V{r.revision}</Badge>
              <Badge tone={r.action === "admin_edit" ? "info" : "neutral"}>{r.action === "admin_edit" ? "Updated by Organizer" : r.action === "not_required" ? "Not Required" : "Submitted"}</Badge>
              <span className="text-xs text-steel">{formatIST(r.createdAt)}</span>
              <span className="break-words text-xs font-medium">{r.actorName || "Unknown actor"}{r.actorRole ? ` · ${roles[r.actorRole] ?? r.actorRole}` : ""}</span>
            </span>
            <span className="mt-1 block pl-4 text-xs text-steel">{changes ? (changes.length ? `${changes.length} field changes from V${previousRevision}` : "No recorded field changes") : r.revision === 1 ? "First submission" : "View saved revision"} · View details</span>
          </summary>
          <div className="space-y-4 border-t border-line px-3 py-3 sm:px-4">
            {r.reason ? <p className="whitespace-pre-wrap break-words text-sm"><strong>Reason:</strong> {r.reason}</p> : null}
            {changes ? (
              <section>
                <h4 className="mb-2 text-sm font-semibold">Changes from V{previousRevision}</h4>
                {changes.length ? (
                  <div className="space-y-2">
                    {changes.map(c => (
                      <div key={c.key} className="min-w-0 rounded border border-line p-2.5">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5"><span className="break-words text-xs font-semibold">{c.label}</span><Badge tone={c.kind === "Added" ? "ok" : c.kind === "Removed" ? "bad" : "info"}>{c.kind}</Badge></div>
                        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                          <div className="min-w-0 rounded bg-mist p-2"><p className="text-[11px] font-semibold text-steel">Before</p><p className="mt-1 whitespace-pre-wrap break-words text-xs">{c.before ?? "—"}</p></div>
                          <div className="min-w-0 rounded bg-mist p-2"><p className="text-[11px] font-semibold text-steel">After</p><p className="mt-1 whitespace-pre-wrap break-words text-xs">{c.after ?? "—"}</p></div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-xs text-steel">The saved form fields are unchanged.</p>}
              </section>
            ) : r.revision > 1 && rows !== null ? <p className="text-xs text-steel">The preceding revision&apos;s details are unavailable; changes cannot be compared.</p> : null}
            <section>
              <h4 className="mb-2 text-sm font-semibold">Submitted Details · V{r.revision}</h4>
              {rows === null ? <p className="text-sm text-steel">This older revision has no saved form details.</p> : rows.length ? (
                <dl className="min-w-0 divide-y divide-line rounded border border-line">
                  {rows.map(row => (
                    <div key={row.key} className="grid min-w-0 gap-1 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] sm:gap-3">
                      <dt className="break-words text-xs font-medium text-steel">{row.label}</dt>
                      <dd className="min-w-0 whitespace-pre-wrap break-words text-sm">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="text-sm text-steel">No recorded form values in this revision.</p>}
            </section>
          </div>
        </details>
      ))}
    </div>
  );
}
