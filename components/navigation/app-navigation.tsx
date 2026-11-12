"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, CalendarDays, Users, ScanLine, Wallet, ShieldCheck, Settings, Ticket } from "lucide-react";
import { SignOutButton } from "@/app/organizer/sign-out-button";

export type NavigationItem = { label: string; href: string; description?: string };
const icons = [LayoutDashboard, CalendarDays, Users, Ticket, ScanLine, Wallet, ShieldCheck, Settings];

export function AppNavigation({ items, userName, role }: { items: NavigationItem[]; userName: string; role?: string | null }) {
  const pathname = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-6">
        <Link href="/organizer" className="shrink-0 text-lg font-black tracking-tight text-slate-950">
          <span className="text-violet-700">RO</span> TICKETS<span className="text-orange-500">.</span>
        </Link>
        <nav aria-label="Navigation principale" className="order-3 flex w-full min-w-0 items-center gap-1 overflow-x-auto pb-1 sm:order-2 sm:w-auto sm:pb-0">
          {items.map((item, index) => {
            const Icon = icons[index % icons.length];
            const active = pathname === item.href || (item.href !== "/organizer" && pathname.startsWith(item.href + "/"));
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition ${active ? "bg-violet-50 text-violet-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}>
                <Icon size={16} aria-hidden="true" />{item.label}
              </Link>
            );
          })}
        </nav>
        <div className="order-2 flex shrink-0 items-center gap-3 sm:order-3">
          <div className="hidden text-right sm:block">
            <p className="max-w-36 truncate text-sm font-bold text-slate-900">{userName}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{(role || "MEMBRE").replaceAll("_", " ")}</p>
          </div>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
