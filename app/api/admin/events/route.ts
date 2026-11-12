import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeAdminPermission } from "@/lib/admin-permissions";

export const runtime = "nodejs";

export async function GET() {
  const access = await authorizeAdminPermission("EVENTS_REVIEW");
  if ("response" in access) return access.response;

  try {
    const [events, pending, approved, rejected] = await Promise.all([
      prisma.event.findMany({
        where: { status: "PENDING_REVIEW" },
        include: {
          ticketTypes: true,
          organizer: {
            select: {
              fullName: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.event.count({
        where: { status: "PENDING_REVIEW" },
      }),
      prisma.event.count({
        where: { status: "PUBLISHED" },
      }),
      prisma.event.count({
        where: { status: "REJECTED" },
      }),
    ]);

    return NextResponse.json({
      events,
      stats: { pending, approved, rejected },
    });
  } catch (error) {
    console.error("Erreur de récupération des événements :", error);
    return NextResponse.json(
      { error: "Impossible de récupérer les événements." },
      { status: 500 }
    );
  }
}
