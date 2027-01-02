import { engagementEnabled } from "@/server/engagement-enabled";

import type { ReactNode } from "react";

import {
  AppShell,
  type NavItem,
} from "@/components/shell/app-shell";

import { logoutAction } from "@/app/actions/auth";
import { requireAdminPage } from "@/server/session";
import { unreadCount } from "@/server/services/notify";
import { Pass, ModuleSubmission } from "@/server/models";
import { oid } from "@/server/actor";
import { APPROVAL_MODULES } from "@/server/services/modules";

export const dynamic = "force-dynamic";

interface AdminLayoutProps {
  children: ReactNode;
}

export default async function AdminLayout({
  children,
}: Readonly<AdminLayoutProps>) {
  const actor = await requireAdminPage();

  const eventId = oid(actor.eventId);

  const superAdmin = actor.role === "super_admin";

  // Execute independent database queries in parallel.
  const [unread, passPending, modulePending] =
    await Promise.all([
      unreadCount(actor.userId),

      Pass.countDocuments({
        eventId,
        status: "submitted",
      }),

      ModuleSubmission.countDocuments({
        eventId,
        status: "submitted",
        module: {
          $in: APPROVAL_MODULES,
        },
      }),
    ]);

  const pendingApprovals = passPending + modulePending;

  const nav: NavItem[] = [
    // Primary navigation
    {
      href: "/admin",
      label: "Dashboard",
      icon: "dashboard",
    },
    {
      href: "/admin/exhibitors",
      label: "Exhibitors",
      icon: "exhibitors",
    },
    {
      href: "/admin/approvals",
      label: "Approvals",
      icon: "approvals",
      badge: pendingApprovals || null,
    },
    { href: "/admin/payment-approvals", label: "Payment Approvals", icon: "approvals" },
    {
      href: "/admin/passes",
      label: "Passes",
      icon: "passes",
    },
    {
      href: "/admin/verify",
      label: "Verify Pass",
      icon: "verify",
    },

    ...(engagementEnabled() ? ([
      { href: "/admin/visitor-engagement", label: "Visitor Dashboard", icon: "dashboard", section: "Visitor Management" },
      { href: "/admin/visitor-engagement/registrations", label: "All Visitors", icon: "exhibitors", section: "Visitor Management" },
      { href: "/admin/visitor-engagement/scan", label: "Entry Scanner", icon: "verify", section: "Visitor Management" },
      { href: "/admin/visitor-engagement/leads", label: "Lead Analytics", icon: "reports", section: "Business Networking" },
      { href: "/admin/visitor-engagement/meetings", label: "Meetings", icon: "schedule", section: "Business Networking" },
    ] satisfies NavItem[]) : []),
    // Operations
    {
      href: "/admin/reports",
      label: "Reports and Exports",
      icon: "reports",
      section: "Operations",
    },
    { href: "/admin/file-recovery", label: "Missing Files Recovery", icon: "documents", section: "Operations" },
    {
      href: "/admin/communications",
      label: "Communications",
      icon: "communications",
      section: "Operations",
    },
    {
      href: "/admin/notifications",
      label: "Notifications",
      icon: "notifications",
      badge: unread || null,
      section: "Operations",
    },

    // Configuration
    {
      href: "/admin/settings",
      label: "Settings",
      icon: "settings",
      section: "Configuration",
    },

    ...(superAdmin
      ? ([
          {
            href: "/admin/admins",
            label: "Admin Team",
            icon: "admins",
            section: "Configuration",
          },
        ] satisfies NavItem[])
      : []),

    {
      href: "/admin/audit",
      label: "Audit Log",
      icon: "audit",
      section: "Configuration",
    },
  ];

  return (
    <AppShell
      nav={nav}
      portalLabel={
        superAdmin
          ? "Organizer · Super Admin"
          : "Organizer · Admin"
      }
      user={{
        name: actor.name,
        email: actor.email,
        roleLabel: actor.role,
      }}
      signOut={logoutAction}
    >
      {children}
    </AppShell>
  );
}
