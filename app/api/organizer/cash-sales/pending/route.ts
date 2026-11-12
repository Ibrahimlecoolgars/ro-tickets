import { NextResponse } from "next/server";
import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const access = await authorizeApiRole(["ORGANIZER", "ADMIN"], request);
  if ("response" in access) return access.response;
  const now = new Date();
  const orders = await prisma.order.findMany({
    where: {
      status: "PENDING",
      expiresAt: { gt: now },
      payment: { is: { provider: "CASH", status: "PENDING" } },
      items: { some: { ticketType: { event: access.user.role === "ADMIN" ? {} : { organizerId: access.user.id } } } },
    },
    select: {
      id: true,
      reference: true,
      total: true,
      currency: true,
      createdAt: true,
      expiresAt: true,
      customer: { select: { fullName: true, phoneE164: true } },
      items: { select: { quantity: true, unitPrice: true, ticketType: { select: { name: true, event: { select: { id: true, title: true, organizerId: true } } } } } },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  const scoped = orders.filter((order) =>
    access.user.role === "ADMIN" || order.items.every((item) => item.ticketType.event.organizerId === access.user.id)
  );
  return NextResponse.json({ orders: scoped });
}
