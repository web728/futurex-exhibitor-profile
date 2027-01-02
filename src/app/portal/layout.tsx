import { engagementEnabled } from "@/server/engagement-enabled";
import { AppShell, type NavItem } from "@/components/shell/app-shell";
import { logoutAction } from "@/app/actions/auth";
import { requireExhibitorPage } from "@/server/session";
import { Company, Stall } from "@/server/models";
import { oid } from "@/server/actor";
import { unreadCount } from "@/server/services/notify";
import { applicability } from "@/server/services/modules";
import { MODULE_KEYS, MODULE_LABELS, MODULE_PATHS, PASS_TYPE_LABELS, type ModuleKey } from "@/lib/constants";

export const dynamic = "force-dynamic";

const ICON: Record<ModuleKey, NavItem["icon"]> = {
  catalogue: "catalogue",
  fascia: "fascia",
  furniture: "furniture",
  power: "power",
  design: "design",
  machinery: "machinery",
  badges: "badges",
  possession: "possession",
};

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireExhibitorPage();
  const [company, stall, unread] = await Promise.all([
    Company.findById(oid(actor.companyId!), { legalName: 1, displayName: 1 }).lean(),
    Stall.findOne({ eventId: oid(actor.eventId), companyId: oid(actor.companyId!) }, { scheme: 1 }).lean(),
    unreadCount(actor.userId),
  ]);
  const nav: NavItem[] = [
    { href: "/portal", label: "Dashboard", icon: "dashboard" },
    { href: "/portal/profile", label: "Company Profile", icon: "profile" },
    { href: "/portal/stall", label: "Stall Details", icon: "stall" },
    ...MODULE_KEYS.filter((m) => applicability(m, stall ?? null) !== "not_applicable").map((m) => ({ href: `/portal/${MODULE_PATHS[m]}`, label: MODULE_LABELS[m], icon: ICON[m], section: "Exhibitor Forms" })),
    { href: "/portal/passes/entry", label: PASS_TYPE_LABELS.material_entry, icon: "entryPass", section: "On Site" },
    { href: "/portal/passes/removal", label: PASS_TYPE_LABELS.temporary_removal, icon: "removalPass", section: "On Site" },
    { href: "/portal/passes/exit", label: PASS_TYPE_LABELS.exit, icon: "exitPass", section: "On Site" },
    ...(engagementEnabled() ? ([
      { href: "/portal/visitor-leads/scan", label: "Scan Visitor", icon: "verify", section: "Business Networking" },
      { href: "/portal/visitor-leads/leads", label: "My Leads", icon: "exhibitors", section: "Business Networking" },
      { href: "/portal/visitor-leads/meetings", label: "Meetings & Messages", icon: "schedule", section: "Business Networking" },
      { href: "/portal/visitor-leads/roi", label: "Performance Report", icon: "reports", section: "Business Networking" },
    ] satisfies NavItem[]) : []),
    { href: "/portal/file-recovery", label: "Missing Files Recovery", icon: "documents", section: "Information" },
    { href: "/portal/downloads", label: "Downloads & Resources", icon: "documents", section: "Information" },
    { href: "/portal/notifications", label: "Notifications", icon: "notifications", badge: unread || null, section: "Information" },
    { href: "/portal/schedule", label: "Exhibition Schedule", icon: "schedule", section: "Information" },
    { href: "/portal/services", label: "Service Partners", icon: "services", section: "Information" },
    { href: "/portal/support", label: "Help and Support", icon: "support", section: "Information" },
  ];
  return (
    <AppShell nav={nav} portalLabel="Exhibitor Portal" user={{ name: actor.name, email: actor.email, roleLabel: "Exhibitor", company: company?.displayName || company?.legalName }} signOut={logoutAction}>
      {children}
    </AppShell>
  );
}
