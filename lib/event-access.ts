import { prisma } from "@/lib/prisma";

type EventAccessUser = { id: string; role?: string | null };

export async function canAccessPublishedEvent(user: EventAccessUser, eventId: string) {
  if (user.role === "ADMIN") {
    return Boolean(await prisma.event.findFirst({ where: { id: eventId, status: "PUBLISHED" }, select: { id: true } }));
  }
  if (user.role === "ORGANIZER") {
    return Boolean(await prisma.event.findFirst({ where: { id: eventId, status: "PUBLISHED", organizerId: user.id }, select: { id: true } }));
  }
  if (user.role === "SCANNER") {
    return Boolean(await prisma.eventAgent.findFirst({
      where: { eventId, userId: user.id, revokedAt: null, event: { status: "PUBLISHED" } },
      select: { id: true },
    }));
  }
  return false;
}
