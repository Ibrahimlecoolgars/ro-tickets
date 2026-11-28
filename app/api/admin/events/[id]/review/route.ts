import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authorizeAdminPermission } from "@/lib/admin-permissions";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const access = await authorizeAdminPermission("EVENTS_REVIEW", request);
  if ("response" in access) return access.response;

  try {
    const { id } = await context.params;
    const body = await request.json();

    const action = body.action;
    const reason =
      typeof body.reason === "string" ? body.reason.trim() : "";

    if (action !== "APPROVE" && action !== "REJECT") {
      return NextResponse.json(
        { error: "Action invalide." },
        { status: 400 }
      );
    }

    if (action === "REJECT" && !reason) {
      return NextResponse.json(
        { error: "Le motif du refus est obligatoire." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.event.updateMany({
        where: {
          id,
          status: "PENDING_REVIEW",
        },
        data: {
          status: action === "APPROVE" ? "PUBLISHED" : "REJECTED",
          rejectionReason: action === "REJECT" ? reason : null,
          reviewedAt: new Date(),
          reviewedBy: access.user.id,
        },
      });

      if (updated.count > 0) {
        await tx.auditLog.create({
          data: {
            actorId: access.user.id,
            action: action === "APPROVE" ? "EVENT_APPROVED" : "EVENT_REJECTED",
            entityType: "Event",
            entityId: id,
            metadata: action === "REJECT" ? { reason } : undefined,
          },
        });
      }

      return updated;
    });

    if (result.count === 0) {
      return NextResponse.json(
        { error: "Événement introuvable ou déjà examiné." },
        { status: 409 }
      );
    }

    const event = await prisma.event.findUnique({
      where: { id },
    });

    return NextResponse.json({
      message:
        action === "APPROVE"
          ? "Événement approuvé."
          : "Événement refusé.",
      event,
    });
  } catch (error) {
    console.error("Erreur de validation :", error);

    return NextResponse.json(
      { error: "Impossible de traiter cet événement." },
      { status: 500 }
    );
  }
}
