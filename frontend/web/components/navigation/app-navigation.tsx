"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, CalendarDays, Users, ScanLine, Wallet, ShieldCheck, Settings, Ticket,
} from "lucide-react";
import { SignOutButton } from "@/app/organizer/sign-out-button";
import { Badge } from "@/components/ui/ro-ui";

export type NavigationItem = { label: string; href: string; description?: string };

function navigationIcon(item: NavigationItem) {
  const path = item.href;
  if (path === "/organizer") return LayoutDashboard;
  if (path.includes("/events") || path === "/admin/review") return CalendarDays;
  if (path.includes("customers") || path.includes("people") || path.includes("agents")) return Users;
  if (path.includes("cash-sales") || path.includes("/fees")) return Wallet;
  if (path.includes("check-in")) return ScanLine;
  if (path.includes("reconciliation")) return ShieldCheck;
  if (path.includes("permissions")) return Settings;
  return Ticket;
}

export function AppNavigation({
  items,
  userName,
  role,
}: {
  items: NavigationItem[];
  userName: string;
  role?: string | null;
}) {
  const pathname = usePathname();
  const initials = userName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "RO";

  return (
    <header className="sticky top-0 z-[60] border-b border-slate-200/80 bg-white/95 shadow-[0_4px_24px_rgba(17,19,38,.035)] backdrop-blur-xl">
      <div className="mx-auto flex min-h-[4.5rem] max-w-[1440px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/organizer" aria-label="RO TICKETS, tableau de bord" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl pr-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#17152b] text-xs font-black tracking-tight text-white shadow-sm">
            <span className="text-violet-300">RO</span>
          </span>
          <span className="text-[15px] font-black tracking-[-.055em] text-[#111326]">TICKETS<span className="text-[#ff713d]">.</span></span>
        </Link>

        <nav
          aria-label="Navigation principale"
          className="order-3 -mx-4 flex min-w-0 flex-1 snap-x snap-mandatory items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:order-2 sm:mx-0 sm:justify-center sm:overflow-visible sm:border-0 sm:px-0 sm:py-0"
        >
          {items.map((item) => {
            const Icon = navigationIcon(item);
            const active = pathname === item.href || (item.href !== "/organizer" && pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={[
                  "inline-flex min-h-10 shrink-0 snap-start items-center gap-2 rounded-xl px-3 text-xs font-bold transition-colors focus-visible:outline-offset-[-2px] sm:px-3.5 sm:text-sm",
                  active
                    ? "bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-100"
                    : "text-slate-500 hover:bg-slate-50 hover:text-slate-950",
                ].join(" ")}
              >
                <Icon size={16} strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2.5 sm:ml-0 sm:gap-3">
          <span className="hidden h-9 w-9 items-center justify-center rounded-full bg-[#f1efff] text-xs font-black text-violet-800 sm:inline-flex" aria-hidden="true">{initials}</span>
          <div className="hidden max-w-36 text-right lg:block">
            <p className="truncate text-xs font-bold text-slate-900">{userName}</p>
            <Badge tone="neutral" className="mt-1 px-2 py-0 text-[9px] uppercase tracking-wider">{(role || "MEMBRE").replaceAll("_", " ")}</Badge>
          </div>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
