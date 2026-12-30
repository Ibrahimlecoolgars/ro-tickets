import { NextResponse } from "next/server";
import { authorizeAdminPermission } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";
import { expireWaveCheckout } from "@/src/lib/payments/wave";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const access = await authorizeAdminPermission("SUPPORT_MANAGE", request);
  if ("response" in access) return access.response;

  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Requête invalide." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const input = body as Record<string, unknown>;
  const orderId = input.orderId;
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (typeof orderId !== "string" || !orderId || reason.length < 5 || reason.length > 300) {
    return NextResponse.json({ error: "Commande et motif (5 à 300 caractères) requis." }, { status: 400 });
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payment: true },
  });
  if (!order || !order.payment) return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
  const paymentId = order.payment.id;
  if (order.status !== "PENDING" || order.payment.status !== "PENDING") {
    return NextResponse.json({ error: "Seules les commandes en attente peuvent être annulées." }, { status: 409 });
  }

  if (order.payment.provider === "WAVE") {
    if (!order.payment.providerReference) {
      return NextResponse.json({ error: "La session Wave n’est pas identifiée; vérifie son état auprès de Wave avant de libérer le stock." }, { status: 409 });
    }
    try {
      await expireWaveCheckout(order.payment.providerReference);
    } catch (error) {
      console.error("Annulation Wave refusée ou non confirmée :", error);
      return NextResponse.json({ error: error instanceof Error ? error.message : "Wave n’a pas confirmé l’annulation." }, { status: 502 });
    }
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      // Lock in the same order as the Wave webhook (Payment, then Order).
      // This prevents the cancellation path from inverting the webhook lock order.
      await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${paymentId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
      const current = await tx.order.findUnique({ where: { id: order.id }, include: { payment: true } });
      if (!current?.payment) return "not-found" as const;
      if (current.status !== "PENDING" || current.payment.status !== "PENDING") return "changed" as const;
      const now = new Date();
      const orderUpdate = await tx.order.updateMany({
        where: { id: current.id, status: "PENDING" },
        data: { status: "FAILED", expiresAt: now },
      });
      const paymentUpdate = await tx.payment.updateMany({
        where: { id: current.payment.id, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
      if (orderUpdate.count !== 1 || paymentUpdate.count !== 1) throw new Error("ORDER_STATE_CHANGED");
      await tx.auditLog.create({
        data: {
          actorId: access.user.id,
          action: "PENDING_ORDER_CANCELLED",
          entityType: "Order",
          entityId: current.id,
          metadata: { reference: current.reference, reason, provider: current.payment.provider },
        },
      });
      return "cancelled" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "not-found") return NextResponse.json({ error: "Commande introuvable." }, { status: 404 });
    if (outcome === "changed") return NextResponse.json({ error: "La commande a changé d’état; vérifie son statut." }, { status: 409 });
    return NextResponse.json({ ok: true, message: "Commande annulée et réservation libérée." });
  } catch (error) {
    console.error("Erreur d’annulation de commande :", error);
    return NextResponse.json({ error: "Annulation non enregistrée. Vérifie l’état de la commande avant de réessayer." }, { status: 500 });
  }
}
