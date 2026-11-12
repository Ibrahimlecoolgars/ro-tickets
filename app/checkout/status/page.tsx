import Link from "next/link";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createTicketCode } from "@/lib/ticket-code";
import { CopyReferenceButton } from "./copy-reference-button";

export const dynamic = "force-dynamic";

function money(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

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
  const isCash = order.payment?.provider === "CASH";

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#080914] px-5 py-10 text-white sm:px-8 sm:py-16">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,rgba(109,66,232,.18),transparent_68%)]" />
      <div className="relative mx-auto flex min-h-[calc(100vh-5rem)] max-w-3xl flex-col">
        <header className="flex items-center justify-between">
          <Link href="/" className="text-lg font-black tracking-tight">RO TICKETS<span className="text-orange-400">.</span></Link>
          <Link href="/" className="text-sm font-semibold text-white/55 transition hover:text-white">Retour aux événements</Link>
        </header>

        {order.status === "PAID" ? (
          <section className="my-auto py-12">
            <div className="rounded-[2rem] border border-emerald-300/20 bg-[#111326] p-6 shadow-2xl shadow-black/20 sm:p-10">
              <p className="text-xs font-black uppercase tracking-[.22em] text-emerald-300">Paiement confirmé</p>
              <h1 className="mt-3 text-3xl font-black sm:text-5xl">Tes billets sont prêts.</h1>
              <p className="mt-4 text-sm text-white/55">Commande {order.reference} · {money(order.total, order.currency)}</p>
              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                {ticketCards.map((ticket, index) => (
                  <article key={`${ticket.code}-${index}`} className="rounded-2xl bg-white p-5 text-center text-slate-900 print:break-inside-avoid">
                    <h2 className="font-black">{ticket.name}</h2>
                    <img src={ticket.qrDataUrl} alt={`QR code du billet ${ticket.name}`} className="mx-auto mt-4 h-56 w-56" />
                    <p className="mt-2 break-all font-mono text-[10px] text-slate-500">{ticket.code}</p>
                  </article>
                ))}
              </div>
              <p className="mt-6 text-sm leading-6 text-white/55">Garde cette page ou imprime-la. Chaque code ne peut être contrôlé qu’une seule fois.</p>
            </div>
          </section>
        ) : expired || order.status === "FAILED" ? (
          <section className="my-auto py-12">
            <div className="rounded-[2rem] border border-rose-300/20 bg-[#111326] p-6 sm:p-10">
              <p className="text-xs font-black uppercase tracking-[.22em] text-rose-300">Commande expirée</p>
              <h1 className="mt-3 text-3xl font-black sm:text-5xl">Le paiement n’a pas été confirmé.</h1>
              <p className="mt-4 max-w-xl leading-7 text-white/60">Aucun billet n’a été émis pour cette commande. Retourne sur la page de l’événement pour vérifier les disponibilités et recommencer.</p>
              <Link href="/" className="mt-8 inline-flex rounded-full bg-orange-400 px-6 py-3 font-black text-[#171019] transition hover:bg-orange-300">Voir les événements</Link>
            </div>
          </section>
        ) : (
          <section className="my-auto py-12">
            <div className="overflow-hidden rounded-[2rem] border border-white/10 bg-[#111326] shadow-2xl shadow-black/25">
              <div className="border-b border-white/10 p-6 sm:p-10">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-300/10 text-xl text-amber-300">{isCash ? "⌂" : "↗"}</span>
                  <p className="text-xs font-black uppercase tracking-[.22em] text-amber-300">{isCash ? "Réservation · paiement au guichet" : "Paiement Wave en attente"}</p>
                </div>
                <h1 className="mt-6 max-w-2xl text-3xl font-black leading-tight sm:text-5xl">{isCash ? "Ta place est pré-réservée." : "Nous attendons la confirmation de ton paiement."}</h1>
                <p className="mt-4 max-w-2xl text-sm leading-7 text-white/60 sm:text-base">
                  {isCash
                    ? "Présente cette référence à l’organisateur au guichet. Tes billets seront disponibles ici dès que le paiement en espèces aura été confirmé."
                    : "Termine le paiement dans Wave. Cette page se mettra à jour dès que le serveur aura reçu et vérifié la confirmation."}
                </p>
              </div>

              <div className="p-6 sm:p-10">
                <div className="rounded-2xl border border-violet-300/20 bg-violet-300/[.06] p-5 sm:p-6">
                  <p className="text-[11px] font-black uppercase tracking-[.2em] text-violet-200/70">Référence de commande</p>
                  <p className="mt-3 break-all font-mono text-lg font-bold tracking-wide sm:text-2xl">{order.reference}</p>
                  <div className="mt-4"><CopyReferenceButton reference={order.reference} /></div>
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
                    <p className="text-[10px] font-black uppercase tracking-[.18em] text-white/40">Montant à régler</p>
                    <p className="mt-2 text-2xl font-black">{money(order.total, order.currency)}</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[.03] p-5">
                    <p className="text-[10px] font-black uppercase tracking-[.18em] text-white/40">État</p>
                    <p className="mt-2 flex items-center gap-2 text-lg font-bold"><span className="h-2 w-2 rounded-full bg-amber-300" />En attente de confirmation</p>
                  </div>
                </div>

                {order.expiresAt && (
                  <p className="mt-5 text-xs leading-6 text-white/45">
                    Cette réservation expire le {new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Dakar" }).format(order.expiresAt)} si le paiement n’est pas confirmé.
                  </p>
                )}
                <p className="mt-3 text-xs leading-6 text-white/35">Ne partage pas cette référence publiquement. Aucun billet n’est émis avant confirmation du paiement.</p>
              </div>
            </div>
          </section>
        )}

        <footer className="mt-auto pt-8 text-center text-xs text-white/30">© {new Date().getFullYear()} RO TICKETS · La billetterie qui rassemble.</footer>
      </div>
      {order.status === "PENDING" && !expired && <meta httpEquiv="refresh" content="15" />}
    </main>
  );
}
