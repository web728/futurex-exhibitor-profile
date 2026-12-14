import { redirect } from "next/navigation";
import { engagementEnabled } from "@/server/engagement-enabled";
import { requireAdminPage } from "@/server/session";
import { EngagementPage } from "@/components/engagement/engagement-page";
export const dynamic = "force-dynamic";
export default async function Page() {
  const actor = await requireAdminPage();
  if (!engagementEnabled()) redirect("/admin");
  return <EngagementPage actor={actor} view="overview"/>;
}
