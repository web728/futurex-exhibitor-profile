import { redirect } from "next/navigation";
import { engagementEnabled } from "@/server/engagement-enabled";
import { requireExhibitorPage } from "@/server/session";
import { EngagementPage } from "@/components/engagement/engagement-page";
export const dynamic = "force-dynamic";
export default async function Page() {
  const actor = await requireExhibitorPage();
  if (!engagementEnabled()) redirect("/portal");
  return <EngagementPage actor={actor} view="overview"/>;
}
