import { engagementEnabled } from "@/server/engagement-enabled";
import { requireExhibitorPage } from "@/server/session";
import { EngagementPage } from "@/components/engagement/engagement-page";
import { notFound, redirect } from "next/navigation";
export const dynamic = "force-dynamic";
const views = ["scan", "leads", "history", "meetings", "roi", "messages"] as const;
function isView(value: string): value is "scan" | "leads" | "history" | "meetings" | "roi" | "messages" { return (views as readonly string[]).includes(value); }
export default async function Page({ params }: { params: Promise<{ view: string }> }) {
  const actor = await requireExhibitorPage();
  if (!engagementEnabled()) redirect("/portal");
  const { view } = await params;
  if (!isView(view)) notFound();
  return <EngagementPage actor={actor} view={view}/>;
}
