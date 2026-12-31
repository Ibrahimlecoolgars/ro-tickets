import Image from "next/image";
import Link from "next/link";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function formatPrice(price: number, currency: string) {
  try {
    return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(price);
  } catch {
    return `${price.toLocaleString("fr-FR")} ${currency}`;
  }
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "short", day: "2-digit", month: "short",
    hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar",
  }).format(date);
}

export default async function Home() {
  const events = await prisma.event.findMany({
    where: { status: "PUBLISHED", startsAt: { gte: new Date() } },
    include: { ticketTypes: { orderBy: { price: "asc" } } },
    orderBy: { startsAt: "asc" },
    take: 9,
  });

  const featured = events[0];
  const remainingEvents = featured ? events.slice(1) : events;

  return (
    <main className="min-h-screen overflow-hidden bg-[#f7f7fb]">
      <header className="relative z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-5 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="RO TICKETS, accueil public" className="text-[21px] font-black tracking-[-.07em] text-[#111326]">
              <span className="text-violet-700">RO</span> TICKETS<span className="text-orange-500">.</span>
            </Link>
            <span className="hidden rounded-full border border-violet-100 bg-violet-50 px-2.5 py-1 text-[9px] font-black uppercase tracking-[.16em] text-violet-700 sm:inline-flex">Espace public</span>
          </div>
          <nav aria-label="Navigation principale" className="hidden items-center gap-8 text-sm font-semibold text-slate-600 md:flex">
            <a className="transition hover:text-violet-700" href="#events">Événements</a>
            <a className="transition hover:text-violet-700" href="#how-it-works">Comment ça marche</a>
            <a className="transition hover:text-violet-700" href="#about">Pourquoi RO</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/login" className="hidden rounded-full px-4 py-2.5 text-sm font-bold text-slate-700 transition hover:bg-slate-100 sm:inline-flex">Connexion</Link>
            <Link href="/register" className="inline-flex items-center gap-2 rounded-full bg-[#111326] px-4 py-3 text-xs font-black text-white shadow-lg shadow-slate-900/10 transition hover:-translate-y-0.5 hover:bg-violet-700 sm:px-5 sm:text-sm">
              Créer un compte <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      </header>

      <section className="relative isolate">
        <div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-36 -z-10 h-[560px] w-[560px] rounded-full bg-violet-200/60 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -left-40 top-72 -z-10 h-80 w-80 rounded-full bg-orange-100 blur-3xl" />
        <div className="mx-auto grid max-w-7xl gap-12 px-5 pb-20 pt-16 sm:px-8 sm:pt-24 lg:grid-cols-[1.04fr_.96fr] lg:items-center lg:gap-8 lg:pb-28">
          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white/80 px-4 py-2 text-[10px] font-black uppercase tracking-[.2em] text-violet-800 shadow-sm">
              <span className="h-2 w-2 rounded-full bg-orange-500" /> La billetterie qui rassemble
            </div>
            <h1 className="mt-7 max-w-3xl text-[clamp(3.25rem,7vw,6.6rem)] font-black leading-[.91] tracking-[-.075em] text-[#111326]">
              Sortez.<br />Vibrez.<br /><span className="relative inline-block text-violet-700">Vivez plus.<span aria-hidden="true" className="absolute -bottom-1 left-1 h-2 w-[92%] -rotate-2 rounded-full bg-[#d9f36a]" /></span>
            </h1>
            <p className="mt-8 max-w-xl text-base leading-8 text-slate-600 sm:text-lg">
              Concerts, festivals, soirées et expériences : trouvez votre prochain rendez-vous et réservez vos billets en quelques instants.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#events" className="inline-flex items-center gap-3 rounded-full bg-violet-700 px-7 py-4 text-sm font-black text-white shadow-xl shadow-violet-700/20 transition hover:-translate-y-1 hover:bg-violet-800">
                Explorer les événements <span aria-hidden="true">↘</span>
              </a>
              <Link href="/organizer" className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white/80 px-6 py-4 text-sm font-bold text-[#111326] transition hover:border-violet-300 hover:bg-white">
                Je suis organisateur
              </Link>
            </div>
            <div className="mt-12 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-slate-200 pt-6">
              <div><p className="text-xl font-black tracking-tight">24/7</p><p className="mt-1 text-xs font-medium text-slate-500">Réservation en ligne</p></div>
              <div className="h-9 w-px bg-slate-200" />
              <div><p className="text-xl font-black tracking-tight">QR</p><p className="mt-1 text-xs font-medium text-slate-500">Billet numérique</p></div>
              <div className="h-9 w-px bg-slate-200" />
              <div><p className="text-xl font-black tracking-tight">WA</p><p className="mt-1 text-xs font-medium text-slate-500">Pensé pour l'Afrique de l'Ouest</p></div>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[580px] lg:ml-auto">
            <div aria-hidden="true" className="absolute -right-5 top-8 h-28 w-28 rounded-full border-[18px] border-[#d9f36a] sm:-right-8 sm:h-36 sm:w-36" />
            <div aria-hidden="true" className="absolute -bottom-7 -left-6 h-32 w-32 rounded-[2rem] bg-orange-400 sm:-left-10" />
            <div className="relative grid grid-cols-[1.12fr_.88fr] gap-3 sm:gap-4">
              <div className="relative mt-12 min-h-[360px] overflow-hidden rounded-[2rem] bg-[#19152f] p-6 text-white shadow-2xl shadow-violet-950/20 sm:min-h-[460px] sm:rounded-[2.5rem] sm:p-8">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(139,92,246,.9),transparent_38%),radial-gradient(circle_at_90%_85%,rgba(255,113,61,.8),transparent_35%)]" />
                <div aria-hidden="true" className="absolute -right-12 top-24 h-56 w-56 rounded-full border border-white/20" />
                <div aria-hidden="true" className="absolute -right-2 top-36 h-40 w-40 rounded-full border border-white/20" />
                <div className="relative flex h-full flex-col justify-between">
                  <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-[.2em] text-white/70"><span>RO SELECTA PRESENTS</span><span>001 / LIVE</span></div>
                  <div className="pb-2">
                    <p className="text-xs font-bold uppercase tracking-[.24em] text-[#d9f36a]">Make it a moment</p>
                    <p className="mt-3 text-5xl font-black leading-[.88] tracking-[-.07em] sm:text-6xl">FEEL<br />THE<br /><span className="text-[#d9f36a]">ENERGY.</span></p>
                    <p className="mt-5 max-w-[190px] text-xs leading-5 text-white/65 sm:text-sm">Les sorties qui deviennent des souvenirs.</p>
                  </div>
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:gap-4">
                <div className="relative flex min-h-[190px] flex-1 flex-col justify-between overflow-hidden rounded-[2rem] bg-[#d9f36a] p-5 text-[#111326] sm:min-h-[230px] sm:rounded-[2.5rem] sm:p-7">
                  <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full border-[22px] border-[#111326]/10" />
                  <span className="relative text-[10px] font-black uppercase tracking-[.18em]">Your city. Your night.</span>
                  <div className="relative"><p className="text-3xl font-black leading-[.9] tracking-[-.06em] sm:text-4xl">ON SE<br />RETROUVE.</p><span className="mt-4 inline-flex rounded-full bg-[#111326] px-3 py-2 text-[9px] font-black uppercase tracking-widest text-white">Découvrir ↗</span></div>
                </div>
                <div className="relative flex min-h-[190px] flex-1 flex-col justify-between overflow-hidden rounded-[2rem] bg-[#ff713d] p-5 text-white sm:min-h-[230px] sm:rounded-[2.5rem] sm:p-7">
                  <div aria-hidden="true" className="absolute -bottom-16 -right-12 h-48 w-48 rounded-full border-[28px] border-white/15" />
                  <span className="relative text-[10px] font-black uppercase tracking-[.18em] text-white/75">One ticket away</span>
                  <div className="relative"><p className="text-3xl font-black leading-[.9] tracking-[-.06em] sm:text-4xl">LIVE<br />LOUD.</p><p className="mt-4 text-xs font-semibold text-white/75">La prochaine expérience commence ici.</p></div>
                </div>
              </div>
            </div>
            <div className="absolute -bottom-10 right-5 rounded-2xl border border-white bg-white px-5 py-4 shadow-xl sm:right-10">
              <p className="text-[9px] font-black uppercase tracking-[.18em] text-slate-400">Le bon plan</p>
              <p className="mt-1 text-sm font-black text-[#111326]">Un billet. Zéro stress. <span className="text-violet-700">↗</span></p>
            </div>
          </div>
        </div>
      </section>

      <section id="events" className="scroll-mt-20 bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[.24em] text-violet-700">À l'affiche</p>
              <h2 className="mt-3 text-3xl font-black tracking-[-.055em] text-[#111326] sm:text-5xl">Les prochains rendez-vous.</h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-slate-500 sm:text-base">Des expériences à vivre, des artistes à découvrir et des souvenirs à créer.</p>
            </div>
            <span className="rounded-full bg-[#f1efff] px-4 py-2 text-xs font-black text-violet-800">{events.length} événement{events.length > 1 ? "s" : ""} à venir</span>
          </div>

          {events.length === 0 ? (
            <div className="mt-10 rounded-[2rem] border border-dashed border-slate-300 bg-[#f8f8fc] px-6 py-16 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-100 text-2xl text-violet-700">✦</div>
              <h3 className="mt-5 text-xl font-black text-[#111326]">La prochaine sortie se prépare.</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">Aucun événement n'est actuellement publié. Revenez bientôt pour découvrir les prochains rendez-vous.</p>
              <Link href="/register" className="mt-6 inline-flex rounded-full bg-[#111326] px-6 py-3 text-sm font-bold text-white transition hover:bg-violet-700">Rejoindre RO TICKETS ↗</Link>
            </div>
          ) : (
            <>
              {featured && (
                <article className="group mt-10 grid overflow-hidden rounded-[2rem] bg-[#111326] text-white shadow-xl shadow-slate-900/10 md:grid-cols-[1.15fr_.85fr]">
                  <Link href={`/events/${featured.slug}`} className="relative block min-h-[280px] overflow-hidden bg-gradient-to-br from-violet-800 to-fuchsia-700 sm:min-h-[360px]">
                    {featured.coverImage ? <Image src={featured.coverImage} alt={`Affiche de ${featured.title}`} fill sizes="(max-width: 768px) 100vw, 60vw" className="object-cover transition duration-700 group-hover:scale-105" /> : <div className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(217,243,106,.35),transparent_30%),linear-gradient(135deg,#6d42e8,#17152e)]" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent" />
                    <span className="absolute left-6 top-6 rounded-full bg-[#d9f36a] px-4 py-2 text-[9px] font-black uppercase tracking-[.18em] text-[#111326]">À ne pas manquer</span>
                  </Link>
                  <div className="flex flex-col justify-between p-7 sm:p-10">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-[.22em] text-[#d9f36a]">Prochain événement</p>
                      <h3 className="mt-4 text-3xl font-black leading-tight tracking-[-.05em] sm:text-4xl">{featured.title}</h3>
                      <p className="mt-4 text-sm text-white/60">{formatDate(featured.startsAt)} · {featured.city}</p>
                      <p className="mt-2 text-sm text-white/60">{featured.venue}</p>
                    </div>
                    <div className="mt-9 flex flex-wrap items-end justify-between gap-4 border-t border-white/10 pt-6">
                      <div><p className="text-[10px] font-bold uppercase tracking-widest text-white/45">À partir de</p><p className="mt-1 text-2xl font-black">{featured.ticketTypes[0] ? formatPrice(featured.ticketTypes[0].price, featured.currency) : "Prix à confirmer"}</p></div>
                      <Link href={`/events/${featured.slug}`} className="rounded-full bg-white px-5 py-3 text-xs font-black text-[#111326] transition hover:bg-[#d9f36a]">Voir les billets ↗</Link>
                    </div>
                  </div>
                </article>
              )}

              {remainingEvents.length > 0 && (
                <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {remainingEvents.map((event) => (
                    <article key={event.id} className="group overflow-hidden rounded-[1.6rem] border border-slate-200 bg-white transition duration-300 hover:-translate-y-1 hover:border-violet-200 hover:shadow-xl hover:shadow-violet-950/5">
                      <Link href={`/events/${event.slug}`} className="block">
                        <div className="relative h-52 overflow-hidden bg-gradient-to-br from-violet-700 to-fuchsia-600">
                          {event.coverImage ? <Image src={event.coverImage} alt={`Affiche de ${event.title}`} fill sizes="(max-width: 768px) 100vw, 33vw" className="object-cover transition duration-700 group-hover:scale-105" /> : <div className="absolute inset-0 flex items-end p-6"><span className="text-3xl font-black tracking-tight text-white">{event.title}</span></div>}
                          <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1.5 text-[9px] font-black uppercase tracking-widest text-violet-800">Événement</span>
                        </div>
                        <div className="p-5">
                          <p className="text-[10px] font-black uppercase tracking-[.16em] text-violet-700">{formatDate(event.startsAt)}</p>
                          <h3 className="mt-2 line-clamp-2 text-xl font-black leading-tight tracking-[-.035em] text-[#111326]">{event.title}</h3>
                          <p className="mt-2 text-xs text-slate-500">{event.venue} · {event.city}</p>
                          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                            <div><p className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Dès</p><p className="mt-1 text-base font-black text-[#111326]">{event.ticketTypes[0] ? formatPrice(event.ticketTypes[0].price, event.currency) : "À confirmer"}</p></div>
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f1efff] text-lg font-bold text-violet-700 transition group-hover:bg-violet-700 group-hover:text-white">↗</span>
                          </div>
                        </div>
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section id="about" className="scroll-mt-24 border-y border-slate-200 bg-white py-12">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 sm:px-8 md:grid-cols-3">
          <div><p className="text-sm font-black text-violet-700">01 / DÉCOUVRIR</p><h3 className="mt-2 text-lg font-black">Les événements qui comptent.</h3><p className="mt-2 text-sm leading-6 text-slate-500">Un espace pour repérer les sorties et expériences à ne pas manquer.</p></div>
          <div><p className="text-sm font-black text-violet-700">02 / RÉSERVER</p><h3 className="mt-2 text-lg font-black">Un parcours simple et clair.</h3><p className="mt-2 text-sm leading-6 text-slate-500">Choisissez votre tarif et retrouvez les informations de votre commande.</p></div>
          <div><p className="text-sm font-black text-violet-700">03 / PROFITER</p><h3 className="mt-2 text-lg font-black">Un billet, une entrée.</h3><p className="mt-2 text-sm leading-6 text-slate-500">Présentez votre billet numérique à l'entrée de l'événement.</p></div>
        </div>
      </section>

      <section id="organizers" className="scroll-mt-24 px-5 py-20 sm:px-8 sm:py-24">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-[#111326] px-7 py-12 text-white sm:px-12 sm:py-16 lg:px-16">
          <div aria-hidden="true" className="absolute -right-24 -top-32 h-96 w-96 rounded-full border-[54px] border-violet-500/20" />
          <div aria-hidden="true" className="absolute bottom-0 right-1/4 h-2 w-40 rounded-full bg-[#d9f36a]" />
          <div className="relative grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="max-w-3xl">
              <p className="text-[10px] font-black uppercase tracking-[.24em] text-[#d9f36a]">Pour les organisateurs</p>
              <h2 className="mt-5 text-4xl font-black leading-[1.02] tracking-[-.06em] sm:text-6xl">Vous créez l'événement.<br /><span className="text-violet-300">On s'occupe du reste.</span></h2>
              <p className="mt-6 max-w-xl text-sm leading-7 text-white/60 sm:text-base">Publiez vos événements, gérez vos tarifs, suivez vos ventes et contrôlez les entrées depuis un seul espace.</p>
            </div>
            <Link href="/organizer" className="inline-flex w-fit items-center gap-3 rounded-full bg-[#d9f36a] px-7 py-4 text-sm font-black text-[#111326] transition hover:-translate-y-1 hover:bg-white">Accéder à l'espace pro <span aria-hidden="true">↗</span></Link>
          </div>
        </div>
      </section>

      <footer className="bg-[#111326] px-5 py-10 text-white sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div><Link href="/" className="text-xl font-black tracking-[-.06em]"><span className="text-violet-300">RO</span> TICKETS<span className="text-orange-400">.</span></Link><p className="mt-2 text-xs text-white/45">La billetterie qui rassemble en Afrique de l'Ouest.</p></div>
          <div className="flex flex-wrap gap-5 text-xs font-semibold text-white/60"><Link href="/login" className="hover:text-white">Connexion</Link><Link href="/register" className="hover:text-white">Créer un compte</Link><Link href="/organizer" className="hover:text-white">Espace organisateur</Link></div>
          <p className="text-xs text-white/35">© {new Date().getFullYear()} RO TICKETS</p>
        </div>
      </footer>
    </main>
  );
}
