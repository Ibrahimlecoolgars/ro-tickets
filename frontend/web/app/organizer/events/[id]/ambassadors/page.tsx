import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { AmbassadorsManager } from "./ambassadors-manager";

export const dynamic = "force-dynamic";

export default async function EventAmbassadorsPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageRole(["ORGANIZER", "ADMIN"]);
  const { id } = await params;
  const event = await prisma.event.findFirst({
    where: { id, ...(user.role === "ADMIN" ? {} : { organizerId: user.id }) },
    select: { id: true, title: true, slug: true, currency: true },
  });
  if (!event) notFound();

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <Link href={`/organizer/events/${event.id}`} className="text-sm font-semibold text-violet-700 hover:text-violet-900">
          ← Retour à l’événement
        </Link>
        <header className="mt-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-xs font-black uppercase tracking-[.2em] text-violet-600">RO GROWTH · RO AMBASSADORS</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">Ambassadeurs</h1>
          <p className="mt-2 text-sm text-slate-600">{event.title} · Crée des liens de recommandation et suis les ventes attribuées.</p>
        </header>
        <AmbassadorsManager eventId={event.id} eventSlug={event.slug} currency={event.currency} />
      </div>
    </main>
  );
}
