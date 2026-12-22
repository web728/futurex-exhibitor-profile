
"use client";

import {
  useState,
  type ReactNode,
} from "react";

import Image from "next/image";
import { LogoutForm } from "@/components/logout-form";
import type { FormState } from "@/components/form-bits";
import Link from "next/link";

import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";

import * as DialogPrimitive from "@radix-ui/react-dialog";

import {
  Armchair,
  Bell,
  BookOpen,
  Building,
  CalendarDays,
  ChartColumn,
  ChevronRight,
  ClipboardCheck,
  DoorOpen,
  FileText,
  Handshake,
  IdCard,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LoaderCircle,
  LogOut,
  Megaphone,
  Menu,
  PackageMinus,
  PackagePlus,
  PenTool,
  QrCode,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  Ticket,
  Truck,
  Type,
  Users,
  X,
  Zap,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { usePortalSync } from "./portal-sync";

// ==============================================
// APPLICATION BRANDING
// ==============================================

const EVENT_LOGO = "/brand/5th-Odisha-mining.png";
const ORGANIZER_LOGO = "/brand/futurex-trade-&-fair.png";

const EVENT_NAME =
  "5th Odisha Mining & Infrastructure International Expo 2027";

// ==============================================
// NAVIGATION ICONS
// ==============================================

const ICONS = {
  dashboard: LayoutDashboard,
  profile: Building,
  stall: LayoutGrid,
  entryPass: PackagePlus,
  removalPass: PackageMinus,
  exitPass: DoorOpen,
  schedule: CalendarDays,
  services: Handshake,
  catalogue: BookOpen,
  fascia: Type,
  furniture: Armchair,
  power: Zap,
  design: PenTool,
  machinery: Truck,
  badges: IdCard,
  possession: KeyRound,
  passes: Ticket,
  documents: FileText,
  notifications: Bell,
  support: LifeBuoy,
  exhibitors: Users,
  approvals: ClipboardCheck,
  reports: ChartColumn,
  communications: Megaphone,
  settings: Settings,
  admins: Shield,
  audit: ScrollText,
  verify: QrCode,
} as const;

// ==============================================
// TYPES
// ==============================================

export type IconKey = keyof typeof ICONS;

export interface NavItem {
  href: string;
  label: string;
  icon: IconKey;
  badge?: string | number | null;
  section?: string;
}

interface ShellUser {
  name: string;
  email: string;
  roleLabel: string;
  company?: string | null;
}

interface AppShellProps {
  nav: NavItem[];
  user: ShellUser;
  portalLabel: string;
  signOut: () => Promise<FormState>;
  children: ReactNode;
}

interface SidebarProps {
  nav: NavItem[];
  user: ShellUser;
  portalLabel: string;
  activeHref?: string;
  signOut: () => Promise<FormState>;
  mobile?: boolean;
  onNavigate?: () => void;
}

// ==============================================
// HELPERS
// ==============================================

function getInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "U"
  );
}

function formatRole(role: string) {
  return role
    .replace(/_/g, " ")
    .trim();
}

function getActiveItem(
  items: NavItem[],
  pathname: string,
) {
  let active: NavItem | undefined;

  for (const item of items) {
    const root =
      item.href === "/admin" ||
      item.href === "/portal";

    const matches =
      pathname === item.href ||
      (!root &&
        pathname.startsWith(`${item.href}/`));

    if (
      matches &&
      (!active ||
        item.href.length > active.href.length)
    ) {
      active = item;
    }
  }

  return active;
}

function hasBadge(badge: NavItem["badge"]) {
  if (typeof badge === "number") {
    return Number.isFinite(badge) && badge > 0;
  }

  return Boolean(
    badge &&
    badge.trim() &&
    badge !== "0",
  );
}

function formatBadge(badge: NavItem["badge"]) {
  return typeof badge === "number" && badge > 99
    ? "99+"
    : badge;
}

// ==============================================
// USER AVATAR
// ==============================================

function UserAvatar({
  name,
  light = false,
  className,
}: {
  name: string;
  light?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center",
        "rounded-[4px] border text-xs font-bold",
        "tracking-wide",
        light
          ? "border-hazard/25 bg-hazard-soft text-ink"
          : "border-hazard/30 bg-hazard text-ink",
        className,
      )}
    >
      {getInitials(name)}
    </div>
  );
}

// ==============================================
// EVENT BRANDING
// ==============================================

