import type { Request, Response } from "express";
import { prisma } from "../configuration/base-donnees.js";
import { repondreErreur, repondreSucces } from "../vues/reponse-json.js";

type SessionUtilisateur = { user: { id: string; role?: string } };

export async function obtenirSyntheseOrganisateur(_requete: Request, reponse: Response) {
  const session = reponse.locals.session as SessionUtilisateur | null | undefined;
  if (!session?.user) {
    return repondreErreur(reponse, "AUTHENTIFICATION_REQUISE", "Authentification requise.", 401);
  }

  const estAdministrateur = session.user.role === "ADMIN";
  const filtreEvenement = estAdministrateur ? {} : { organizerId: session.user.id };
  const filtreBillet = { ticketType: { event: filtreEvenement } };
  const maintenant = new Date();
  const debutPeriode = new Date(maintenant);
  debutPeriode.setDate(debutPeriode.getDate() - 89);
  debutPeriode.setHours(0, 0, 0, 0);

  const [
    evenements,
    nombreEvenements,
    nombreEvenementsAVenir,
    billetsVendus,
    billetsUtilises,
    revenus,
    ventesJournalieres,
  ] = await Promise.all([
    prisma.event.findMany({
      where: filtreEvenement,
      include: { ticketTypes: { select: { quantity: true, sold: true } } },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.event.count({ where: filtreEvenement }),
    prisma.event.count({
      where: { ...filtreEvenement, status: "PUBLISHED", startsAt: { gte: maintenant } },
    }),
    prisma.ticket.count({
      where: { ...filtreBillet, status: { in: ["VALID", "USED"] } },
    }),
    prisma.ticket.count({ where: { ...filtreBillet, status: "USED" } }),
    prisma.$queryRaw<Array<{ currency: string; total: bigint | null }>>`
      SELECT event."currency" AS currency,
             SUM(order_item."unitPrice" * order_item."quantity") AS total
      FROM "OrderItem" AS order_item
      INNER JOIN "Order" AS orders ON orders."id" = order_item."orderId"
      INNER JOIN "TicketType" AS ticket_type ON ticket_type."id" = order_item."ticketTypeId"
      INNER JOIN "Event" AS event ON event."id" = ticket_type."eventId"
      WHERE orders."status" = 'PAID'
        AND (${estAdministrateur}::boolean OR event."organizerId" = ${session.user.id})
      GROUP BY event."currency"
      ORDER BY event."currency"
    `,
    prisma.$queryRaw<Array<{ day: string; ticketCount: bigint; orderCount: bigint }>>`
      SELECT
        to_char((orders."createdAt" AT TIME ZONE 'Africa/Dakar')::date, 'YYYY-MM-DD') AS day,
        COALESCE(SUM(order_item."quantity"), 0)::bigint AS "ticketCount",
        COUNT(DISTINCT orders."id")::bigint AS "orderCount"
      FROM "OrderItem" AS order_item
      INNER JOIN "Order" AS orders ON orders."id" = order_item."orderId"
      INNER JOIN "TicketType" AS ticket_type ON ticket_type."id" = order_item."ticketTypeId"
      INNER JOIN "Event" AS event ON event."id" = ticket_type."eventId"
      WHERE orders."status" = 'PAID'
        AND orders."createdAt" >= ${debutPeriode}
        AND (${estAdministrateur}::boolean OR event."organizerId" = ${session.user.id})
      GROUP BY (orders."createdAt" AT TIME ZONE 'Africa/Dakar')::date
      ORDER BY (orders."createdAt" AT TIME ZONE 'Africa/Dakar')::date
    `,
  ]);

  const jours = Array.from({ length: 90 }, (_, index) => {
    const date = new Date(Date.UTC(
      maintenant.getUTCFullYear(),
      maintenant.getUTCMonth(),
      maintenant.getUTCDate() - 89 + index,
    ));
    const jour = date.toISOString().slice(0, 10);
    const point = ventesJournalieres.find((ligne) => ligne.day === jour);
    return {
      day: jour,
      ticketCount: Number(point?.ticketCount ?? 0),
      orderCount: Number(point?.orderCount ?? 0),
    };
  });

  reponse.setHeader("Cache-Control", "private, no-store");
  return repondreSucces(reponse, {
    stats: {
      eventCount: nombreEvenements,
      upcomingEventCount: nombreEvenementsAVenir,
      soldTicketCount: billetsVendus,
      usedTicketCount: billetsUtilises,
      scanRate: billetsVendus ? Math.round((billetsUtilises / billetsVendus) * 100) : 0,
    },
    revenue: revenus.map((ligne) => ({
      currency: ligne.currency,
      amount: (ligne.total ?? BigInt(0)).toString(),
    })),
    events: evenements,
    dailySales: jours,
    generatedAt: maintenant.toISOString(),
  });
}
