import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TicketSelector } from "./ticket-selector";
import { calculateTicketInventory } from "@/src/lib/tickets/inventory.mjs";
import { Alert, Badge, Card } from "@/components/ui/ro-ui";

export const dynamic = "force-dynamic";

function formatPrice(price: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(price);
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Dakar",
  }).format(date);
}

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ ref?: string }>;
}) {
  const { slug } = await params;
  const { ref } = await searchParams;
  const referralCode = typeof ref === "string" && /^RO[A-F0-9]{10}$/i.test(ref) ? ref.toUpperCase() : null;

  const event = await prisma.event.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: { ticketTypes: { orderBy: { price: "asc" } } },
  });

  if (!event) notFound();

  const now = new Date();
  const reservations = await prisma.orderItem.groupBy({
    by: ["ticketTypeId"],
    where: {
      ticketTypeId: { in: event.ticketTypes.map((ticket) => ticket.id) },
      order: { status: "PENDING", expiresAt: { gt: now } },
    },
    _sum: { quantity: true },
  });
  const reservedByTicketType = new Map(
    reservations.map((reservation) => [reservation.ticketTypeId, reservation._sum.quantity ?? 0])
  );
  const inventoryByTicketType = new Map(
    event.ticketTypes.map((ticket) => [
      ticket.id,
      calculateTicketInventory({
        quantity: ticket.quantity,
        sold: ticket.sold,
        reserved: reservedByTicketType.get(ticket.id) ?? 0,
        salesStart: ticket.salesStart,
        salesEnd: ticket.salesEnd,
        now,
      }),
    ])
  );
  const availableTicketTypes = event.ticketTypes.filter(
    (ticket) => inventoryByTicketType.get(ticket.id)?.available
  );

  return (
    <main className="rt-page">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/" aria-label="RO TICKETS, accueil" className="text-xl font-black tracking-[-.06em] text-[#111326]">
            <span className="text-violet-700">RO</span> TICKETS<span className="text-[#ff713d]">.</span>
          </Link>
          <Link href="/" className="inline-flex min-h-10 items-center rounded-full border border-slate-200 px-4 text-xs font-bold text-slate-600 transition hover:border-violet-200 hover:bg-violet-50 hover:text-violet-800 sm:text-sm">
            ← Tous les événements
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-4 pb-14 pt-7 sm:px-8 sm:pt-10">
        <article className="overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-[0_24px_70px_rgba(17,19,38,.08)]">
          <div className="relative min-h-[300px] overflow-hidden bg-[#17152b] sm:min-h-[440px]">
            {event.coverImage ? (
              <Image src={event.coverImage} alt={\`Affiche de ${event.title}\`} fill priority sizes="100vw" className="object-cover" />
            ) : (
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(139,92,246,.8),transparent_40%),radial-gradient(circle_at_80%_70%,rgba(249,115,22,.6),transparent_35%),linear-gradient(135deg,#17152e,#090a16)]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#111326] via-[#111326]/35 to-black/10" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-11">
              <Badge tone="lime" className="border-0 bg-[#d9f36a] text-[#111326]">Événement officiel · RO TICKETS</Badge>
              <h1 className="mt-5 max-w-4xl text-4xl font-black leading-[1.04] tracking-[-.06em] sm:text-6xl lg:text-7xl">{event.title}</h1>
              <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-medium text-white/80 sm:text-base">
                <span>{event.city}, {event.countryCode}</span><span className="text-white/35">•</span><span>{event.venue}</span>
              </p>
            </div>
          </div>

          <div className="grid gap-8 p-5 sm:p-9 lg:grid-cols-[minmax(0,1fr)_370px] lg:gap-12">
            <div className="min-w-0">
              <div className="grid gap-3 sm:grid-cols-2">
                <Card className="p-4 shadow-none">
                  <p className="text-[10px] font-black uppercase tracking-[.16em] text-slate-400">Date et heure</p>
                  <p className="mt-2 text-sm font-bold capitalize text-[#111326]">{formatDate(event.startsAt)}</p>
                </Card>
                <Card className="p-4 shadow-none">
                  <p className="text-[10px] font-black uppercase tracking-[.16em] text-slate-400">Lieu</p>
                  <p className="mt-2 text-sm font-bold text-[#111326]">{event.venue}, {event.city}</p>
                </Card>
              </div>

              <section className="mt-9">
                <p className="rt-kicker">À propos</p>
                <h2 className="mt-3 text-2xl font-black tracking-[-.045em] text-[#111326] sm:text-3xl">L’expérience vous attend.</h2>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-8 text-slate-600 sm:text-base">{event.description}</p>
              </section>

              {event.endsAt ? (
                <p className="mt-8 border-t border-slate-100 pt-5 text-xs text-slate-500">Fin prévue : {formatDate(event.endsAt)}</p>
              ) : null}
            </div>

            <aside className="h-fit rounded-[1.6rem] border border-slate-200 bg-[#fbfaff] p-5 sm:p-6">
              <Badge tone="coral">Billetterie</Badge>
              {availableTicketTypes.length > 0 ? (
                <>
                  <p className="mt-5 text-xs font-semibold text-slate-500">À partir de</p>
                  <p className="mt-1 text-3xl font-black tracking-[-.05em] text-[#111326]">{formatPrice(availableTicketTypes[0].price, event.currency)}</p>
                  <TicketSelector
                    slug={event.slug}
                    eventId={event.id}
                    referralCode={referralCode}
                    title={event.title}
                    currency={event.currency}
                    tickets={availableTicketTypes.map((ticket) => ({
                      id: ticket.id,
                      name: ticket.name,
                      price: ticket.price,
                      remaining: inventoryByTicketType.get(ticket.id)!.remaining,
                    }))}
                  />
                </>
              ) : (
                <Alert tone="warning" className="mt-5">
                  <p className="font-bold">Billetterie indisponible</p>
                  <p className="mt-1">
                    {event.ticketTypes.length === 0
                      ? "Aucun billet n’a encore été configuré pour cet événement."
                      : event.ticketTypes.every((ticket) => ticket.quantity <= ticket.sold)
                        ? "Tous les billets sont épuisés."
                        : event.ticketTypes.some((ticket) => ticket.salesStart && ticket.salesStart > now)
                          ? "La vente des billets n’a pas encore commencé. Consultez les dates indiquées pour chaque tarif."
                          : "La vente des billets est terminée."}
                  </p>
                </Alert>
              )}
              <p className="mt-5 text-center text-[11px] leading-5 text-slate-400">
                Les billets ne sont pas réservés tant qu’une commande confirmée n’a pas été créée.
              </p>
            </aside>
          </div>
        </article>
      </section>

      <footer className="border-t border-slate-200 bg-white px-5 py-7 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} RO TICKETS · La billetterie qui rassemble.
      </footer>
    </main>
  );
}
