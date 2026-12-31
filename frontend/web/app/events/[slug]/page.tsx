import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TicketSelector } from "./ticket-selector";
import { calculateTicketInventory } from "@/src/lib/tickets/inventory.mjs";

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
    where: {
      slug,
      status: "PUBLISHED",
    },
    include: {
      ticketTypes: {
        orderBy: { price: "asc" },
      },
    },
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
    <main className="min-h-screen bg-[#080914] text-white">
      <header className="border-b border-white/10 bg-[#080914]/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-xl font-black tracking-tight">
              <span className="text-violet-400">RO</span> TICKETS
              <span className="text-orange-400">.</span>
            </Link>
            <span className="hidden rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1 text-[9px] font-black uppercase tracking-[.16em] text-violet-200 sm:inline-flex">Espace public</span>
          </div>
          <Link
            href="/"
            className="rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white/80 transition hover:border-white/40 hover:text-white"
          >
            ← Tous les événements
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 pb-16 pt-8 sm:px-8 sm:pt-12">
        <div className="overflow-hidden rounded-[2rem] border border-white/10 bg-[#111326] shadow-2xl shadow-black/30">
          <div className="relative min-h-[320px] overflow-hidden sm:min-h-[460px]">
            {event.coverImage ? (
              <Image
                src={event.coverImage}
                alt={`Affiche de ${event.title}`}
                fill
                priority
                sizes="100vw"
                className="object-cover"
              />
            ) : (
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(139,92,246,.8),transparent_40%),radial-gradient(circle_at_80%_70%,rgba(249,115,22,.6),transparent_35%),linear-gradient(135deg,#17152e,#090a16)]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#080914] via-[#080914]/35 to-black/10" />
            <div className="absolute inset-x-0 bottom-0 p-7 sm:p-12">
              <span className="inline-flex rounded-full border border-white/20 bg-black/25 px-4 py-2 text-[11px] font-black uppercase tracking-[.22em] text-white/90 backdrop-blur">
                Événement officiel · RO TICKETS
              </span>
              <h1 className="mt-5 max-w-4xl text-4xl font-black leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
                {event.title}
              </h1>
              <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-medium text-white/80 sm:text-base">
                <span>{event.city}, {event.countryCode}</span>
                <span className="hidden text-white/40 sm:inline">•</span>
                <span>{event.venue}</span>
              </p>
            </div>
          </div>

          <div className="grid gap-10 p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-14">
            <div>
              <div className="flex flex-wrap gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.18em] text-white/45">Date et heure</p>
                  <p className="mt-1 text-sm font-bold capitalize text-white">{formatDate(event.startsAt)}</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[.04] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.18em] text-white/45">Lieu</p>
                  <p className="mt-1 text-sm font-bold text-white">{event.venue}, {event.city}</p>
                </div>
              </div>

              <section className="mt-10">
                <p className="text-xs font-black uppercase tracking-[.22em] text-violet-300">À propos</p>
                <h2 className="mt-3 text-2xl font-black sm:text-3xl">L’expérience vous attend.</h2>
                <p className="mt-4 whitespace-pre-wrap text-base leading-8 text-white/65">
                  {event.description}
                </p>
              </section>

              {event.endsAt && (
                <p className="mt-8 text-sm text-white/45">
                  Fin prévue : {formatDate(event.endsAt)}
                </p>
              )}
            </div>

            <aside className="h-fit rounded-[1.75rem] border border-white/10 bg-white/[.04] p-6 sm:p-7">
              <p className="text-xs font-black uppercase tracking-[.2em] text-orange-300">Billetterie</p>
              {availableTicketTypes.length > 0 ? (
                <>
                  <p className="mt-4 text-sm text-white/55">À partir de</p>
                  <p className="mt-1 text-4xl font-black tracking-tight">
                    {formatPrice(availableTicketTypes[0].price, event.currency)}
                  </p>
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
                <div className="mt-5 rounded-2xl border border-white/10 bg-black/15 p-5">
                  <p className="font-bold">Billetterie indisponible</p>
                  <p className="mt-2 text-sm leading-6 text-white/55">
                    {event.ticketTypes.length === 0
                      ? "Aucun billet n’a encore été configuré pour cet événement."
                      : event.ticketTypes.every((ticket) => ticket.quantity <= ticket.sold)
                        ? "Tous les billets sont épuisés."
                        : event.ticketTypes.some((ticket) => ticket.salesStart && ticket.salesStart > now)
                          ? "La vente des billets n’a pas encore commencé. Consultez les dates indiquées pour chaque tarif."
                          : "La vente des billets est terminée."}
                  </p>
                </div>
              )}
              <p className="mt-4 text-center text-[11px] leading-5 text-white/35">
                Les billets ne sont pas réservés tant qu’une commande confirmée n’a pas été créée.
              </p>
            </aside>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 px-5 py-8 text-center text-xs text-white/35">
        © {new Date().getFullYear()} RO TICKETS · La billetterie qui rassemble.
      </footer>
    </main>
  );
}
