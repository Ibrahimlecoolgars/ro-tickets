import Link from "next/link";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createTicketCode } from "@/lib/ticket-code";

export const dynamic = "force-dynamic";

export default async function CheckoutStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>;
}) {
  const { reference } = await searchParams;
  if (!reference || !/^RT-[0-9a-f-]{36}$/i.test(reference)) notFound();
  const order = await prisma.order.findUnique({
    where: { reference },
    select: {
      reference: true,
      status: true,
      total: true,
      currency: true,
      expiresAt: true,
      payment: { select: { provider: true } },
      tickets: { select: { id: true, ticketType: { select: { name: true } } } },
    },
  });
  if (!order) notFound();

  const expired = order.status === "PENDING" && (!order.expiresAt || order.expiresAt <= new Date());
  const secret = process.env.TICKET_SIGNING_SECRET;
  const ticketCards = order.status === "PAID" && secret
    ? await Promise.all(order.tickets.map(async (ticket) => {
        const code = createTicketCode(ticket.id, secret);
        const qrDataUrl = await QRCode.toDataURL(code, { errorCorrectionLevel: "M", margin: 2, width: 256 });
        return { name: ticket.ticketType.name, code, qrDataUrl };
      }))
    : [];

  return (
    <main className="min-h-screen bg-[#080914] px-5 py-12 text-white sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm font-bold text-violet-300">RO TICKETS</Link>
        {order.status === "PAID" ? (
          <>
            <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-emerald-300">Paiement confirmé</p>
            <h1 className="mt-2 text-4xl font-black">Tes billets sont prêts</h1>
            <p className="mt-3 text-white/60">Commande {order.reference} · {new Intl.NumberFormat("fr-FR", { style: "currency", currency: order.currency, maximumFractionDigits: 0 }).format(order.total)}</p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {ticketCards.map((ticket, index) => (
                <article key={`${ticket.code}-${index}`} className="rounded-3xl bg-white p-5 text-center text-slate-900 print:break-inside-avoid">
                  <h2 className="font-black">{ticket.name}</h2>
                  <img src={ticket.qrDataUrl} alt={`QR code du billet ${ticket.name}`} className="mx-auto mt-4 h-56 w-56" />
                  <p className="mt-2 break-all font-mono text-[10px] text-slate-500">{ticket.code}</p>
                </article>
              ))}
            </div>
            <p className="mt-5 text-sm leading-6 text-white/55">Garde cette page ou imprime-la depuis ton navigateur. Chaque code ne peut être contrôlé qu’une fois.</p>
          </>
        ) : expired || order.status === "FAILED" ? (
          <>
            <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-rose-300">Commande expirée</p>
            <h1 className="mt-2 text-4xl font-black">Le paiement n’a pas été confirmé</h1>
            <p className="mt-3 text-white/60">Aucun billet n’a été émis. Reviens à l’événement pour vérifier les disponibilités et recommencer.</p>
          </>
        ) : (
          <>
            <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-amber-300">{order.payment?.provider === "CASH" ? "Règlement en espèces" : "Paiement en attente"}</p>
            <h1 className="mt-2 text-4xl font-black">{order.payment?.provider === "CASH" ? "Présente cette référence au guichet" : "Nous attendons la confirmation Wave"}</h1>
            <p className="mt-3 leading-6 text-white/60">Commande <span className="font-mono font-bold text-white">{order.reference}</span>. {order.payment?.provider === "CASH" ? "L’organisateur confirmera la réception du montant. Tes billets apparaîtront ici après cette confirmation." : "Recharge cette page après avoir terminé le paiement. Les billets ne sont émis qu’après confirmation serveur."}</p>
            {order.expiresAt && <p className="mt-3 text-sm text-white/45">La réservation expire à {new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(order.expiresAt)}.</p>}
            <meta httpEquiv="refresh" content="15" />
          </>
        )}
      </div>
    </main>
  );
}
