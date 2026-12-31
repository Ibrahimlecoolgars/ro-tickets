import Link from "next/link";
import { createHash, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { apiFetch } from "@/lib/api-client";
import { createTicketCode } from "@/lib/ticket-code";
import { CopyReferenceButton } from "./copy-reference-button";
import { PaymentSuccessPopup } from "./payment-success-popup";
import { PrintTicketsButton } from "./print-tickets-button";
import { ClearCheckoutRequest } from "./clear-checkout-request";

export const dynamic = "force-dynamic";

function money(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

type TicketView = { id: string; ticketType: { name: string }; code?: string };
type OrderView = {
  reference: string;
  ticketAccessTokenHash: string | null;
  status: string;
  total: number;
  currency: string;
  expiresAt: Date | null;
  payment: { provider: string } | null;
  tickets: TicketView[];
  items: { ticketType: { event: { slug: string } } }[];
};

export default async function CheckoutStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string; token?: string }>;
}) {
  const { reference, token } = await searchParams;
  if (!reference || !/^RT-[0-9a-f-]{36}$/i.test(reference)) notFound();

  let order: OrderView;
  if (process.env.NEXT_PUBLIC_RO_API_URL) {
    if (!token) notFound();
    try {
      const data = await apiFetch<{
        reference: string;
        status: string;
        total: number;
        currency: string;
        expiresAt: string | null;
        paymentProvider: string | null;
        eventSlug: string | null;
        tickets: { id: string; name: string; status: string; code: string }[];
      }>(`/commandes/${encodeURIComponent(reference)}/billets?token=${encodeURIComponent(token)}`);
      order = {
        reference: data.reference,
        ticketAccessTokenHash: null,
        status: data.status,
        total: data.total,
        currency: data.currency,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        payment: data.paymentProvider ? { provider: data.paymentProvider } : null,
        tickets: data.tickets.map((ticket) => ({
          id: ticket.id,
          ticketType: { name: ticket.name },
          code: ticket.code,
        })),
        items: data.eventSlug ? [{ ticketType: { event: { slug: data.eventSlug } } }] : [],
      };
    } catch {
      notFound();
    }
  } else {
    if (!token) notFound();
    const legacyOrder = await prisma.order.findUnique({
      where: { reference },
      select: {
        reference: true,
        ticketAccessTokenHash: true,
        status: true,
        total: true,
        currency: true,
        expiresAt: true,
        payment: { select: { provider: true } },
        tickets: { select: { id: true, ticketType: { select: { name: true } } } },
        items: { select: { ticketType: { select: { event: { select: { slug: true } } } } } },
      },
    });
    if (!legacyOrder?.ticketAccessTokenHash) notFound();
    const tokenHash = createHash("sha256").update(token, "utf8").digest();
    const storedHash = Buffer.from(legacyOrder.ticketAccessTokenHash, "hex");
    if (storedHash.length !== tokenHash.length || !timingSafeEqual(storedHash, tokenHash)) notFound();
    order = legacyOrder;
  }

  const expired = order.status === "PENDING" && (!order.expiresAt || order.expiresAt <= new Date());
  const secret = process.env.TICKET_SIGNING_SECRET;
  const ticketCards = order.status === "PAID"
    ? await Promise.all(order.tickets.map(async (ticket) => {
        const code = ticket.code ?? (secret ? createTicketCode(ticket.id, secret) : "");
        if (!code) return null;
        const qrDataUrl = await QRCode.toDataURL(code, { errorCorrectionLevel: "M", margin: 2, width: 256 });
        return { name: ticket.ticketType.name, code, qrDataUrl };
      })).then((cards) => cards.filter((card): card is NonNullable<typeof card> => card !== null))
    : [];
  const isCash = order.payment?.provider === "CASH";

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#080914] px-4 py-5 text-white print:bg-white print:text-slate-900 sm:px-6 sm:py-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,rgba(109,66,232,.18),transparent_68%)]" />
      <div className="relative mx-auto flex min-h-[calc(100svh-2.5rem)] max-w-6xl flex-col">
        <header className="flex items-center justify-between print:hidden">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-lg font-black tracking-tight">RO TICKETS<span className="text-orange-400">.</span></Link>
            <span className="hidden rounded-full border border-white/10 bg-white/[.04] px-3 py-1 text-[9px] font-black uppercase tracking-[.16em] text-white/50 sm:inline-flex">Espace public</span>
          </div>
          <Link href="/" className="text-sm font-semibold text-white/55 transition hover:text-white">Retour aux événements</Link>
        </header>
        {order.status === "PAID" ? (
          <section className="my-auto py-12">
            <div className="rounded-[2rem] border border-emerald-300/20 bg-[#111326] p-6 shadow-2xl shadow-black/20 print:border-0 print:bg-white print:p-0 print:shadow-none sm:p-10">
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
              <p className="mt-6 text-sm leading-6 text-white/55 print:hidden">Garde cette page ou imprime-la. Chaque code ne peut être contrôlé qu’une seule fois.</p>
              <PrintTicketsButton />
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
          <section className="my-auto py-5 lg:flex lg:min-h-0 lg:flex-1 lg:py-5">
            <div className="grid w-full overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#111326] shadow-2xl shadow-black/25 lg:min-h-0 lg:grid-cols-[1.12fr_.88fr]">
              <div className="flex min-w-0 flex-col justify-between border-b border-white/10 p-6 sm:p-8 lg:border-b-0 lg:border-r lg:p-10">
                <div>
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-300/10 text-lg text-amber-300">{isCash ? "⌂" : "↗"}</span>
                    <p className="text-[11px] font-black uppercase tracking-[.18em] text-amber-300">{isCash ? "Réservation · paiement au guichet" : "Paiement Wave en attente"}</p>
                  </div>
                  <h1 className="mt-7 max-w-xl text-3xl font-black leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">{isCash ? "Ta place est pré-réservée." : "Confirmation de paiement en cours."}</h1>
                  <p className="mt-4 max-w-xl text-sm leading-7 text-white/60 sm:text-base">{isCash ? "Présente cette référence à l’organisateur au guichet. Tes billets seront disponibles ici dès que le paiement en espèces aura été confirmé." : "Termine le paiement dans Wave. Cette page se mettra à jour dès que le serveur aura reçu et vérifié la confirmation."}</p>
                </div>
                <div className="mt-7 rounded-2xl border border-violet-300/20 bg-violet-300/[.06] p-5 sm:p-6">
                  <p className="text-[10px] font-black uppercase tracking-[.2em] text-violet-200/70">Référence de commande</p>
                  <p className="mt-3 break-all font-mono text-base font-bold leading-relaxed tracking-wide sm:text-xl">{order.reference}</p>
                  <div className="mt-4"><CopyReferenceButton reference={order.reference} /></div>
                </div>
              </div>
              <div className="flex min-w-0 flex-col justify-center p-6 sm:p-8 lg:p-10">
                <p className="text-[10px] font-black uppercase tracking-[.2em] text-white/40">Récapitulatif</p>
                <div className="mt-4 rounded-2xl border border-white/10 bg-white/[.03] p-5">
                  <p className="text-[10px] font-black uppercase tracking-[.18em] text-white/40">Montant à régler</p>
                  <p className="mt-2 text-3xl font-black sm:text-4xl">{money(order.total, order.currency)}</p>
                </div>
                <div className="mt-3 rounded-2xl border border-amber-300/15 bg-amber-300/[.04] p-5">
                  <p className="text-[10px] font-black uppercase tracking-[.18em] text-white/40">État de la commande</p>
                  <p className="mt-2 flex items-center gap-2 text-base font-bold sm:text-lg"><span className="h-2 w-2 shrink-0 rounded-full bg-amber-300" />En attente de confirmation</p>
                </div>
                {order.expiresAt && <div className="mt-5"><p className="text-[10px] font-black uppercase tracking-[.18em] text-white/40">Expiration de la réservation</p><p className="mt-2 text-sm font-semibold leading-6 text-white/75">{new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Dakar" }).format(order.expiresAt)}</p></div>}
                <p className="mt-5 text-xs leading-5 text-white/35">Aucun billet n’est émis avant la confirmation du paiement. Garde cette référence pour le guichet.</p>
              </div>
            </div>
          </section>
        )}
        <footer className="mt-auto pt-8 text-center text-xs text-white/30 print:hidden">© {new Date().getFullYear()} RO TICKETS · La billetterie qui rassemble.</footer>
      </div>
      {order.status === "PAID" && <PaymentSuccessPopup amountLabel={money(order.total, order.currency)} reference={order.reference} />}
      {(order.status === "PAID" || order.status === "FAILED" || expired) && <ClearCheckoutRequest eventSlug={order.items[0]?.ticketType.event.slug ?? null} />}
      {order.status === "PENDING" && !expired && <meta httpEquiv="refresh" content="15" />}
    </main>
  );
}
