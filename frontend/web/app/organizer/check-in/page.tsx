import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requirePageRole } from "@/lib/auth-guard";
import { CheckInForm } from "./check-in-form";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/ro-ui";
import { ScanLine } from "lucide-react";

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
    <main className="rt-page">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {user.role === "SCANNER" ? (
            <span className="text-xs font-bold text-slate-500">Espace contrôleur</span>
          ) : (
            <Link href="/organizer" className="text-xs font-bold text-violet-700 transition hover:text-violet-900">← Tableau de bord</Link>
          )}
          <Badge tone="neutral">Contrôle des billets</Badge>
        </div>

        <PageHeader
          className="mt-7"
          eyebrow="RO TICKETS · Accueil"
          title="Contrôler un billet"
          description="Choisissez l’événement, puis scannez le QR ou saisissez le code du billet. En ligne, le contrôle est confirmé immédiatement. Hors ligne, les contrôles restent provisoires jusqu’à leur synchronisation."
          action={<span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-700"><ScanLine size={22} aria-hidden="true" /></span>}
        />

        {events.length ? (
          <CheckInForm events={events.map((event) => ({
            ...event,
            startsAt: event.startsAt.toISOString(),
          }))} />
        ) : (
          <Card className="mt-8">
            <EmptyState
              icon={<ScanLine size={22} aria-hidden="true" />}
              title="Aucun événement accessible"
              description="Les événements publiés auxquels votre compte a accès apparaîtront ici."
            />
          </Card>
        )}
      </div>
    </main>
  );
}
