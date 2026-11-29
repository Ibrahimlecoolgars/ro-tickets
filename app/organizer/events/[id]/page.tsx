import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { calculateTicketInventory } from "@/src/lib/tickets/inventory.mjs";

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

function money(value: number, currency: string) {
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  } catch {
    return new Intl.NumberFormat("fr-FR").format(value) + " " + currency;
  }
}

function date(value: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar",
  }).format(value);
}

export default async function OrganizerEventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requirePageRole(["ORGANIZER", "ADMIN"]);
  const { id } = await params;

  const event = await prisma.event.findFirst({
    where: {
      id,
      ...(user.role === "ADMIN" ? {} : { organizerId: user.id }),
    },
    include: {
      ticketTypes: {
        orderBy: { price: "asc" },
        include: {
          tickets: { select: { status: true, checkedInAt: true } },
          orderItems: {
            where: { order: { is: { status: "PAID" } } },
            include: {
              order: {
                select: {
                  id: true,
                  reference: true,
                  status: true,
                  currency: true,
                  createdAt: true,
                  total: true,
                  payment: { select: { provider: true, verifiedAt: true } },
                },
              },
            },
          },
        },
      },
      agents: {
        where: { revokedAt: null },
        include: {
          user: { select: { id: true, fullName: true, email: true, role: true } },
        },
      },
      platformLedgerEntries: {
        orderBy: { createdAt: "desc" },
        select: { type: true, amount: true, currency: true, ticketCount: true, feePerTicket: true, createdAt: true },
      },
    },
  });

  if (!event) notFound();

  const inventoryNow = new Date();
  const reservations = await prisma.orderItem.groupBy({
    by: ["ticketTypeId"],
    where: {
      ticketTypeId: { in: event.ticketTypes.map((tier) => tier.id) },
      order: { status: "PENDING", expiresAt: { gt: inventoryNow } },
    },
    _sum: { quantity: true },
  });
  const reservedByTicketType = new Map(
    reservations.map((reservation) => [reservation.ticketTypeId, reservation._sum.quantity ?? 0])
  );
  const inventoryByTicketType = new Map(
    event.ticketTypes.map((tier) => [
      tier.id,
      calculateTicketInventory({
        quantity: tier.quantity,
        sold: tier.sold,
        reserved: reservedByTicketType.get(tier.id) ?? 0,
        salesStart: tier.salesStart,
        salesEnd: tier.salesEnd,
        now: inventoryNow,
      }),
    ])
  );

  const sold = event.ticketTypes.reduce((sum, tier) => sum + tier.sold, 0);
  const capacity = event.ticketTypes.reduce((sum, tier) => sum + tier.quantity, 0);
  const available = event.ticketTypes.reduce(
    (sum, tier) => sum + (inventoryByTicketType.get(tier.id)?.remaining ?? 0),
    0
  );
  const scanned = event.ticketTypes.reduce(
    (sum, tier) => sum + tier.tickets.filter((ticket) => ticket.status === "USED" || ticket.checkedInAt !== null).length,
    0
  );
  const gross = event.ticketTypes.reduce(
    (sum, tier) => sum + tier.orderItems.reduce((sub, item) => sub + item.quantity * item.unitPrice, 0),
    0
  );
  const feeTotal = event.platformLedgerEntries.reduce(
    (sum, entry) => sum + (entry.type === "REVERSAL" ? -entry.amount : entry.amount),
    0
  );
  const net = gross - feeTotal;

  const salesByOrder = new Map<string, {
    reference: string;
    createdAt: Date;
    provider: string;
    verifiedAt: Date | null;
    amount: number;
    quantity: number;
  }>();

  for (const tier of event.ticketTypes) {
    for (const item of tier.orderItems) {
      const order = item.order;
      const current = salesByOrder.get(order.id);
      if (current) {
        current.amount += item.quantity * item.unitPrice;
        current.quantity += item.quantity;
      } else {
        salesByOrder.set(order.id, {
          reference: order.reference,
          createdAt: order.createdAt,
          provider: order.payment?.provider ?? "—",
          verifiedAt: order.payment?.verifiedAt ?? null,
          amount: item.quantity * item.unitPrice,
          quantity: item.quantity,
        });
      }
    }
  }

  const sales = Array.from(salesByOrder.values()).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  return (
    <main className="min-h-screen bg-[#f7f7fb]">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Link href="/organizer/events" className="text-sm font-semibold text-violet-700 hover:text-violet-900">
          ← Retour aux événements
        </Link>

        <section className="mt-5 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {event.coverImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={event.coverImage} alt="" className="h-48 w-full object-cover sm:h-64" />
          ) : null}
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-3">
              <span className={"rounded-full px-3 py-1 text-xs font-bold " + (statusStyles[event.status] ?? statusStyles.DRAFT)}>
                {statusLabels[event.status] ?? event.status}
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Fiche événement</span>
            </div>
            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">{event.title}</h1>
                <p className="mt-2 text-sm text-slate-600">{event.venue} · {event.city} · {event.countryCode}</p>
                <p className="mt-1 text-sm text-slate-500">{date(event.startsAt)}</p>
              </div>
              <div className="rounded-2xl bg-slate-50 px-5 py-4 sm:min-w-56">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chiffre d'affaires encaissé</p>
                <p className="mt-2 text-2xl font-black tabular-nums text-slate-950">{money(gross, event.currency)}</p>
              </div>
            </div>
            {event.status === "REJECTED" && event.rejectionReason ? (
              <div className="mt-5 rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">
                <strong>Motif du refus :</strong> {event.rejectionReason}
              </div>
            ) : null}
            {event.description ? <p className="mt-6 max-w-4xl whitespace-pre-wrap text-sm leading-7 text-slate-600">{event.description}</p> : null}
          </div>
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Billets vendus", value: sold.toLocaleString("fr-FR") },
            { label: "Billets disponibles", value: available.toLocaleString("fr-FR") },
            { label: "Billets contrôlés", value: scanned.toLocaleString("fr-FR") },
            { label: "Taux de contrôle", value: sold ? Math.round((scanned / sold) * 100) + " %" : "0 %" },
          ].map((item) => (
            <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm text-slate-500">{item.label}</p>
              <p className="mt-2 text-2xl font-black tabular-nums text-slate-950">{item.value}</p>
            </div>
          ))}
        </section>

        <section className="mt-6 grid gap-6 xl:grid-cols-[1.2fr_.8fr]">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-6 py-5">
              <h2 className="text-lg font-black text-slate-950">Billetterie et tarifs</h2>
              <p className="mt-1 text-sm text-slate-500">Capacité, prix et ventes par catégorie.</p>
            </div>
            {event.ticketTypes.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">Aucun tarif configuré.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {event.ticketTypes.map((tier) => (
                  <div key={tier.id} className="px-6 py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-950">{tier.name}</h3>
                      <span className="font-bold text-slate-900">{money(tier.price, event.currency)}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
                      <span>{tier.sold.toLocaleString("fr-FR")} vendus</span>
                      <span>{(inventoryByTicketType.get(tier.id)?.remaining ?? 0).toLocaleString("fr-FR")} achetables · {(reservedByTicketType.get(tier.id) ?? 0).toLocaleString("fr-FR")} réservés / {tier.quantity.toLocaleString("fr-FR")}</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-violet-600" style={{ width: (tier.quantity ? Math.min(100, tier.sold / tier.quantity * 100) : 0) + "%" }} />
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Encaissé : {money(tier.orderItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0), event.currency)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-6 py-5">
              <h2 className="text-lg font-black text-slate-950">Synthèse financière</h2>
              <p className="mt-1 text-sm text-slate-500">Sur la base des paiements confirmés et du grand livre des commissions.</p>
            </div>
            <dl className="space-y-4 p-6 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Ventes encaissées</dt><dd className="font-bold text-slate-950">{money(gross, event.currency)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Commissions RO TICKETS enregistrées</dt><dd className="font-bold text-slate-950">{money(feeTotal, event.currency)}</dd></div>
              <div className="border-t border-slate-100 pt-4 flex justify-between gap-4"><dt className="font-bold text-slate-700">Net théorique organisateur</dt><dd className="text-lg font-black text-slate-950">{money(net, event.currency)}</dd></div>
              <p className="text-xs leading-5 text-slate-500">Le net théorique est calculé en soustrayant les écritures nettes de commission du chiffre d'affaires encaissé. Il ne représente pas nécessairement un versement bancaire déjà effectué.</p>
            </dl>
          </div>
        </section>

        <section className="mt-6 flex flex-col gap-4 rounded-3xl border border-violet-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[.18em] text-violet-700">RO GROWTH</p>
            <h2 className="mt-2 text-lg font-black text-slate-950">Développer les ventes avec des ambassadeurs</h2>
            <p className="mt-1 text-sm text-slate-500">Crée des codes de recommandation, partage les liens et suis les commissions.</p>
          </div>
          <Link href={`/organizer/events/${event.id}/ambassadors`} className="inline-flex shrink-0 items-center justify-center rounded-full bg-violet-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-violet-800">
            Gérer les ambassadeurs →
          </Link>
        </section>

        <section className="mt-6 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5">
            <h2 className="text-lg font-black text-slate-950">Historique des ventes payées</h2>
            <p className="mt-1 text-sm text-slate-500">Les commandes sont regroupées par référence. Seuls les paiements confirmés sont affichés.</p>
          </div>
          {sales.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500">Aucune vente payée pour cet événement.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-6 py-4">Référence</th>
                    <th className="px-6 py-4">Date</th>
                    <th className="px-6 py-4">Billets</th>
                    <th className="px-6 py-4">Paiement</th>
                    <th className="px-6 py-4 text-right">Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((sale) => (
                    <tr key={sale.reference} className="border-t border-slate-100">
                      <td className="px-6 py-4 font-semibold text-slate-900">{sale.reference}</td>
                      <td className="px-6 py-4 text-slate-600">{date(sale.createdAt)}</td>
                      <td className="px-6 py-4 text-slate-600">{sale.quantity}</td>
                      <td className="px-6 py-4 text-slate-600">{sale.provider}</td>
                      <td className="px-6 py-4 text-right font-bold text-slate-950">{money(sale.amount, event.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mt-6 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5">
            <h2 className="text-lg font-black text-slate-950">Équipe affectée</h2>
            <p className="mt-1 text-sm text-slate-500">Agents actuellement affectés à cet événement.</p>
          </div>
          {event.agents.length === 0 ? (
            <p className="px-6 py-8 text-sm text-slate-500">Aucun agent affecté à cet événement.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {event.agents.map((assignment) => (
                <div key={assignment.id} className="flex flex-wrap items-center justify-between gap-2 px-6 py-4">
                  <div>
                    <p className="font-semibold text-slate-900">{assignment.user.fullName}</p>
                    <p className="text-xs text-slate-500">{assignment.user.email}</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{assignment.user.role}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="mt-8">
          <Link href="/organizer/events" className="inline-flex rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50">
            ← Retour aux événements
          </Link>
        </div>
      </div>
    </main>
  );
}
