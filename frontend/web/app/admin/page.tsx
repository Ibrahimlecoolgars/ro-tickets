import Link from "next/link";
import { CalendarDays, ClipboardCheck, Ticket, Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";

function money(amount: bigint | number, currency: string) {
  const value = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Number(amount));
  return currency.toUpperCase() === "XOF" ? `${value} FCFA` : `${value} ${currency}`;
}

function dateLabel(value: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar",
  }).format(value);
}

const statusLabel: Record<string, string> = {
  DRAFT: "Brouillon",
  PENDING_REVIEW: "À valider",
  PUBLISHED: "Publié",
  REJECTED: "Refusé",
  CANCELLED: "Annulé",
  COMPLETED: "Terminé",
};

export default async function AdminDashboardPage() {
  const user = await requirePageRole(["ADMIN"], "/organizer");
  const now = new Date();
  const [account, grants, pendingEvents, publishedEvents, totalEvents, totalUsers, paidOrders, pendingOrders, validTickets, revenue, recentEvents, recentOrders] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { isSuperAdmin: true } }),
    prisma.adminPermission.findMany({ where: { userId: user.id, revokedAt: null }, select: { permission: true } }),
    prisma.event.count({ where: { status: "PENDING_REVIEW" } }),
    prisma.event.count({ where: { status: "PUBLISHED", startsAt: { gte: now } } }),
    prisma.event.count(),
    prisma.user.count(),
    prisma.order.count({ where: { status: "PAID" } }),
    prisma.order.count({ where: { status: "PENDING", expiresAt: { gt: now } } }),
    prisma.ticket.count({ where: { status: { in: ["VALID", "USED"] } } }),
    prisma.$queryRaw<Array<{ currency: string; total: bigint | null }>>`
      SELECT "currency", SUM("total") AS total
      FROM "Order"
      WHERE "status" = 'PAID'
      GROUP BY "currency"
      ORDER BY "currency"
    `,
    prisma.event.findMany({
      select: { id: true, title: true, city: true, startsAt: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
    prisma.order.findMany({
      select: { id: true, reference: true, total: true, currency: true, status: true, createdAt: true, customer: { select: { fullName: true, phoneE164: true } } },
      orderBy: { createdAt: "desc" },
      take: 6,
    }),
  ]);

  const granted = new Set(grants.map((grant) => grant.permission));
  const can = (permission: string) => Boolean(account?.isSuperAdmin || granted.has(permission as never));
  const metrics = [
    { label: "Événements publiés à venir", value: publishedEvents.toLocaleString("fr-FR"), note: `${totalEvents.toLocaleString("fr-FR")} au total`, icon: CalendarDays },
    { label: "À valider", value: pendingEvents.toLocaleString("fr-FR"), note: "Décisions de publication", icon: ClipboardCheck },
    { label: "Commandes payées", value: paidOrders.toLocaleString("fr-FR"), note: `${pendingOrders.toLocaleString("fr-FR")} en attente`, icon: Ticket },
    { label: "Billets émis", value: validTickets.toLocaleString("fr-FR"), note: "Billets valides ou utilisés", icon: Users },
  ];
  const links = [
    { href: "/admin/review", title: "Valider les événements", detail: pendingEvents ? `${pendingEvents} demande(s) à examiner` : "Aucune demande en attente" },
    { href: "/admin/orders", title: "Suivre les commandes", detail: "Commandes en attente et paiements au guichet" },
    ...(can("USERS_MANAGE") ? [{ href: "/admin/people", title: "Gérer les personnes", detail: `${totalUsers.toLocaleString("fr-FR")} comptes enregistrés` }] : []),
    ...(can("FINANCE_VIEW") ? [{ href: "/admin/fees", title: "Commissions", detail: "Paramètres de commission par devise" }] : []),
    ...(can("SUPPORT_MANAGE") ? [{ href: "/admin/reconciliation", title: "Réconciliation", detail: "Suivi des paiements et incidents" }] : []),
  ];

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-4 py-7 text-slate-900 sm:px-8 sm:py-9">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-violet-700">RO TICKETS · SUPERVISION</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Tableau de bord</h1>
            <p className="mt-2 text-sm text-slate-500">La situation de la plateforme, en un seul regard.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-right">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Connecté en tant que</p>
            <p className="mt-1 text-sm font-bold">{account?.isSuperAdmin ? "Super administrateur" : "Administrateur"}</p>
          </div>
        </header>

        <section aria-label="Indicateurs principaux" className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => (
            <article key={metric.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold text-slate-500">{metric.label}</p><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-700"><metric.icon size={17} strokeWidth={2.1} aria-hidden="true" /></span></div>
              <p className="mt-4 text-3xl font-black tracking-tight text-slate-950">{metric.value}</p>
              <p className="mt-2 text-xs text-slate-400">{metric.note}</p>
            </article>
          ))}
        </section>

        <section className="mt-5 grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
          <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div><h2 className="text-lg font-black">Encaissements confirmés</h2><p className="mt-1 text-xs text-slate-500">Total des commandes au statut payé</p></div>
              <span className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">Paiements validés</span>
            </div>
            {revenue.length ? <div className="mt-5 flex flex-wrap gap-3">{revenue.map((item) => <div key={item.currency} className="min-w-40 rounded-xl bg-slate-50 px-4 py-4"><p className="text-xs font-semibold text-slate-500">{item.currency}</p><p className="mt-2 text-xl font-black">{money(item.total ?? 0, item.currency)}</p></div>)}</div> : <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Aucun encaissement confirmé pour le moment.</p>}
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-lg font-black">Accès rapides</h2>
            <div className="mt-3 divide-y divide-slate-100">
              {links.map((item) => <Link key={item.href} href={item.href} className="flex items-center justify-between gap-4 py-3 transition hover:text-violet-700"><span><span className="block text-sm font-bold">{item.title}</span><span className="mt-1 block text-xs text-slate-400">{item.detail}</span></span><span aria-hidden="true" className="text-lg text-slate-300">↗</span></Link>)}
            </div>
          </article>
        </section>

        <section className="mt-5 grid gap-4 lg:grid-cols-2">
          <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="font-black">Événements récents</h2><Link href="/admin/review" className="text-xs font-bold text-violet-700">Tout voir ↗</Link></div>
            <div className="divide-y divide-slate-100">
              {recentEvents.map((event) => <div key={event.id} className="flex items-center justify-between gap-3 px-5 py-4"><div className="min-w-0"><p className="truncate text-sm font-bold">{event.title}</p><p className="mt-1 text-xs text-slate-400">{event.city} · {dateLabel(event.startsAt)}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${event.status === "PUBLISHED" ? "bg-emerald-50 text-emerald-700" : event.status === "PENDING_REVIEW" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-600"}`}>{statusLabel[event.status] ?? event.status}</span></div>)}
              {!recentEvents.length && <p className="px-5 py-8 text-sm text-slate-500">Aucun événement enregistré.</p>}
            </div>
          </article>
          <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="font-black">Commandes récentes</h2><Link href="/admin/orders" className="text-xs font-bold text-violet-700">Tout voir ↗</Link></div>
            <div className="divide-y divide-slate-100">
              {recentOrders.map((order) => <div key={order.id} className="flex items-center justify-between gap-3 px-5 py-4"><div className="min-w-0"><p className="truncate text-sm font-bold">{order.customer?.fullName || order.customer?.phoneE164 || order.reference}</p><p className="mt-1 text-xs text-slate-400">{order.reference} · {dateLabel(order.createdAt)}</p></div><div className="shrink-0 text-right"><p className="text-sm font-black">{money(order.total, order.currency)}</p><p className={`mt-1 text-[10px] font-bold ${order.status === "PAID" ? "text-emerald-700" : "text-amber-700"}`}>{order.status === "PAID" ? "Payée" : order.status === "PENDING" ? "En attente" : order.status}</p></div></div>)}
              {!recentOrders.length && <p className="px-5 py-8 text-sm text-slate-500">Aucune commande enregistrée.</p>}
            </div>
          </article>
        </section>

        <p className="mt-6 text-xs text-slate-400">Les indicateurs sont calculés à partir des données enregistrées. Les encaissements correspondent uniquement aux commandes confirmées comme payées.</p>
      </div>
    </main>
  );
}
