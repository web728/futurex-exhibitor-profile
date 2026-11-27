import type { Metadata } from "next";
import { requireExhibitorPage } from "@/server/session";
import { NotificationsList } from "@/components/notifications-list";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const actor = await requireExhibitorPage();
  return <NotificationsList userId={actor.userId} linkPrefix="/portal" />;
}
