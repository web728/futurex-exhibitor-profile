import { requireExhibitorPage } from "@/server/session";
import { EngagementPage } from "@/components/engagement/engagement-page";
export const dynamic = "force-dynamic";
export default async function Page() {
  const actor = await requireExhibitorPage();
  return <EngagementPage actor={actor} view="overview"/>;
}
