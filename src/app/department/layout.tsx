import { AppShell } from "@/components/shell/app-shell";
import { requireDepartmentPage } from "@/server/session";
import { logoutAction } from "@/app/actions/auth";

export const dynamic = "force-dynamic";
export default async function DepartmentLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireDepartmentPage();
  const label = actor.role === "technical" ? "Technical Team" : "Accounts Team";
  return <AppShell nav={[{ href: "/department", label: "Review Dashboard", icon: "dashboard" }]} portalLabel={label} user={{ name: actor.name, email: actor.email, roleLabel: label }} signOut={logoutAction}>{children}</AppShell>;
}
