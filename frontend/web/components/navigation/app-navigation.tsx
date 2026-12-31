"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, CalendarDays, Users, ScanLine, Wallet, ShieldCheck, Settings, Ticket } from "lucide-react";
import { SignOutButton } from "@/app/organizer/sign-out-button";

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

export function AppNavigation({ items, userName, role }: { items: NavigationItem[]; userName: string; role?: string | null }) {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-[60] border-b border-slate-200/90 bg-white/90 shadow-[0_1px_0_rgba(15,23,42,.02)] backdrop-blur-xl supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 sm:flex-nowrap sm:px-6 sm:py-3">
        <div className="flex min-h-11 shrink-0 items-center gap-2">
          <Link href={pathname.startsWith("/admin") ? "/admin" : "/organizer"} className="flex items-center rounded-lg pr-1 text-lg font-black tracking-tight text-slate-950 focus-visible:outline-offset-2">
            <span className="text-violet-700">RO</span> TICKETS<span className="text-orange-500">.</span>
          </Link>
          <span className="hidden rounded-full border border-violet-100 bg-violet-50 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-violet-700 lg:inline-flex">
            {pathname.startsWith("/admin") ? "Administration" : "Organisateur"}
          </span>
        </div>
        <nav aria-label="Navigation principale" className="order-3 -mx-3 flex w-[calc(100%+1.5rem)] min-w-0 snap-x snap-mandatory items-center gap-1 overflow-x-auto overscroll-x-contain px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:order-2 sm:mx-0 sm:w-auto sm:flex-1 sm:justify-center sm:overflow-visible sm:px-0 sm:pb-0">
          {items.map((item) => {
            const Icon = navigationIcon(item);
            const active = pathname === item.href || (item.href !== "/organizer" && pathname.startsWith(item.href + "/"));
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-offset-[-2px] ${active ? "bg-violet-100 text-violet-900" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}>
                <Icon size={16} aria-hidden="true" />{item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex min-h-11 shrink-0 items-center gap-2 sm:ml-0 sm:gap-3">
          <div className="hidden max-w-36 text-right sm:block">
            <p className="truncate text-sm font-bold text-slate-900">{userName}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{(role || "MEMBRE").replaceAll("_", " ")}</p>
          </div>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
