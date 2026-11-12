import { prisma } from "@/lib/prisma";

type ReportUser = { id: string; role?: string | null };

export async function getOrganizerSummary(user: ReportUser) {
  const isAdmin = user.role === "ADMIN";
  const eventFilter = isAdmin ? {} : { organizerId: user.id };
  const ticketFilter = { ticketType: { event: eventFilter } };
  const now = new Date();

  const [events, eventCount, upcomingEventCount, soldTicketCount, usedTicketCount, revenue] =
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
    events,
    generatedAt: now,
  };
}
