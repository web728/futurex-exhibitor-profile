import Link from "next/link";
import { listNotifications } from "@/server/services/notify";
import { markReadAction } from "@/app/actions/portal";
import { EmptyState, PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/form-bits";
import { formatIST } from "@/lib/dates";

export async function NotificationsList({ userId, back }: { userId: string; linkPrefix: string; back?: React.ReactNode }) {
  const items = await listNotifications(userId, 100);
  const unread = items.filter((i) => !i.readAt).length;
  return (
    <>
      <PageHeader
        title="Notifications"
        description={back}
        actions={
          unread ? (
            <form
              action={async () => {
                "use server";
                await markReadAction();
              }}
            >
              <SubmitButton variant="outline" size="sm">
                Mark All as Read
              </SubmitButton>
            </form>
          ) : null
        }
      />
      {items.length ? (
        <ul className="divide-y divide-line border border-line">
          {items.map((n) => (
            <li key={n._id.toString()} className={n.readAt ? "px-5 py-4" : "border-l-4 border-l-hazard bg-hazard-soft/40 px-5 py-4"}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className={n.readAt ? "font-semibold" : "font-bold"}>{n.title}</p>
                <p className="text-xs text-steel">{formatIST(n.createdAt)}</p>
              </div>
              {n.body ? <p className="mt-1 whitespace-pre-line text-sm">{n.body}</p> : null}
              {n.link && n.link.startsWith("/") ? (
                <Link href={n.link} className="mt-1 inline-block text-sm underline">
                  View
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No notifications yet" />
      )}
    </>
  );
}
