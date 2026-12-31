import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";

function formatCurrency(amount: number, currency: string) {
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

export default async function CustomersPage() {
  const user = await requirePageRole(["ORGANIZER", "ADMIN"]);
  const eventScope = user.role === "ADMIN" ? {} : { organizerId: user.id };
  const paidOrdersForOrganizer = {
    status: "PAID" as const,
    tickets: {
      some: {
        ticketType: { event: eventScope },
      },
    },
  };
  const customerFilter = { orders: { some: paidOrdersForOrganizer } };

  const [customerCount, customers] = await Promise.all([
    prisma.customer.count({ where: customerFilter }),
    prisma.customer.findMany({
      where: customerFilter,
      include: {
        orders: {
          where: paidOrdersForOrganizer,
          select: {
            tickets: {
              where: {
                ticketType: { event: eventScope },
              },
              select: {
                ticketType: {
                  select: {
                    price: true,
                    event: { select: { currency: true } },
                  },
                },
              },
            },
          },
        },
        consents: {
          where: {
            purpose: "MARKETING",
            granted: true,
            revokedAt: null,
          },
          select: { channel: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-9 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-violet-700">RO TICKETS · CRM</p>
            <h1 className="mt-2 text-4xl font-bold">Base clients</h1>
            <p className="mt-2 text-slate-500">Clients ayant acheté un billet pour l’un de tes événements.</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-3">
            <p className="text-sm text-slate-500">Clients enregistrés</p>
            <p className="text-2xl font-bold">{customerCount.toLocaleString("fr-FR")}</p>
          </div>
        </div>

        {customerCount > 100 && (
          <p className="mt-5 text-sm text-slate-400">Affichage des 100 clients les plus récents.</p>
        )}

        {customers.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-slate-200 bg-white px-6 py-14 text-center">
            <h2 className="text-xl font-bold">Aucun client lié à tes événements</h2>
            <p className="mt-2 text-sm text-slate-400">
              Les clients apparaîtront ici après une commande payée comportant des billets de tes événements.
            </p>
          </div>
        ) : (
          <div className="mt-8 overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-white/5 text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-5 py-4 font-medium">Client</th>
                  <th className="px-5 py-4 font-medium">Achats payés</th>
                  <th className="px-5 py-4 font-medium">Montant des billets</th>
                  <th className="px-5 py-4 font-medium">Consentement marketing</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => {
                  const totalsByCurrency = new Map<string, number>();
                  for (const order of customer.orders) {
                    for (const ticket of order.tickets) {
                      const currency = ticket.ticketType.event.currency;
                      totalsByCurrency.set(
                        currency,
                        (totalsByCurrency.get(currency) ?? 0) + ticket.ticketType.price
                      );
                    }
                  }
                  const spend = Array.from(totalsByCurrency, ([currency, amount]) =>
                    formatCurrency(amount, currency)
                  ).join(" · ");
                  const channels = Array.from(
                    new Set(
                      customer.consents.map((consent) =>
                        consent.channel === "WHATSAPP"
                          ? "WhatsApp"
                          : consent.channel === "SMS"
                            ? "SMS"
                            : "Canal non précisé"
                      )
                    )
                  );

                  return (
                    <tr key={customer.id} className="border-t border-white/10">
                      <td className="px-5 py-4">
                        <p className="font-semibold">{customer.fullName || "Client sans nom"}</p>
                        <p className="mt-1 text-slate-400">{customer.phoneE164}</p>
                      </td>
                      <td className="px-5 py-4">{customer.orders.length}</td>
                      <td className="px-5 py-4">
                        {spend || "—"}
                        <span className="mt-1 block text-xs text-slate-500">Frais de service exclus</span>
                      </td>
                      <td className="px-5 py-4 text-slate-600">
                        {channels.length ? channels.join(", ") : "Aucun consentement marketing"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  );
}
