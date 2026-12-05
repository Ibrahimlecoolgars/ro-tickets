import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { SignOutButton } from "@/app/organizer/sign-out-button";
import { CheckInForm } from "./check-in-form";

export default async function CheckInPage() {
  const user = await requirePageRole(["ORGANIZER", "SCANNER", "ADMIN"]);
  const events = await prisma.event.findMany({
    where: {
      status: "PUBLISHED",
      ...(user.role === "ADMIN" ? {} : user.role === "SCANNER"
        ? { agents: { some: { userId: user.id, revokedAt: null } } }
        : { organizerId: user.id }),
    },
    select: { id: true, title: true, startsAt: true, city: true },
    orderBy: { startsAt: "desc" },
  });

  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-4">
          {user.role === "SCANNER" ? <span className="text-sm font-bold text-violet-700">Espace contrôleur</span> : <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>}
          <SignOutButton />
        </div>
        <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-violet-700">RO TICKETS · ACCUEIL</p>
        <h1 className="mt-2 text-4xl font-black">Contrôler un billet</h1>
        <p className="mt-3 max-w-2xl leading-7 text-slate-600">
          Choisis l’événement, puis scanne le QR ou saisis le code du billet. Le contrôle est enregistré immédiatement et un billet déjà utilisé sera refusé.
        </p>

        {events.length ? (
          <CheckInForm events={events.map((event) => ({
            ...event,
            startsAt: event.startsAt.toISOString(),
          }))} />
        ) : (
          <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-xl font-bold">Aucun événement accessible</h2>
            <p className="mt-2 text-sm text-slate-600">Les événements auxquels tu as accès apparaîtront ici.</p>
          </div>
        )}
      </div>
    </main>
  );
}
