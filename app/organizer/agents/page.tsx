import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { EventAgentManager } from "./event-agent-manager";

export default async function EventAgentsPage() {
  const user = await requirePageRole(["ORGANIZER", "ADMIN"]);
  const events = await prisma.event.findMany({
    where: user.role === "ADMIN" ? {} : { organizerId: user.id },
    select: { id: true, title: true, status: true, startsAt: true },
    orderBy: { startsAt: "desc" },
  });
  return (
    <main className="min-h-screen bg-[#f7f7fb] px-5 py-10 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-3xl">
        <Link href="/organizer" className="text-sm font-bold text-violet-700">← Tableau de bord</Link>
        <p className="mt-10 text-xs font-black uppercase tracking-[.2em] text-violet-700">RO TICKETS · ÉQUIPE</p>
        <h1 className="mt-2 text-4xl font-black">Agents de contrôle</h1>
        <p className="mt-3 max-w-2xl leading-7 text-slate-600">Assigne un compte contrôleur à un événement. L’accès s’arrête dès la révocation de l’agent ou de son appareil hors ligne.</p>
        {events.length ? <EventAgentManager events={events.map((event) => ({
          id: event.id,
          title: event.title,
          status: event.status,
          startsAt: event.startsAt.toISOString(),
        }))} /> : <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8">Aucun événement accessible.</div>}
      </div>
    </main>
  );
}
