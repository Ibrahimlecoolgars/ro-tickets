import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { PendingOrders } from "./pending-orders";
import { PaidCashOrders } from "./paid-cash-orders";

export default async function PendingOrdersPage() {
  await requirePageRole(["ADMIN"]);
  const orders = await prisma.order.findMany({
    where: { status: "PENDING", expiresAt: { gt: new Date() } },
    include: {
      payment: { select: { provider: true, status: true, providerReference: true } },
      customer: { select: { fullName: true, phoneE164: true } },
      items: { select: { quantity: true, unitPrice: true, ticketType: { select: { name: true, event: { select: { title: true } } } } } },
    },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  const pending = orders.filter((order) => order.payment?.status === "PENDING");
  const paidCash = await prisma.order.findMany({
    where: {
      status: "PAID",
      payment: { is: { provider: "CASH", status: "SUCCEEDED" } },
      items: { some: { ticketType: { event: { startsAt: { gt: new Date() } } } } },
    },
    include: {
      customer: { select: { fullName: true, phoneE164: true } },
      tickets: { select: { status: true, checkedInAt: true } },
      items: { select: { quantity: true, ticketType: { select: { name: true, event: { select: { title: true, startsAt: true } } } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>
        <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-amber-700">RO TICKETS · ADMIN</p>
        <h1 className="mt-2 text-4xl font-black">Commandes en attente</h1>
        <p className="mt-3 max-w-3xl leading-7 text-slate-600">Seul l’administrateur peut annuler une réservation. Les sessions Wave sont d’abord fermées et vérifiées auprès de Wave; une commande payée ne peut pas être annulée depuis cet écran.</p>
        <PendingOrders orders={pending.map((order) => ({
          id: order.id,
          reference: order.reference,
          total: order.total,
          currency: order.currency,
          expiresAt: order.expiresAt?.toISOString() ?? null,
          provider: order.payment!.provider,
          providerReference: order.payment!.providerReference,
          customer: order.customer,
          items: order.items.map((item) => ({ quantity: item.quantity, unitPrice: item.unitPrice, name: item.ticketType.name, eventTitle: item.ticketType.event.title })),
        }))} />
        <PaidCashOrders orders={paidCash.map((order) => ({
          id: order.id,
          reference: order.reference,
          total: order.total,
          currency: order.currency,
          customer: order.customer,
          eventTitle: order.items[0]?.ticketType.event.title ?? "Événement",
          startsAt: order.items[0]?.ticketType.event.startsAt.toISOString() ?? "",
          ticketCount: order.tickets.length,
          allTicketsValid: order.tickets.length > 0 && order.tickets.every((ticket) => ticket.status === "VALID" && !ticket.checkedInAt),
        }))} />
      </div>
    </main>
  );
}
