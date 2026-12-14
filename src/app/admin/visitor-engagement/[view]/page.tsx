import { engagementEnabled } from "@/server/engagement-enabled";
import { requireAdminPage } from "@/server/session";
import { EngagementPage } from "@/components/engagement/engagement-page";
import { notFound, redirect } from "next/navigation";
export const dynamic = "force-dynamic";
const views = ["registrations", "scan", "attendance", "leads", "history", "meetings", "integrations"] as const;
function isView(value: string): value is "registrations" | "scan" | "attendance" | "leads" | "history" | "meetings" | "integrations" { return (views as readonly string[]).includes(value); }
export default async function Page({ params }: { params: Promise<{ view: string }> }) {
  const actor = await requireAdminPage();
  if (!engagementEnabled()) redirect("/admin");
  const { view } = await params;
  if (!isView(view)) notFound();
  return <EngagementPage actor={actor} view={view}/>;
}
