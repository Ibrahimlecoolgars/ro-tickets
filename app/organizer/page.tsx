import { SignOutButton } from "@/app/organizer/sign-out-button";
import { requirePageRole } from "@/lib/auth-guard";
import { getOrganizerSummary } from "@/src/lib/reports/organizer-summary";
import { redirect } from "next/navigation";

function formatCurrency(amount: number | bigint, currency: string) {
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${amount.toLocaleString("fr-FR")} ${currency}`;
  }
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Dakar",
  }).format(date);
}

const statusLabels: Record<string, string> = {
  DRAFT: "Brouillon",
  PENDING_REVIEW: "En examen",
  PUBLISHED: "Publié",
  REJECTED: "Refusé",
  CANCELLED: "Annulé",
  COMPLETED: "Terminé",
};

const statusColors: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  PENDING_REVIEW: "bg-amber-100 text-amber-800",
  PUBLISHED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-100 text-slate-700",
  COMPLETED: "bg-violet-100 text-violet-800",
};

export default async function Organizer() {
  const user = await requirePageRole(["ORGANIZER", "SCANNER", "ADMIN"]);
  if (user.role === "SCANNER") redirect("/organizer/check-in");
  const summary = await getOrganizerSummary(user);
  const { events } = summary;

  const paidAmount = summary.revenue.length
    ? summary.revenue
        .map((item) => formatCurrency(item.total ?? BigInt(0), item.currency))
        .join(" · ")
    : "0 FCFA";
  const stats = [
    { label: "Billets vendus", value: summary.stats.soldTicketCount.toLocaleString("fr-FR"), color: "bg-violet-100 text-violet-700" },
    { label: "Ventes de billets payées", value: paidAmount, color: "bg-orange-100 text-orange-700" },
    { label: "Événements à venir", value: summary.stats.upcomingEventCount.toLocaleString("fr-FR"), color: "bg-emerald-100 text-emerald-700" },
    { label: "Taux de contrôle", value: `${summary.stats.scanRate} %`, color: "bg-sky-100 text-sky-700" },
  ];

  return (
    <main className="min-h-screen bg-[#f7f7fb]">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <a href="/" className="text-xl font-black">
            <span className="text-violet-600">RO</span> TICKETS.
          </a>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-slate-500 sm:inline">Bonjour, {user.name}</span>
            <SignOutButton />
            <div className="grid h-9 w-9 place-items-center rounded-full bg-violet-100 font-black text-violet-700">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-black tracking-[.2em] text-violet-600">VOTRE ACTIVITÉ</p>
            <h1 className="mt-2 text-4xl font-black">Tableau de bord</h1>
            <p className="mt-2 text-slate-500">Données de vos événements et ventes confirmées.</p>
          </div>
          <a href="/organizer/events/new" className="rounded-full bg-violet-600 px-5 py-3 text-sm font-bold text-white">
            ＋ Créer un événement
          </a>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm">
              <p className="text-sm text-slate-500">{stat.label}</p>
              <p className="mt-3 break-words text-2xl font-black">{stat.value}</p>
              <span className={`mt-4 inline-block rounded-full px-3 py-1 text-xs font-bold ${stat.color}`}>
                Mis à jour depuis PostgreSQL
              </span>
            </div>
          ))}
        </div>

        <section className="mt-8 overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm">
          <div className="border-b p-6">
            <h2 className="text-xl font-black">Vos événements</h2>
            <p className="mt-1 text-sm text-slate-500">Les 8 événements créés le plus récemment.</p>
          </div>

          {events.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <h3 className="text-lg font-bold">Aucun événement pour le moment</h3>
              <p className="mt-2 text-sm text-slate-500">Crée ton premier événement pour commencer.</p>
              <a href="/organizer/events/new" className="mt-5 inline-flex rounded-full bg-violet-600 px-5 py-3 text-sm font-bold text-white">
                Créer un événement
              </a>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Événement</th>
                    <th className="px-6 py-4 font-semibold">Date</th>
                    <th className="px-6 py-4 font-semibold">Billets restants</th>
                    <th className="px-6 py-4 font-semibold">Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => {
                    const remaining = event.ticketTypes.reduce(
                      (total, ticketType) => total + Math.max(ticketType.quantity - ticketType.sold, 0),
                      0
                    );
                    return (
                      <tr key={event.id} className="border-t">
                        <td className="px-6 py-5">
                          <p className="font-bold">{event.title}</p>
                          <p className="mt-1 text-xs text-slate-500">{event.venue}, {event.city}</p>
                        </td>
                        <td className="px-6 py-5 text-slate-600">{formatDate(event.startsAt)}</td>
                        <td className="px-6 py-5">{remaining.toLocaleString("fr-FR")}</td>
                        <td className="px-6 py-5">
                          <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusColors[event.status] ?? statusColors.DRAFT}`}>
                            {statusLabels[event.status] ?? event.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/organizer/cash-sales" className="rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
            Enregistrer une vente espèces →
          </a>
          <a href="/organizer/check-in" className="rounded-xl border border-emerald-200 bg-white px-4 py-3 text-sm font-semibold text-emerald-700 hover:bg-emerald-50">
            Contrôler des billets →
          </a>
          <a href="/organizer/agents" className="rounded-xl border border-violet-200 bg-white px-4 py-3 text-sm font-semibold text-violet-700 hover:bg-violet-50">
            Gérer les agents →
          </a>
          <a href="/organizer/customers" className="rounded-xl border border-violet-200 bg-white px-4 py-3 text-sm font-semibold text-violet-700 hover:bg-violet-50">
            Ouvrir la base clients →
          </a>
          <a href="/organizer/events/new" className="rounded-xl border border-violet-200 bg-white px-4 py-3 text-sm font-semibold text-violet-700 hover:bg-violet-50">
            Créer un événement →
          </a>
          {user.role === "ADMIN" && (
            <>
              <a href="/admin/review" className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Administration · Validation →
              </a>
              <a href="/admin/orders" className="rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-semibold text-red-700 hover:bg-red-50">
                Administration · Commandes en attente →
              </a>
              <a href="/admin/users" className="rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-semibold text-red-700 hover:bg-red-50">
                Administration · Utilisateurs et rôles →
              </a>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

