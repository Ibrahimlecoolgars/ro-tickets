import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { CashSaleForm } from "./cash-sale-form";
import { PendingCashOrders } from "./pending-cash-orders";

export default async function CashSalesPage() {
  const user = await requirePageRole(["ORGANIZER", "ADMIN"]);
  const events = await prisma.event.findMany({
    where: {
      status: "PUBLISHED",
      ...(user.role === "ADMIN" ? {} : { organizerId: user.id }),
    },
    select: {
      id: true,
      title: true,
      currency: true,
      ticketTypes: {
        select: { id: true, name: true, price: true, quantity: true, sold: true, salesStart: true, salesEnd: true },
        orderBy: { price: "asc" },
      },
    },
    orderBy: { startsAt: "asc" },
  });
  const pendingOrders = await prisma.order.findMany({
    where: {
      status: "PENDING",
      expiresAt: { gt: new Date() },
      payment: { is: { provider: "CASH", status: "PENDING" } },
      items: { some: { ticketType: { event: user.role === "ADMIN" ? {} : { organizerId: user.id } } } },
    },
    select: {
      id: true, reference: true, total: true, currency: true, expiresAt: true,
      customer: { select: { fullName: true, phoneE164: true } },
      items: { select: { quantity: true, ticketType: { select: { name: true, event: { select: { title: true, organizerId: true } } } } } },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  const scopedOrders = pendingOrders.filter((order) =>
    user.role === "ADMIN" || order.items.every((item) => item.ticketType.event.organizerId === user.id)
  );

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>
        <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-emerald-700">RO TICKETS · CAISSE</p>
        <h1 className="mt-2 text-4xl font-black">Vente en espèces</h1>
        <p className="mt-3 max-w-2xl leading-7 text-slate-600">
          Enregistre une vente après avoir reçu le montant. La commande et les billets seront immédiatement ajoutés aux ventes et à la fiche client.
        </p>
        {events.length ? (
          <CashSaleForm events={events.map((event) => ({
            ...event,
            ticketTypes: event.ticketTypes.map((type) => ({
              ...type,
              salesStart: type.salesStart?.toISOString() ?? null,
              salesEnd: type.salesEnd?.toISOString() ?? null,
            })),
          }))} />
        ) : (
          <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8">
            Aucun événement publié avec une billetterie disponible.
          </div>
        )}
        <PendingCashOrders orders={scopedOrders.map((order) => ({
          ...order,
          expiresAt: order.expiresAt?.toISOString() ?? null,
        }))} />
        <p className="mt-5 text-xs leading-5 text-slate-500">
          Les ventes espèces sont enregistrées dans RO TICKETS et ne créditent pas automatiquement le portefeuille Wave Business.
        </p>
      </div>
    </main>
  );
}