function Brand({
  mobile = false,
}: {
  mobile?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center",
        "px-5 pb-4 pt-4",
        mobile && "pr-12",
        "[@media(max-height:760px)]:pb-2.5",
        "[@media(max-height:760px)]:pt-3",
      )}
    >
      <Image
        src={EVENT_LOGO}
        alt={EVENT_NAME}
        width={1200}
        height={430}
        sizes="218px"
        className="h-auto max-h-[78px] w-[218px] max-w-full object-contain [@media(max-height:760px)]:max-h-[64px]"
        priority={!mobile}
      />
    </div>
  );
}

// ==============================================
// PORTAL IDENTITY
// ==============================================

function PortalIdentity({
  portalLabel,
}: {
  portalLabel: string;
}) {
  const [portal, ...roleParts] =
    portalLabel.split("·");

  const role = roleParts.join("·").trim();

  return (
    <div className="shrink-0 px-3 pb-3 pt-3">
      <div className="flex min-w-0 items-center gap-2.5 rounded-[4px] border border-white/[0.08] bg-white/[0.035] px-2.5 py-2.5">

        <div className="flex size-8 shrink-0 items-center justify-center rounded-[3px] border border-hazard/20 bg-hazard/10">
          <ShieldCheck
            className="size-4 text-hazard"
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0 flex-1">
          <p className="break-words text-[11px] font-semibold leading-snug text-white">
            {portal.trim()}
          </p>

          {role ? (
            <p className="mt-1 break-words text-[10px] font-medium leading-snug text-white/60">
              {role}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ==============================================
// NAVIGATION LIST
// ==============================================

function NavList({
  items,
  activeHref,
  onNavigate,
}: {
  items: NavItem[];
  activeHref?: string;
  onNavigate?: () => void;
}) {
  return (
    <ul className="space-y-0.5 px-3">
      {items.map((item, index) => {
        const Icon = ICONS[item.icon];

        const active =
          item.href === activeHref;

        const showSection =
          Boolean(item.section) &&
          item.section !==
            items[index - 1]?.section;

        const badgeVisible =
          hasBadge(item.badge);

        return (
          <li
            key={item.href}
            className="min-w-0"
          >
            {/* Section heading */}
            {showSection ? (
              <div
                className={cn(
                  "mb-1.5 px-2 pt-3.5",
                  index === 0
                    ? "pt-1"
                    : "mt-2 border-t border-white/[0.07]",
                )}
              >
                <p className="text-[10px] font-semibold uppercase leading-relaxed tracking-[0.13em] text-white/45">
                  {item.section}
                </p>
              </div>
            ) : null}

            {/* Navigation item */}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={
                active ? "page" : undefined
              }
              className={cn(
                "group relative flex min-h-9 min-w-0",
                "items-center gap-2.5",
                "rounded-[4px] border border-transparent",
                "px-2.5 py-[7px]",
                "text-[12px] leading-snug",
                "tracking-[-0.005em]",
                "transition-colors duration-150",
                "focus-visible:outline-offset-0",

                active
                  ? "border-hazard/30 bg-hazard font-bold text-ink"
                  : "font-medium text-white/75 hover:border-white/[0.06] hover:bg-white/[0.055] hover:text-white",
              )}
            >
              <Icon
                className={cn(
                  "size-4 shrink-0",
                  "transition-colors duration-150",

                  active
                    ? "text-ink"
                    : "text-white/55 group-hover:text-hazard",
                )}
                aria-hidden="true"
              />

              <span className="min-w-0 flex-1 break-words">
                {item.label}
              </span>

              {/* Approval / notification badge */}
              {badgeVisible ? (
                <span
                  title={String(item.badge)}
                  className={cn(
                    "tabular inline-flex min-h-5 min-w-5",
                    "shrink-0 items-center justify-center",
                    "rounded-[3px] px-1.5",
                    "text-[10px] font-bold leading-none",

                    active
                      ? "bg-ink text-hazard"
                      : "bg-hazard text-ink",
                  )}
                >
                  {formatBadge(item.badge)}
                </span>
              ) : active ? (
                <ChevronRight
                  className="size-3.5 shrink-0 text-ink/60"
                  aria-hidden="true"
                />
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// ==============================================
// ACCOUNT ACTION STYLING
// ==============================================

const accountActionClass = cn(
  "inline-flex min-h-8 min-w-0",
  "items-center justify-center gap-1.5",
  "rounded-[3px] border border-white/10",
  "px-2 py-1.5",
  "text-[11px] font-medium leading-snug",
  "text-white/80",
  "transition-colors duration-150",
  "hover:border-white/20",
  "hover:bg-white/[0.07] hover:text-white",
  "focus-visible:outline-offset-0",
);

// ==============================================
// SIGN OUT BUTTON
// ==============================================

function SignOutButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={cn(
        accountActionClass,
        "w-full whitespace-normal",
        "hover:border-hazard/30",
        "hover:bg-hazard/10 hover:text-hazard",
        "disabled:cursor-not-allowed disabled:opacity-60",
      )}
    >
      {pending ? (
        <LoaderCircle
          className="size-3.5 shrink-0 motion-safe:animate-spin"
          aria-hidden="true"
        />
      ) : (
        <LogOut
          className="size-3.5 shrink-0"
          aria-hidden="true"
        />
      )}

      <span className="min-w-0">
        {pending ? "Signing Out…" : "Sign Out"}
      </span>
    </button>
  );
}

// ==============================================
// SIDEBAR USER ACCOUNT
// ==============================================

function SidebarAccount({
  user,
  signOut,
  onNavigate,
}: {
  user: ShellUser;
  signOut: () => Promise<FormState>;
  onNavigate?: () => void;
}) {
  const displayName =
    user.company || user.name;

  return (
    <div className="shrink-0 border-t border-white/[0.08] px-3 pb-2.5 pt-3">

      <div className="min-w-0 rounded-[4px] border border-white/[0.08] bg-white/[0.035] p-2.5">

        {/* Account identity */}
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar name={displayName} />

          <div className="min-w-0 flex-1">
            <p
              title={displayName}
              className="truncate text-xs font-semibold leading-snug text-white"
            >
              {displayName}
            </p>

            <p
              title={formatRole(user.roleLabel)}
              className="mt-1 truncate text-[10px] font-medium capitalize leading-snug text-white/55"
            >
              {formatRole(user.roleLabel)}
            </p>
          </div>
        </div>

        {/* Account email */}
        <p
          title={user.email}
          className="mt-2 truncate text-[10px] leading-relaxed text-white/60"
        >
          {user.email}
        </p>

        {/* Password and logout actions */}
        <div className="mt-2.5 grid min-w-0 grid-cols-2 gap-1.5">
          <Link
            href="/account/password"
            onClick={onNavigate}
            title="Change Password"
            aria-label="Change Password"
            className={accountActionClass}
          >
            <KeyRound
              className="size-3.5 shrink-0"
              aria-hidden="true"
            />

            <span className="min-w-0">
              Password
            </span>
          </Link>

          <LogoutForm
            action={signOut}
            className="min-w-0"
          >
            <SignOutButton />
          </LogoutForm>
        </div>
      </div>
    </div>
  );
}

// ==============================================
// ORGANIZER BRANDING
// ==============================================

function OrganizerBrand() {
  return (
    <div className="shrink-0 px-4 pb-3 pt-1.5 text-center">

      <div className="mb-2 flex items-center justify-center gap-2">
        <span
          className="h-px flex-1 bg-white/10"
          aria-hidden="true"
        />

        <p className="shrink-0 text-[9px] font-medium uppercase tracking-[0.16em] text-white/45">
          Organized By
        </p>

        <span
          className="h-px flex-1 bg-white/10"
          aria-hidden="true"
        />
      </div>

      <Image
        src={ORGANIZER_LOGO}
        alt="Futurex Group"
        width={1500}
        height={500}
        sizes="132px"
        className="mx-auto h-auto max-h-10 w-[132px] max-w-full object-contain [@media(max-height:760px)]:max-h-8"
      />

      <p className="mt-1.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-white/65">
        Futurex Group
      </p>
    </div>
  );
}

// ==============================================
// MAIN SIDEBAR
// ==============================================

function Sidebar({
  nav,
  user,
  portalLabel,
  activeHref,
  signOut,
  mobile = false,
  onNavigate,
}: SidebarProps) {
  return (
    <div
      className={cn(
        "surface-dark relative flex h-full min-h-0 flex-col",
        "overflow-y-auto text-white",
        "bg-gradient-to-b from-[#292b2b] via-[#202222] to-[#191b1b]",
        "[scrollbar-width:thin]",
        "[scrollbar-color:rgba(255,255,255,0.14)_transparent]",
      )}
    >
      {/* Exhibition branding */}
      <Brand mobile={mobile} />

      {/* Industrial accent */}
      <div
        className="hazard-stripe h-[3px] shrink-0 opacity-90"
        aria-hidden="true"
      />

      {/* Portal identity */}
      <PortalIdentity
        portalLabel={portalLabel}
      />

      {/* Scrollable navigation */}
      <nav
        aria-label={
          mobile
            ? "Mobile main navigation"
            : "Main navigation"
        }
        className={cn(
          "min-h-[100px] flex-1 overflow-y-auto",
          "overscroll-contain pb-3",
          "[scrollbar-width:thin]",
          "[scrollbar-color:rgba(255,255,255,0.14)_transparent]",
        )}
      >
        <NavList
          items={nav}
          activeHref={activeHref}
          onNavigate={onNavigate}
        />
      </nav>

      {/* Account details */}
      <SidebarAccount
        user={user}
        signOut={signOut}
        onNavigate={onNavigate}
      />

      {/* Organizer branding */}
      <OrganizerBrand />
    </div>
  );
}

// ==============================================
// NOTIFICATION BUTTON
// ==============================================

function NotificationButton({
  item,
  active = false,
}: {
  item?: NavItem;
  active?: boolean;
}) {
  if (!item) return null;

  const unread = hasBadge(item.badge);

  return (
    <Link
      href={item.href}
      title="Notifications"
      aria-current={active ? "page" : undefined}
      aria-label={
        unread
          ? `Notifications, ${item.badge} unread`
          : "Notifications"
      }
      className={cn(
        "relative inline-flex size-9 shrink-0",
        "items-center justify-center rounded-[4px]",
        "border transition-colors duration-150",

        active
          ? "border-hazard/40 bg-hazard-soft text-ink"
          : "border-line bg-white text-ink-2 hover:border-steel/50 hover:bg-mist",
      )}
    >
      <Bell
        className="size-[18px]"
        aria-hidden="true"
      />

      {unread ? (
        <span className="tabular absolute -right-1 -top-1 flex min-h-4 min-w-4 items-center justify-center rounded-[3px] border border-white bg-hazard px-1 text-[9px] font-bold leading-none text-ink">
          {formatBadge(item.badge)}
        </span>
      ) : null}
    </Link>
  );
}

// ==============================================
// MOBILE HEADER AND DRAWER
// ==============================================

function MobileHeader({
  nav,
  user,
  portalLabel,
  activeHref,
  signOut,
  notification,
}: {
  nav: NavItem[];
  user: ShellUser;
  portalLabel: string;
  activeHref?: string;
  signOut: () => Promise<FormState>;
  notification?: NavItem;
}) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-20 grid h-14 min-w-0 grid-cols-[40px_minmax(0,1fr)_40px] items-center gap-3 border-b border-line bg-white px-3 shadow-sm sm:px-4 lg:hidden">

      <DialogPrimitive.Root
        open={open}
        onOpenChange={setOpen}
      >
        <DialogPrimitive.Trigger
          aria-label="Open navigation menu"
          className="inline-flex size-10 items-center justify-center rounded-[4px] text-ink transition-colors duration-150 hover:bg-mist"
        >
          <Menu
            className="size-[22px]"
            aria-hidden="true"
          />
        </DialogPrimitive.Trigger>

        <DialogPrimitive.Portal>
          {/* Drawer overlay */}
          <DialogPrimitive.Overlay
            className="fixed inset-0 z-40 bg-ink/60 motion-safe:data-[state=open]:animate-soft-fade"
          />

          {/* Mobile sidebar drawer */}
          <DialogPrimitive.Content
            className={cn(
              "fixed inset-y-0 left-0 z-50",
              "h-dvh w-[min(288px,88vw)]",
              "bg-ink shadow-xl outline-none",
              "motion-safe:data-[state=open]:animate-[shell-drawer-in_200ms_cubic-bezier(.22,1,.36,1)_both]",
            )}
          >
            <DialogPrimitive.Title className="sr-only">
              Navigation
            </DialogPrimitive.Title>

            <DialogPrimitive.Description className="sr-only">
              Main portal navigation menu
            </DialogPrimitive.Description>

            <DialogPrimitive.Close
              aria-label="Close navigation menu"
              className="absolute right-2 top-2 z-10 inline-flex size-8 items-center justify-center rounded-[3px] border border-white/15 bg-ink text-white transition-colors duration-150 hover:bg-white/10"
            >
              <X
                className="size-4"
                aria-hidden="true"
              />
            </DialogPrimitive.Close>

            <Sidebar
              nav={nav}
              user={user}
              portalLabel={portalLabel}
              activeHref={activeHref}
              signOut={signOut}
              mobile
              onNavigate={() => setOpen(false)}
            />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Centered mobile branding */}
      <div className="flex min-w-0 justify-center">
        <Image
          src={EVENT_LOGO}
          alt={EVENT_NAME}
          width={1200}
          height={430}
          sizes="150px"
          className="h-auto max-h-10 w-[150px] max-w-full object-contain"
          priority
        />
      </div>

      {/* Notification action */}
      <div className="flex justify-end">
        <NotificationButton
          item={notification}
          active={
            notification?.href === activeHref
          }
        />
      </div>
    </header>
  );
}

// ==============================================
// DESKTOP HEADER
// ==============================================

function DesktopHeader({
  user,
  portalLabel,
  activeItem,
  notification,
}: {
  user: ShellUser;
  portalLabel: string;
  activeItem?: NavItem;
  notification?: NavItem;
}) {
  const displayName =
    user.company || user.name;

  const ActiveIcon = activeItem
    ? ICONS[activeItem.icon]
    : ShieldCheck;

  return (
    <header
      className={cn(
        "sticky top-0 z-20 hidden",
        "h-16 min-w-0 items-center justify-between",
        "gap-5 border-b border-line bg-white",
        "px-5 xl:px-7",
        "shadow-[0_1px_3px_rgba(32,34,34,0.025)]",
        "lg:flex",
      )}
    >
      {/* Current workspace */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-[4px] border border-line bg-mist/60">
          <ActiveIcon
            className="size-4 text-ink-2"
            aria-hidden="true"
          />
        </div>

        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-medium leading-snug text-steel">
            <span className="shrink-0">
              Workspace
            </span>

            <ChevronRight
              className="size-3 shrink-0"
              aria-hidden="true"
            />

            <span className="truncate">
              {activeItem?.section ??
                portalLabel.split("·")[0].trim()}
            </span>
          </div>

          <p className="mt-1 truncate text-sm font-semibold leading-snug tracking-[-0.015em] text-ink">
            {activeItem?.label ?? "Account"}
          </p>
        </div>
      </div>

      {/* Desktop account controls */}
      <div className="flex shrink-0 items-center gap-3.5">

        <NotificationButton
          item={notification}
          active={
            notification?.href === activeItem?.href
          }
        />

        <span
          className="h-8 w-px bg-line"
          aria-hidden="true"
        />

        {/* Account information */}
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar
            name={displayName}
            light
          />

          <div className="hidden min-w-0 max-w-[190px] xl:block">
            <p
              title={displayName}
              className="truncate text-xs font-semibold leading-snug text-ink"
            >
              {displayName}
            </p>

            <p className="mt-1 truncate text-[10px] font-medium capitalize leading-snug text-steel">
              {formatRole(user.roleLabel)}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}

// ==============================================
// APPLICATION SHELL
// ==============================================

export function AppShell({
  nav,
  user,
  portalLabel,
  signOut,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  usePortalSync(pathname);

  const activeItem = getActiveItem(
    nav,
    pathname,
  );

  const notification = nav.find(
    (item) => item.icon === "notifications",
  );

  return (
    <div className="min-h-dvh bg-[#f5f5f4]">

      {/* Keyboard navigation accessibility */}
      <a
        href="#main"
        className={cn(
          "sr-only focus:not-sr-only",
          "focus:fixed focus:left-2 focus:top-2",
          "focus:z-[60] focus:rounded-[3px]",
          "focus:bg-hazard focus:px-3 focus:py-2",
          "focus:text-sm focus:font-semibold focus:text-ink",
        )}
      >
        Skip to content
      </a>

      {/* =======================================
          DESKTOP SIDEBAR
          ======================================= */}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30",
          "hidden h-dvh w-[252px]",
          "border-r border-black/10",
          "bg-ink lg:block",
          "2xl:w-[264px]",
        )}
      >
        <Sidebar
          nav={nav}
          user={user}
          portalLabel={portalLabel}
          activeHref={activeItem?.href}
          signOut={signOut}
        />
      </aside>

      {/* =======================================
          APPLICATION WORKSPACE
          ======================================= */}

      <div className="min-w-0 lg:pl-[252px] 2xl:pl-[264px]">

        {/* Mobile navigation */}
        <MobileHeader
          nav={nav}
          user={user}
          portalLabel={portalLabel}
          activeHref={activeItem?.href}
          signOut={signOut}
          notification={notification}
        />

        {/* Desktop navigation */}
        <DesktopHeader
          user={user}
          portalLabel={portalLabel}
          activeItem={activeItem}
          notification={notification}
        />

        {/* Compact brand accent */}
        <div
          className="h-[2px] bg-hazard"
          aria-hidden="true"
        />

        {/* Main page content */}
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            "mx-auto w-full min-w-0",
            "max-w-[1680px]",
            "px-4 py-5",
            "sm:px-5 sm:py-6",
            "xl:px-7 xl:py-7",
            "2xl:px-8",
            "focus:outline-none",
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
