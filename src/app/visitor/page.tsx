import { engagementEnabled, nativeRegistrationEnabled } from "@/server/engagement-enabled";
import { VisitorPortal } from "@/components/engagement/visitor-portal";
export const dynamic = "force-dynamic";
export const metadata = { title: "Visitor Connect" };
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (!engagementEnabled()) return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-bold">Futurex Visitor Connect</h1><p className="mt-3">Visitor networking is not enabled for this deployment. Contact the organizer. Your existing exhibition badge is unaffected.</p></main>;
  const { view } = await searchParams;
  return <VisitorPortal allowRegistration={nativeRegistrationEnabled()} initialTab={view === "matches" ? "matches" : "directory"} aiConfigured={!!process.env.ENGAGEMENT_OPENAI_API_KEY}/>;
}
