
import type { Metadata } from "next";

import { requireAdminPage } from "@/server/session";
import { NotificationsList } from "@/components/notifications-list";

export const metadata: Metadata = {
  title: "Notifications",
};

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
  const actor = await requireAdminPage();

  return (
    <NotificationsList
      userId={actor.userId}
      linkPrefix="/admin"
    />
  );
}
