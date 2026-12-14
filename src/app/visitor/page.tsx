import { redirect } from "next/navigation";
import { engagementEnabled, nativeRegistrationEnabled } from "@/server/engagement-enabled";
import { VisitorPortal } from "@/components/engagement/visitor-portal";
export const dynamic = "force-dynamic";
export const metadata = { title: "Visitor Connect" };
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (!engagementEnabled()) redirect("/");
  const { view } = await searchParams;
  return <VisitorPortal allowRegistration={nativeRegistrationEnabled()} initialTab={view === "matches" ? "matches" : "directory"} aiConfigured={!!process.env.ENGAGEMENT_OPENAI_API_KEY}/>;
}
