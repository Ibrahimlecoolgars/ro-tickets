import { prisma } from "@/lib/prisma";
import { waveAdapter } from "@/src/lib/payments/wave";

const INITIATION_LEASE_MS = 60_000;

type WaveInitiationResult =
  | { kind: "ready"; checkoutUrl: string }
  | { kind: "retry_later"; retryAfterSeconds: number }
  | { kind: "unavailable" };

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export async function initiateWaveOrder(orderId: string): Promise<WaveInitiationResult> {
  const claim = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "Payment" WHERE "orderId" = ${orderId} FOR UPDATE
    `;
    if (!locked.length) return { kind: "unavailable" as const };

    const payment = await tx.payment.findUnique({
      where: { orderId },
      select: { id: true, status: true, provider: true, rawEvent: true },
    });
    if (!payment || payment.provider !== "WAVE" || payment.status !== "PENDING") {
      return { kind: "unavailable" as const };
    }

    const state = objectValue(payment.rawEvent);
    if (typeof state.checkoutUrl === "string") {
      return { kind: "ready" as const, checkoutUrl: state.checkoutUrl };
    }

    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { status: true, reference: true, total: true, currency: true, expiresAt: true },
    });
    const now = new Date();
    if (
      !order ||
      order.status !== "PENDING" ||
      !order.expiresAt ||
      order.expiresAt <= now
    ) {
      return { kind: "unavailable" as const };
    }

    const priorAttempt = typeof state.waveInitiationAttemptAt === "string"
      ? Date.parse(state.waveInitiationAttemptAt)
      : Number.NaN;
    if (Number.isFinite(priorAttempt) && now.getTime() - priorAttempt < INITIATION_LEASE_MS) {
      const remaining = Math.ceil((INITIATION_LEASE_MS - (now.getTime() - priorAttempt)) / 1000);
      return { kind: "retry_later" as const, retryAfterSeconds: Math.max(1, remaining) };
    }

    await tx.payment.update({
      where: { id: payment.id },
      data: { rawEvent: { waveInitiationAttemptAt: now.toISOString() } },
    });
    return {
      kind: "claimed" as const,
      paymentId: payment.id,
      reference: order.reference,
      amount: order.total,
      currency: order.currency,
    };
  }, { isolationLevel: "ReadCommitted" });

  if (claim.kind !== "claimed") return claim;

  const appUrl = process.env.APP_URL;
  if (!appUrl || new URL(appUrl).protocol !== "https:") {
    throw new Error("Wave nécessite une URL publique HTTPS dans APP_URL.");
  }
  const checkout = await waveAdapter.initiate({
    orderId: claim.reference,
    amount: claim.amount,
    currency: claim.currency,
    customerPhone: "",
    returnUrl: `${appUrl}/checkout/status?reference=${encodeURIComponent(claim.reference)}`,
  });

  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Payment" WHERE "id" = ${claim.paymentId} FOR UPDATE`;
    const current = await tx.payment.findUnique({
      where: { id: claim.paymentId },
      select: { status: true, providerReference: true },
    });
    if (!current) throw new Error("Paiement introuvable après création de la session Wave.");
    if (current.providerReference && current.providerReference !== checkout.providerReference) {
      throw new Error("Deux sessions Wave sont associées à cette commande; réconciliation requise.");
    }
    await tx.payment.update({
      where: { id: claim.paymentId },
      data: {
        providerReference: checkout.providerReference,
        ...(current.status === "PENDING" ? { rawEvent: { checkoutUrl: checkout.checkoutUrl } } : {}),
      },
    });
  });

  return { kind: "ready", checkoutUrl: checkout.checkoutUrl };
}
