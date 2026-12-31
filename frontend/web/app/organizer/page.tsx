import Link from "next/link";
import { CalendarDays, ScanLine, Ticket, Wallet } from "lucide-react";
import { requirePageRole } from "@/lib/auth-guard";
import { getOrganizerSummary } from "@/src/lib/reports/organizer-summary";
import { redirect } from "next/navigation";
import { SalesActivityChart } from "./sales-activity-chart";

function formatCurrency(amount: number | bigint, currency: string) {
  const formattedAmount = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 0,
    useGrouping: true,
  }).format(amount);

  // XOF is displayed with the familiar FCFA label instead of Intl's
  // narrow currency glyph sequence, which can wrap awkwardly in KPI cards.
  if (currency.toUpperCase() === "XOF") return `${formattedAmount} FCFA`;

  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${formattedAmount} ${currency}`;
  }
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar",
  }).format(date);
}

const statusLabels: Record<string, string> = {
  DRAFT: "Brouillon", PENDING_REVIEW: "En examen", PUBLISHED: "Publié",
  REJECTED: "Refusé", CANCELLED: "Annulé", COMPLETED: "Terminé",
};
const statusStyles: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  PENDING_REVIEW: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  PUBLISHED: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-800 ring-1 ring-rose-200",
  CANCELLED: "bg-slate-100 text-slate-600",
  COMPLETED: "bg-violet-50 text-violet-800 ring-1 ring-violet-200",
};

export default async function Organizer() {
  const user = await requirePageRole(["ORGANIZER", "SCANNER", "ADMIN"]);
  if (user.role === "SCANNER") redirect("/organizer/check-in");
  if (user.role === "ADMIN") redirect("/admin");
  const summary = await getOrganizerSummary(user);
  const { events } = summary;

  const paidAmount = summary.revenue.length
    ? summary.revenue.map((item) => formatCurrency(item.total ?? BigInt(0), item.currency)).join(" · ")
    : "0 FCFA";

  const stats = [
    { label: "Billets vendus", value: summary.stats.soldTicketCount.toLocaleString("fr-FR"), detail: "Billets confirmés", icon: Ticket, tone: "violet" },
    { label: "Ventes encaissées", value: paidAmount, detail: "Paiements confirmés", icon: Wallet, tone: "orange" },
    { label: "Événements à venir", value: summary.stats.upcomingEventCount.toLocaleString("fr-FR"), detail: "Programmation active", icon: CalendarDays, tone: "lime" },
    { label: "Taux de contrôle", value: `${summary.stats.scanRate} %`, detail: "Billets déjà scannés", icon: ScanLine, tone: "blue" },
  ];

  const shortcuts = [
    { href: "/organizer/cash-sales", number: "01", title: "Ventes sur place", description: "Enregistrer les ventes en espèces.", accent: "bg-orange-100 text-orange-700" },
    { href: "/organizer/check-in", number: "02", title: "Contrôle des entrées", description: "Scanner et valider les billets.", accent: "bg-violet-100 text-violet-700" },
    { href: "/organizer/agents", number: "03", title: "Équipe & agents", description: "Organiser les équipes terrain.", accent: "bg-sky-100 text-sky-700" },
    { href: "/organizer/customers", number: "04", title: "Base clients", description: "Retrouver vos acheteurs.", accent: "bg-emerald-100 text-emerald-700" },
  ];

  return (
    <main className="min-h-screen bg-[#f7f7fb]">
      <div className="mx-auto max-w-7xl px-5 py-9 sm:px-8 sm:py-12">
        <section className="relative overflow-hidden rounded-[2rem] bg-[#111326] px-7 py-8 text-white shadow-xl shadow-slate-900/10 sm:px-10 sm:py-10">
          <div aria-hidden="true" className="absolute -right-16 -top-28 h-80 w-80 rounded-full border-[48px] border-violet-500/15" />
          <div aria-hidden="true" className="absolute bottom-0 right-1/3 h-1.5 w-32 rounded-full bg-[#d9f36a]" />
          <div className="relative flex flex-col justify-between gap-7 md:flex-row md:items-end">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[.24em] text-[#d9f36a]">Espace organisateur · RO TICKETS</p>
              <h1 className="mt-4 text-4xl font-black tracking-[-.06em] sm:text-5xl">Votre activité.<br /><span className="text-violet-300">En un seul regard.</span></h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-white/55">Retrouvez les chiffres de vos événements, suivez vos ventes et pilotez vos opérations depuis votre espace.</p>
            </div>
            <Link href="/organizer/events/new" className="inline-flex w-fit shrink-0 items-center gap-3 rounded-full bg-[#d9f36a] px-6 py-4 text-sm font-black text-[#111326] transition hover:-translate-y-1 hover:bg-white">
              + Créer un événement <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </section>

        <section aria-label="Indicateurs de performance" className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <article key={stat.label} className="rounded-[1.5rem] border border-slate-200/80 bg-white p-5 shadow-sm shadow-slate-900/[.02] sm:p-6">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-500">{stat.label}</p>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${stat.tone === "violet" ? "bg-violet-100 text-violet-700" : stat.tone === "orange" ? "bg-orange-100 text-orange-700" : stat.tone === "lime" ? "bg-lime-100 text-lime-800" : "bg-sky-100 text-sky-700"}`}><stat.icon size={18} strokeWidth={2.1} aria-hidden="true" /></span>
              </div>
              <p className={`mt-5 text-[clamp(1.5rem,2.5vw,2.1rem)] font-black leading-tight tracking-[-.055em] text-[#111326] ${stat.label === "Ventes encaissées" ? "whitespace-nowrap text-[clamp(1.15rem,2vw,1.8rem)] tracking-[-.045em]" : "break-words"}`}>{stat.value}</p>
              <p className="mt-3 text-[11px] font-medium text-slate-400">{stat.detail}</p>
            </article>
          ))}
        </section>

        <SalesActivityChart data={summary.dailySales} />

        <section className="mt-10">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-violet-700">Vos outils</p><h2 className="mt-2 text-2xl font-black tracking-[-.045em] text-[#111326]">Pilotez vos opérations.</h2></div>
            <span className="text-xs font-medium text-slate-400">Accès rapide aux tâches courantes</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {shortcuts.map((item) => (
              <Link key={item.href} href={item.href} className="group rounded-[1.4rem] border border-slate-200/80 bg-white p-5 transition hover:-translate-y-1 hover:border-violet-200 hover:shadow-lg hover:shadow-violet-950/5">
                <div className="flex items-center justify-between">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-xs font-black ${item.accent}`}>{item.number}</span>
                  <span className="text-lg text-slate-300 transition group-hover:translate-x-1 group-hover:text-violet-700">↗</span>
                </div>
                <h3 className="mt-5 text-base font-black text-[#111326]">{item.title}</h3>
                <p className="mt-1 text-xs leading-5 text-slate-500">{item.description}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-10 overflow-hidden rounded-[1.7rem] border border-slate-200/80 bg-white shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-100 px-6 py-6 sm:px-8">
            <div><p className="text-[10px] font-black uppercase tracking-[.2em] text-violet-700">Programmation</p><h2 className="mt-2 text-2xl font-black tracking-[-.045em] text-[#111326]">Vos événements</h2><p className="mt-1 text-xs text-slate-500">Les 8 événements créés le plus récemment.</p></div>
            <Link href="/organizer/events/new" className="rounded-full border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:border-violet-300 hover:text-violet-700">+ Ajouter un événement</Link>
          </div>

          {events.length === 0 ? (
            <div className="px-6 py-16 text-center sm:px-8">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-2xl text-violet-700">✦</div>
              <h3 className="mt-5 text-lg font-black text-[#111326]">Votre première expérience commence ici.</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">Créez votre premier événement pour configurer vos tarifs, ouvrir les ventes et suivre les réservations.</p>
              <Link href="/organizer/events/new" className="mt-6 inline-flex rounded-full bg-violet-700 px-6 py-3 text-sm font-bold text-white transition hover:bg-violet-800">Créer mon premier événement ↗</Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-[#fafaff] text-[10px] font-black uppercase tracking-[.15em] text-slate-400">
                  <tr><th className="px-6 py-4 sm:px-8">Événement</th><th className="px-6 py-4">Date</th><th className="px-6 py-4">Billets disponibles</th><th className="px-6 py-4 sm:px-8">Statut</th></tr>
                </thead>
                <tbody>
                  {events.map((event) => {
                    const remaining = event.ticketTypes.reduce((total, ticketType) => total + Math.max(ticketType.quantity - ticketType.sold, 0), 0);
                    return (
                      <tr key={event.id} className="border-t border-slate-100 transition hover:bg-[#fafaff]">
                        <td className="px-6 py-5 sm:px-8"><p className="font-bold text-[#111326]">{event.title}</p><p className="mt-1 text-xs text-slate-400">{event.venue}, {event.city}</p></td>
                        <td className="px-6 py-5 text-xs text-slate-600">{formatDate(event.startsAt)}</td>
                        <td className="px-6 py-5"><span className="font-bold text-[#111326]">{remaining.toLocaleString("fr-FR")}</span><span className="ml-1 text-xs text-slate-400">restants</span></td>
                        <td className="px-6 py-5 sm:px-8"><span className={`inline-flex rounded-full px-3 py-1.5 text-[10px] font-black ${statusStyles[event.status] ?? statusStyles.DRAFT}`}>{statusLabels[event.status] ?? event.status}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {user.role === "ADMIN" && (
          <section className="mt-10 rounded-[1.6rem] border border-slate-200 bg-white p-6 sm:p-8">
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-orange-600">Administration</p>
            <h2 className="mt-2 text-xl font-black text-[#111326]">Centre de supervision</h2>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/admin/review" className="rounded-full bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-violet-100 hover:text-violet-800">Validation des événements ↗</Link>
              <Link href="/admin/orders" className="rounded-full bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-violet-100 hover:text-violet-800">Commandes ↗</Link>
              <Link href="/admin/users" className="rounded-full bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-violet-100 hover:text-violet-800">Utilisateurs & rôles ↗</Link>
              <Link href="/admin/fees" className="rounded-full bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-violet-100 hover:text-violet-800">Finances ↗</Link>
              <Link href="/admin/reconciliation" className="rounded-full bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-violet-100 hover:text-violet-800">Réconciliation ↗</Link>
            </div>
          </section>
        )}

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-[11px] text-slate-400">
          <span>RO TICKETS · Espace organisateur</span>
          <span>Données issues de vos événements et ventes confirmées.</span>
        </footer>
      </div>
    </main>
  );
}
