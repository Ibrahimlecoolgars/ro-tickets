import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, CalendarDays, ScanLine, Users, Wallet } from "lucide-react";
import { requirePageRole } from "@/lib/auth-guard";
import { getOrganizerSummary } from "@/src/lib/reports/organizer-summary";
import { SalesActivityChart } from "./sales-activity-chart";
import {
  Badge, ButtonLink, Card, EmptyState, PageHeader, Progress, StatCard,
} from "@/components/ui/ro-ui";

function formatCurrency(amount: number | bigint, currency: string) {
  const formattedAmount = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 0,
    useGrouping: true,
  }).format(amount);

  if (currency.toUpperCase() === "XOF") return \`${formattedAmount} FCFA\`;

  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return \`${formattedAmount} ${currency}\`;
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

function statusTone(status: string): "neutral" | "warning" | "success" | "danger" | "violet" {
  if (status === "PUBLISHED") return "success";
  if (status === "PENDING_REVIEW") return "warning";
  if (status === "REJECTED") return "danger";
  if (status === "COMPLETED") return "violet";
  return "neutral";
}

export default async function Organizer() {
  const user = await requirePageRole(["ORGANIZER", "SCANNER", "ADMIN"]);
  if (user.role === "SCANNER") redirect("/organizer/check-in");
  const summary = await getOrganizerSummary(user);
  const { events } = summary;

  const paidAmount = summary.revenue.length
    ? summary.revenue.map((item) => formatCurrency(item.total ?? BigInt(0), item.currency)).join(" · ")
    : "0 FCFA";

  const stats = [
    { label: "Billets vendus", value: summary.stats.soldTicketCount.toLocaleString("fr-FR"), detail: "Billets confirmés", icon: "01", accent: "violet" as const },
    { label: "Ventes encaissées", value: paidAmount, detail: "Paiements confirmés", icon: "02", accent: "coral" as const },
    { label: "Événements à venir", value: summary.stats.upcomingEventCount.toLocaleString("fr-FR"), detail: "Programmation active", icon: "03", accent: "lime" as const },
    { label: "Taux de contrôle", value: \`${summary.stats.scanRate} %\`, detail: "Billets déjà scannés", icon: "04", accent: "blue" as const },
  ];

  const shortcuts = [
    { href: "/organizer/cash-sales", title: "Ventes sur place", description: "Enregistrer les ventes en espèces.", icon: Wallet, tone: "coral" },
    { href: "/organizer/check-in", title: "Contrôle des entrées", description: "Scanner et valider les billets.", icon: ScanLine, tone: "violet" },
    { href: "/organizer/agents", title: "Équipe & agents", description: "Organiser les équipes terrain.", icon: Users, tone: "blue" },
    { href: "/organizer/customers", title: "Base clients", description: "Retrouver vos acheteurs.", icon: Users, tone: "lime" },
  ];

  return (
    <main className="rt-page">
      <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        <section className="relative isolate overflow-hidden rounded-[1.8rem] bg-[#17152b] px-6 py-8 text-white shadow-[0_22px_55px_rgba(23,21,43,.16)] sm:px-9 sm:py-10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 -z-10 h-80 w-80 rounded-full border-[48px] border-violet-500/20" />
          <div aria-hidden="true" className="pointer-events-none absolute bottom-0 right-1/3 h-1.5 w-36 rounded-full bg-[#d9f36a]" />
          <div className="relative flex flex-col justify-between gap-7 md:flex-row md:items-end">
            <div>
              <Badge tone="lime" className="border-0 bg-white/10 text-[#d9f36a]">Espace organisateur</Badge>
              <h1 className="mt-5 text-4xl font-black tracking-[-.065em] sm:text-5xl">Votre activité.<br /><span className="text-violet-300">En un seul regard.</span></h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-white/60">Retrouvez les chiffres de vos événements, suivez vos ventes et pilotez vos opérations depuis votre espace.</p>
            </div>
            <ButtonLink href="/organizer/events/new" variant="lime" size="lg" className="w-fit shrink-0 rounded-full">
              + Créer un événement <ArrowUpRight size={16} aria-hidden="true" />
            </ButtonLink>
          </div>
        </section>

        <section aria-label="Indicateurs de performance" className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <StatCard key={stat.label} label={stat.label} value={stat.value} detail={stat.detail} icon={stat.icon} accent={stat.accent} />
          ))}
        </section>

        <section className="mt-6">
          <SalesActivityChart data={summary.dailySales} />
        </section>

        <section className="mt-10">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="rt-kicker">Vos outils</p>
              <h2 className="mt-2 text-2xl font-black tracking-[-.045em] text-[#111326]">Pilotez vos opérations.</h2>
            </div>
            <span className="text-xs font-medium text-slate-400">Accès rapide aux tâches courantes</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {shortcuts.map((item) => {
              const Icon = item.icon;
              const tone = item.tone === "coral" ? "bg-orange-50 text-orange-700" : item.tone === "violet" ? "bg-violet-50 text-violet-700" : item.tone === "blue" ? "bg-sky-50 text-sky-700" : "bg-lime-100 text-lime-900";
              return (
                <Link key={item.href} href={item.href} className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_8px_28px_rgba(17,19,38,.035)] transition duration-200 hover:-translate-y-1 hover:border-violet-200 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-100">
                  <div className="flex items-center justify-between">
                    <span className={\`flex h-11 w-11 items-center justify-center rounded-xl ${tone}\`}><Icon size={19} aria-hidden="true" /></span>
                    <ArrowUpRight size={17} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-violet-700" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-base font-black text-[#111326]">{item.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{item.description}</p>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="rt-kicker">Programmation</p>
              <h2 className="mt-2 text-2xl font-black tracking-[-.045em] text-[#111326]">Vos événements</h2>
              <p className="mt-1 text-xs text-slate-500">Les 8 événements créés le plus récemment.</p>
            </div>
            <ButtonLink href="/organizer/events" variant="outline" size="sm">Voir tous les événements</ButtonLink>
          </div>

          <Card className="overflow-hidden">
            {events.length === 0 ? (
              <EmptyState
                title="Votre première expérience commence ici."
                description="Créez votre premier événement pour configurer vos tarifs, ouvrir les ventes et suivre les réservations."
                action={<ButtonLink href="/organizer/events/new">Créer mon premier événement <ArrowUpRight size={15} /></ButtonLink>}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="bg-[#fafaff] text-[10px] font-black uppercase tracking-[.15em] text-slate-400">
                    <tr>
                      <th className="px-6 py-4 sm:px-8">Événement</th>
                      <th className="px-6 py-4">Date</th>
                      <th className="px-6 py-4">Billets disponibles</th>
                      <th className="px-6 py-4 sm:px-8">Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((event) => {
                      const capacity = event.ticketTypes.reduce((total, ticketType) => total + ticketType.quantity, 0);
                      const sold = event.ticketTypes.reduce((total, ticketType) => total + ticketType.sold, 0);
                      const remaining = event.ticketTypes.reduce((total, ticketType) => total + Math.max(ticketType.quantity - ticketType.sold, 0), 0);
                      const progress = capacity > 0 ? Math.min(100, Math.round((sold / capacity) * 100)) : 0;
                      return (
                        <tr key={event.id} className="border-t border-slate-100 transition hover:bg-[#fafaff]">
                          <td className="px-6 py-5 sm:px-8">
                            <p className="font-bold text-[#111326]">{event.title}</p>
                            <p className="mt-1 text-xs text-slate-400">{event.venue}, {event.city}</p>
                          </td>
                          <td className="px-6 py-5 text-xs text-slate-600">{formatDate(event.startsAt)}</td>
                          <td className="px-6 py-5">
                            <p className="font-bold tabular-nums text-[#111326]">{remaining.toLocaleString("fr-FR")} restants</p>
                            <Progress value={capacity > 0 ? progress : 0} className="mt-2 max-w-36" />
                          </td>
                          <td className="px-6 py-5 sm:px-8"><Badge tone={statusTone(event.status)}>{statusLabels[event.status] ?? event.status}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </section>

        {user.role === "ADMIN" ? (
          <section className="mt-10">
            <PageHeader eyebrow="Administration" title="Centre de supervision" description="Accédez aux opérations de validation, aux commandes, aux utilisateurs et à la gestion financière." />
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { href: "/admin/review", label: "Validation des événements", icon: CalendarDays },
                { href: "/admin/orders", label: "Commandes", icon: Wallet },
                { href: "/admin/users", label: "Utilisateurs & rôles", icon: Users },
                { href: "/admin/fees", label: "Finances", icon: Wallet },
                { href: "/admin/reconciliation", label: "Réconciliation", icon: ScanLine },
              ].map((item) => {
                const Icon = item.icon;
                return <Link key={item.href} href={item.href} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm font-bold text-slate-700 transition hover:border-violet-200 hover:text-violet-800"><Icon size={17} aria-hidden="true" />{item.label}<ArrowUpRight size={15} className="ml-auto text-slate-300" /></Link>;
              })}
            </div>
          </section>
        ) : null}

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-6 text-[11px] text-slate-400">
          <span>RO TICKETS · Espace organisateur</span>
          <span>Données issues de vos événements et ventes confirmées.</span>
        </footer>
      </div>
    </main>
  );
}
