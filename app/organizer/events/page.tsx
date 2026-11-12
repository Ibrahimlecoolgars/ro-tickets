import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { ScrollDownButton } from "@/components/navigation/scroll-down-button";

export const dynamic = "force-dynamic";

const statusLabels: Record<string, string> = {
  DRAFT: "Brouillon",
  PENDING_REVIEW: "En attente de validation",
  PUBLISHED: "Publié",
  REJECTED: "Refusé",
  CANCELLED: "Annulé",
  COMPLETED: "Terminé",
};

const statusStyles: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700",
  PENDING_REVIEW: "bg-amber-100 text-amber-800",
  PUBLISHED: "bg-emerald-100 text-emerald-800",
  REJECTED: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-100 text-slate-700",
  COMPLETED: "bg-violet-100 text-violet-800",
};

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Dakar",
  }).format(date);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("fr-FR").format(value);
}

function formatMoney(value: number, currency: string) {
  try {
    return new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return formatNumber(value) + " " + currency;
  }
}

export default async function OrganizerEventsPage() {
  const user = await requirePageRole(["ORGANIZER", "ADMIN"]);

  const events = await prisma.event.findMany({
    where: user.role === "ADMIN" ? {} : { organizerId: user.id },
    include: {
      ticketTypes: {
        select: {
          quantity: true,
          sold: true,
          price: true,
          orderItems: {
            where: { order: { is: { status: "PAID" } } },
            select: { quantity: true, unitPrice: true },
          },
        },
      },
    },
    orderBy: [{ startsAt: "desc" }, { createdAt: "desc" }],
  });

  const totals = events.reduce(
    (acc, event) => {
      acc.sold += event.ticketTypes.reduce((sum, tier) => sum + tier.sold, 0);
      acc.published += event.status === "PUBLISHED" ? 1 : 0;
      acc.pending += event.status === "PENDING_REVIEW" ? 1 : 0;
      return acc;
    },
    { sold: 0, published: 0, pending: 0 }
  );

  return (
    <main className="min-h-screen bg-[#f7f7fb]">
      <ScrollDownButton />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-black tracking-[.2em] text-violet-600">ESPACE ORGANISATEUR</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Vos événements</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Retrouvez vos événements, leur statut de validation et l’état de votre billetterie.
            </p>
          </div>
          <Link href="/organizer/events/new" className="inline-flex items-center justify-center rounded-full bg-violet-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-violet-700">
            <span aria-hidden="true" className="mr-2 text-lg leading-none">+</span>
            Créer un événement
          </Link>
        </div>

        <section aria-label="Résumé des événements" className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Total événements", value: formatNumber(events.length) },
            { label: "Publiés", value: formatNumber(totals.published) },
            { label: "En attente", value: formatNumber(totals.pending) },
            { label: "Billets vendus", value: formatNumber(totals.sold) },
            {
              label: "Chiffre d'affaires encaissé",
              value: Array.from(
                events.reduce((amounts, event) => {
                  const revenue = event.ticketTypes.reduce(
                    (sum, tier) =>
                      sum + tier.orderItems.reduce(
                        (tierSum, item) => tierSum + item.quantity * item.unitPrice,
                        0
                      ),
                    0
                  );
                  amounts.set(event.currency, (amounts.get(event.currency) ?? 0) + revenue);
                  return amounts;
                }, new Map<string, number>())
              ).map(([currency, amount]) => formatMoney(amount, currency)).join(" · ") || "0 FCFA",
            },
          ].map((item) => (
            <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-500">{item.label}</p>
              <p className="mt-2 break-words text-2xl font-black tabular-nums text-slate-950">{item.value}</p>
            </div>
          ))}
        </section>

        <section className="mt-8 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5">
            <div>
              <h2 className="text-lg font-black text-slate-950">Tous les événements</h2>
              <p className="mt-1 text-sm text-slate-500">
                {events.length === 1 ? "1 événement enregistré" : formatNumber(events.length) + " événements enregistrés"}
              </p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Données en direct</span>
          </div>

          {events.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-50 text-2xl text-violet-700">▦</div>
              <h3 className="mt-5 text-lg font-black text-slate-950">Aucun événement pour le moment</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                Vos événements apparaîtront ici dès leur enregistrement. Créez votre premier événement pour commencer.
              </p>
              <Link href="/organizer/events/new" className="mt-6 inline-flex rounded-full bg-violet-600 px-5 py-3 text-sm font-bold text-white hover:bg-violet-700">
                Créer mon premier événement
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {events.map((event) => {
                const sold = event.ticketTypes.reduce((sum, tier) => sum + tier.sold, 0);
                const revenue = event.ticketTypes.reduce(
                  (sum, tier) =>
                    sum + tier.orderItems.reduce(
                      (tierSum, item) => tierSum + item.quantity * item.unitPrice,
                      0
                    ),
                  0
                );
                const capacity = event.ticketTypes.reduce((sum, tier) => sum + tier.quantity, 0);
                const remaining = Math.max(capacity - sold, 0);
                const progress = capacity > 0 ? Math.min(100, Math.round((sold / capacity) * 100)) : 0;

                return (
                  <Link href={"/organizer/events/" + event.id} key={event.id} className="group relative z-0 grid gap-4 px-5 py-5 transition-all duration-200 ease-out hover:z-10 hover:-translate-y-0.5 hover:scale-[1.002] hover:rounded-2xl hover:bg-white hover:shadow-[0_10px_30px_rgba(124,58,237,0.16)] hover:ring-1 hover:ring-violet-200 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-600 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
                    <div className="flex min-w-0 gap-4">
                      <div className="hidden h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:block">
                        {event.coverImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={event.coverImage} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xl font-black text-violet-300">RO</div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-base font-black text-slate-950 transition-colors group-hover:text-violet-800">{event.title}</h3>
                          <span className={"rounded-full px-2.5 py-1 text-[11px] font-bold " + (statusStyles[event.status] ?? statusStyles.DRAFT)}>
                            {statusLabels[event.status] ?? event.status}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm text-slate-500">{event.venue} · {event.city}</p>
                        <p className="mt-1 text-xs text-slate-500">{formatDate(event.startsAt)}</p>
                        <div className="mt-3 max-w-xl">
                          <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                            <span>{formatNumber(sold)} billets vendus</span>
                            <span>{formatNumber(remaining)} restants / {formatNumber(capacity)}</span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-violet-600" style={{ width: progress + "%" }} />
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-start gap-1 sm:items-end sm:justify-center">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Montant encaissé</span>
                      <span className="text-lg font-black tabular-nums text-slate-950">{formatMoney(revenue, event.currency)}</span>
                      {event.status === "REJECTED" && event.rejectionReason ? (
                        <span title={event.rejectionReason} className="max-w-40 truncate text-xs text-red-700">
                          Motif : {event.rejectionReason}
                        </span>
                      ) : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
