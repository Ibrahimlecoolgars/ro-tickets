import { prisma } from "@/lib/prisma";

type ReportUser = { id: string; role?: string | null };

export async function getOrganizerSummary(user: ReportUser) {
  const isAdmin = user.role === "ADMIN";
  const eventFilter = isAdmin ? {} : { organizerId: user.id };
  const ticketFilter = { ticketType: { event: eventFilter } };
  const now = new Date();
  const periodStart = new Date(now);
  periodStart.setDate(periodStart.getDate() - 89);
  periodStart.setHours(0, 0, 0, 0);

  const [events, eventCount, upcomingEventCount, soldTicketCount, usedTicketCount, revenue, dailySales] =
    await Promise.all([
      prisma.event.findMany({
        where: eventFilter,
        include: { ticketTypes: { select: { quantity: true, sold: true } } },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      prisma.event.count({ where: eventFilter }),
      prisma.event.count({
        where: {
          ...eventFilter,
          status: "PUBLISHED",
          startsAt: { gte: now },
        },
      }),
      prisma.ticket.count({
        where: { ...ticketFilter, status: { in: ["VALID", "USED"] } },
      }),
      prisma.ticket.count({ where: { ...ticketFilter, status: "USED" } }),
      prisma.$queryRaw<Array<{ currency: string; total: bigint | null }>>`
        SELECT event."currency" AS currency,
               SUM(order_item."unitPrice" * order_item."quantity") AS total
        FROM "OrderItem" AS order_item
        INNER JOIN "Order" AS orders ON orders."id" = order_item."orderId"
        INNER JOIN "TicketType" AS ticket_type ON ticket_type."id" = order_item."ticketTypeId"
        INNER JOIN "Event" AS event ON event."id" = ticket_type."eventId"
        WHERE orders."status" = 'PAID'
          AND (${isAdmin}::boolean OR event."organizerId" = ${user.id})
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
          AND orders."createdAt" >= ${periodStart}
          AND (${isAdmin}::boolean OR event."organizerId" = ${user.id})
        GROUP BY (orders."createdAt" AT TIME ZONE 'Africa/Dakar')::date
        ORDER BY (orders."createdAt" AT TIME ZONE 'Africa/Dakar')::date
      `,
    ]);

  return {
    stats: {
      eventCount,
      upcomingEventCount,
      soldTicketCount,
      usedTicketCount,
      scanRate: soldTicketCount ? Math.round((usedTicketCount / soldTicketCount) * 100) : 0,
    },
    revenue,
    dailySales: Array.from({ length: 90 }, (_, index) => {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 89 + index));
      const day = date.toISOString().slice(0, 10);
      const point = dailySales.find((item) => item.day === day);
      return {
        day,
        ticketCount: Number(point?.ticketCount ?? 0),
        orderCount: Number(point?.orderCount ?? 0),
      };
    }),
    events,
    generatedAt: now,
  };
}
