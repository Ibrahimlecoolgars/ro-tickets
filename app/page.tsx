
import Link from "next/link";
import Image from "next/image";
import { prisma } from "@/lib/prisma";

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
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export default async function Home() {
  const events = await prisma.event.findMany({
    where: {
      status: "PUBLISHED",
      startsAt: {
        gte: new Date(),
      },
    },
    include: {
      ticketTypes: true,
    },
    orderBy: {
      startsAt: "asc",
    },
  });

  return (
    <main className="min-h-screen bg-[#f7f7fb]">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6">
        <Link
          href="/"
          className="text-2xl font-black tracking-tight"
        >
          <span className="text-violet-600">RO</span> TICKETS
          <span className="text-orange-500">.</span>
        </Link>

        <nav className="hidden gap-8 text-sm font-semibold md:flex">
          <a href="#events">Découvrir</a>
          <a href="#organizers">Organisateurs</a>
          <a href="#how">Comment ça marche</a>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="hidden rounded-full px-3 py-2 text-sm font-bold text-slate-700 sm:inline-flex"
          >
            Se connecter
          </Link>
          <Link
            href="/register"
            className="rounded-full bg-[#101126] px-5 py-3 text-sm font-bold text-white"
          >
            Créer un compte ↗
          </Link>
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl gap-10 px-6 pb-16 pt-12 md:grid-cols-2 md:items-center">
        <div>
          <p className="mb-5 inline-flex rounded-full bg-violet-100 px-4 py-2 text-xs font-black tracking-widest text-violet-700">
            VIBREZ. RÉSERVEZ. VIVEZ.
          </p>

          <h1 className="max-w-2xl text-5xl font-black leading-tight tracking-tight md:text-7xl">
            Les meilleurs moments{" "}
            <span className="text-violet-600">
              commencent ici.
            </span>
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
            Concerts, festivals, soirées et expériences.
            Découvrez les événements qui font vibrer
            l’Afrique de l’Ouest.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="#events"
              className="rounded-full bg-violet-600 px-7 py-4 font-bold text-white"
            >
              Explorer les événements
            </a>

            <Link
              href="/organizer"
              className="rounded-full border border-slate-300 bg-white px-7 py-4 font-bold"
            >
              Je suis organisateur
            </Link>
          </div>

          <div className="mt-10 flex gap-8 text-sm">
            <div>
              <b className="block text-2xl">7j/7</b>
              <span className="text-slate-500">
                Billetterie en ligne
              </span>
            </div>

            <div>
              <b className="block text-2xl">QR</b>
              <span className="text-slate-500">
                Entrée simplifiée
              </span>
            </div>

            <div>
              <b className="block text-2xl">WA</b>
              <span className="text-slate-500">
                Pensé pour l’Afrique
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="mt-12 rounded-[2rem] bg-gradient-to-br from-violet-600 to-fuchsia-500 p-6 text-white shadow-xl">
            <div className="text-xs font-bold tracking-widest">
              LIVE • DAKAR
            </div>
            <div className="mt-24 text-3xl font-black">
              MAKE
              <br />
              MEMORIES.
            </div>
            <div className="mt-5 text-sm opacity-80">
              La nuit vous appartient.
            </div>
          </div>

          <div className="rounded-[2rem] bg-gradient-to-br from-orange-400 to-rose-500 p-6 text-white shadow-xl">
            <div className="text-xs font-bold tracking-widest">
              EXPERIENCE
            </div>
            <div className="mt-36 text-2xl font-black">
              FEEL
              <br />
              THE BEAT.
            </div>
          </div>

          <div className="col-span-2 rounded-[2rem] bg-lime-300 p-5">
            <div className="flex items-center justify-between">
              <span className="font-black">
                TON PROCHAIN ÉVÉNEMENT
              </span>
              <span className="rounded-full bg-white px-3 py-1 text-xs font-bold">
                RO TICKETS
              </span>
            </div>

            <p className="mt-3 text-2xl font-black">
              Un billet. Une expérience. Zéro stress.
            </p>
          </div>
        </div>
      </section>

      <section id="events" className="bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mb-8">
            <p className="font-black tracking-widest text-violet-600">
              À L’AFFICHE
            </p>

            <h2 className="mt-2 text-4xl font-black">
              Les événements à découvrir
            </h2>

            <p className="mt-2 text-sm text-slate-500">
              Événements approuvés et publiés sur RO TICKETS.
            </p>
          </div>

          {events.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-slate-50 px-6 py-16 text-center">
              <h3 className="text-xl font-bold">
                Aucun événement disponible pour le moment
              </h3>

              <p className="mt-2 text-slate-500">
                Les prochains événements apparaîtront ici
                après validation.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {events.map((event) => {
                const firstTicket = event.ticketTypes[0];

                return (
                  <article
                    key={event.id}
                    className="overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
                  >
                    {event.coverImage ? (
                      <div className="relative h-48 overflow-hidden bg-slate-200">
                        <Image
                          src={event.coverImage}
                          alt={`Affiche de ${event.title}`}
                          fill
                          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                          className="object-cover"
                        />

                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />

                        <span className="absolute left-6 top-6 rounded-full bg-white/20 px-3 py-2 text-xs font-black text-white backdrop-blur-sm">
                          ÉVÉNEMENT
                        </span>

                        <h3 className="absolute bottom-5 left-6 right-6 text-3xl font-black text-white">
                          {event.title}
                        </h3>
                      </div>
                    ) : (
                      <div className="flex h-48 flex-col justify-between bg-gradient-to-br from-violet-700 to-fuchsia-500 p-6 text-white">
                        <span className="w-fit rounded-full bg-white/20 px-3 py-2 text-xs font-black">
                          ÉVÉNEMENT
                        </span>

                        <h3 className="text-3xl font-black">
                          {event.title}
                        </h3>
                      </div>
                    )}

                    <div className="p-6">
                      <p className="font-bold">
                        {formatDate(event.startsAt)}
                      </p>

                      <p className="mt-1 text-sm text-slate-500">
                        {event.venue}, {event.city}
                      </p>

                      <div className="mt-5 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs text-slate-500">
                            À partir de
                          </p>

                          <b className="text-lg">
                            {firstTicket
                              ? formatPrice(
                                  firstTicket.price,
                                  event.currency
                                )
                              : "Prix à confirmer"}
                          </b>
                        </div>

                        <Link
                          href={`/events/${event.slug}`}
                          className="rounded-full bg-[#101126] px-5 py-3 text-sm font-bold text-white"
                        >
                          Voir billets
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section
        id="organizers"
        className="mx-auto max-w-7xl px-6 py-16"
      >
        <div className="rounded-[2rem] bg-[#101126] p-8 text-white md:p-14">
          <p className="font-black tracking-widest text-lime-300">
            POUR LES ORGANISATEURS
          </p>

          <h2 className="mt-4 max-w-2xl text-4xl font-black md:text-5xl">
            Votre événement mérite une billetterie à sa hauteur.
          </h2>

          <p className="mt-5 max-w-xl text-slate-300">
            Publiez vos événements, gérez vos tarifs,
            suivez vos ventes et contrôlez les entrées
            depuis un seul espace.
          </p>

          <Link
            href="/organizer"
            className="mt-8 inline-block rounded-full bg-lime-300 px-7 py-4 font-black text-[#101126]"
          >
            Rejoindre RO TICKETS ↗
          </Link>
        </div>
      </section>

      <footer
        id="how"
        className="border-t border-slate-200 px-6 py-8 text-center text-sm text-slate-500"
      >
        © 2026 RO TICKETS · La billetterie qui rassemble
        en Afrique de l’Ouest.
      </footer>
    </main>
  );
}
