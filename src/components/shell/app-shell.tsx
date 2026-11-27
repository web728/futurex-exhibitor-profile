"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Armchair,
  Bell,
  BookOpen,
  Building,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  DoorOpen,
  FileText,
  Handshake,
  IdCard,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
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
  Ticket,
  Truck,
  Type,
  Users,
  X,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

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

export type IconKey = keyof typeof ICONS;

export interface NavItem {
  href: string;
  label: string;
  icon: IconKey;
  badge?: string | number | null;
  section?: string;
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-0.5">
      {items.map((item, i) => {
        const Icon = ICONS[item.icon];
        const root = item.href === "/portal" || item.href === "/admin";
        const active = item.href === pathname || (!root && pathname.startsWith(`${item.href}/`));
        const showSection = !!item.section && item.section !== items[i - 1]?.section;
        return (
          <li key={item.href}>
            {showSection ? <p className="px-4 pb-1 pt-4 text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">{item.section}</p> : null}
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 border-l-4 px-4 py-1.5 text-[13px] font-medium leading-snug transition-colors",
                active ? "border-hazard bg-white/10 text-white" : "border-transparent text-white/75 hover:bg-white/5 hover:text-white",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="flex-1">{item.label}</span>
              {item.badge ? <span className="min-w-5 rounded-[2px] bg-hazard px-1.5 text-center text-[11px] font-bold text-ink">{item.badge}</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Brand() {
  return (
    <div className="bg-white px-4 py-3">
      <Image src="/brand/event-logo.png" alt="5th Odisha Mining & Infrastructure International Expo 2027" width={1200} height={430} className="h-auto w-full" priority />
    </div>
  );
}

export function AppShell({
  nav,
  user,
  portalLabel,
  signOut,
  children,
}: {
  nav: NavItem[];
  user: { name: string; email: string; roleLabel: string; company?: string | null };
  portalLabel: string;
  signOut: () => Promise<void>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);

  const sidebar = (onNavigate?: () => void) => (
    <div className="surface-dark flex h-full flex-col bg-ink text-white">
      <Brand />
      <div className="hazard-stripe h-1.5" aria-hidden />
      <p className="px-4 pt-4 text-[11px] font-bold uppercase tracking-[0.2em] text-hazard">{portalLabel}</p>
      <nav aria-label="Main" className="mt-1 flex-1 overflow-y-auto pb-4">
        <NavList items={nav} onNavigate={onNavigate} />
      </nav>
      <div className="border-t border-white/10 px-4 py-3">
        <p className="truncate text-sm font-semibold">{user.company ?? user.name}</p>
        <p className="truncate text-xs text-white/60">{user.email}</p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <Link href="/account/password" className="text-xs text-white/70 underline hover:text-white" onClick={onNavigate}>
            Change Password
          </Link>
          <form action={signOut}>
            <button type="submit" className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/80 hover:text-hazard">
              <LogOut className="size-3.5" aria-hidden /> Sign Out
            </button>
          </form>
        </div>
      </div>
      <div className="flex items-center justify-center bg-white px-4 py-2.5">
        {/* Futurex logo: 40px tall (25% larger than the original 32px), aspect ratio preserved by w-auto. */}
        <Image src="/brand/organizer-logo.png" alt="Organizer: Futurex Trade Fair & Events" width={1500} height={500} className="h-10 w-auto" />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:bg-hazard focus:px-3 focus:py-2 focus:font-semibold">
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block">{sidebar()}</aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-white px-3 lg:hidden">
        <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
          <DialogPrimitive.Trigger className="inline-flex h-10 w-10 items-center justify-center text-ink" aria-label="Open menu">
            <Menu className="size-6" />
          </DialogPrimitive.Trigger>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-ink/60" />
            <DialogPrimitive.Content className="fixed inset-y-0 left-0 z-50 w-[min(300px,85vw)] focus:outline-none">
              <DialogPrimitive.Title className="sr-only">Navigation</DialogPrimitive.Title>
              <DialogPrimitive.Description className="sr-only">Main navigation menu</DialogPrimitive.Description>
              <DialogPrimitive.Close className="absolute right-2 top-2 z-10 inline-flex h-9 w-9 items-center justify-center bg-ink text-white" aria-label="Close menu">
                <X className="size-5" />
              </DialogPrimitive.Close>
              {sidebar(() => setOpen(false))}
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
        <Image src="/brand/event-logo.png" alt="5th Odisha Mining Expo 2027" width={1200} height={430} className="h-10 w-auto" />
        <Link href={nav.find((n) => n.icon === "notifications")?.href ?? "#"} className="inline-flex h-10 w-10 items-center justify-center" aria-label="Notifications">
          <Bell className="size-5" />
        </Link>
      </header>

      <div className="lg:pl-64">
        <div className="hazard-stripe hidden h-1 lg:block" aria-hidden />
        <main id="main" className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
