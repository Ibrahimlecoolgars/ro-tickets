import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createCheckoutFingerprint } from "@/src/lib/payments/checkout-fingerprint.mjs";
import { initiateWaveOrder } from "@/src/lib/payments/checkout-session";
import { calculateTicketInventory } from "@/src/lib/tickets/inventory.mjs";

export const runtime = "nodejs";

type CheckoutLine = { ticketTypeId: string; quantity: number };
type TicketRow = { id: string; name: string; price: number; quantity: number; sold: number; salesStart: Date | null; salesEnd: Date | null };

function matchesLegacyIntent(
  previous: {
    payment: { provider: string } | null;
    customer: { phoneE164: string } | null;
    items: Array<{ ticketTypeId: string; quantity: number; ticketType: { eventId: string } }>;
    ambassadorId: string | null;
  },
  input: { method: string; eventId: string; phoneE164: string; items: CheckoutLine[]; ambassadorId: string | null },
) {
  if (
    previous.payment?.provider !== input.method ||
    previous.customer?.phoneE164 !== input.phoneE164 ||
    previous.ambassadorId !== input.ambassadorId ||
    previous.items.length !== input.items.length ||
    previous.items.some((item) => item.ticketType.eventId !== input.eventId)
  ) return false;

  const storedItems = [...previous.items]
    .map(({ ticketTypeId, quantity }) => ({ ticketTypeId, quantity }))
    .sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
  const requestedItems = [...input.items]
    .map(({ ticketTypeId, quantity }) => ({ ticketTypeId, quantity }))
    .sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
  return storedItems.every((item, index) =>
    item.ticketTypeId === requestedItems[index].ticketTypeId &&
    item.quantity === requestedItems[index].quantity
  );
}

export async function POST(request: Request) {
  const expectedOrigin = process.env.APP_URL;
  const origin = request.headers.get("origin");
  if (origin && expectedOrigin && new URL(origin).origin !== new URL(expectedOrigin).origin) {
    return NextResponse.json({ error: "Origine de requête non autorisée." }, { status: 403 });
  }

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  const input = body as Record<string, unknown>;
  const requestId = input.requestId;
  const eventId = input.eventId;
  const method = input.method;
  const customer = input.customer;
  const rawItems = input.items;
  const rawAmbassadorCode = input.ambassadorCode;
  const ambassadorCode = typeof rawAmbassadorCode === "string" ? rawAmbassadorCode.trim().toUpperCase() : "";
  if (rawAmbassadorCode !== undefined && rawAmbassadorCode !== null && (typeof rawAmbassadorCode !== "string" || !/^RO[A-F0-9]{10}$/.test(ambassadorCode))) {
    return NextResponse.json({ error: "Code ambassadeur invalide." }, { status: 400 });
  }
  if ((method !== "WAVE" && method !== "CASH") ||
    typeof requestId !== "string" || !/^[0-9a-f-]{36}$/i.test(requestId) ||
    typeof eventId !== "string" || !eventId || !customer || typeof customer !== "object" ||
    !Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 20) {
    return NextResponse.json({ error: "Informations de commande incomplètes." }, { status: 400 });
  }
  if (method === "WAVE" && !process.env.WAVE_API_KEY) {
    return NextResponse.json({ error: "Le paiement Wave n’est pas encore activé pour cette boutique." }, { status: 503 });
  }
  if (method === "WAVE" && (!expectedOrigin || new URL(expectedOrigin).protocol !== "https:")) {
    return NextResponse.json({ error: "Le paiement Wave exige une URL publique HTTPS configurée." }, { status: 503 });
  }
  const customerInput = customer as Record<string, unknown>;
  const phoneE164 = typeof customerInput.phoneE164 === "string" ? customerInput.phoneE164.trim() : "";
  const fullName = typeof customerInput.fullName === "string" ? customerInput.fullName.trim() : "";
  const email = typeof customerInput.email === "string" ? customerInput.email.trim().toLowerCase() : "";
  if (!/^\+[1-9]\d{7,14}$/.test(phoneE164) || fullName.length > 120 || email.length > 254 ||
    (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return NextResponse.json({ error: "Vérifie le nom, le téléphone et l’adresse e-mail." }, { status: 400 });
  }

  const items: CheckoutLine[] = [];
  const seen = new Set<string>();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") return NextResponse.json({ error: "Tarif invalide." }, { status: 400 });
    const line = raw as Record<string, unknown>;
    if (typeof line.ticketTypeId !== "string" || !line.ticketTypeId ||
      !Number.isSafeInteger(line.quantity) || Number(line.quantity) < 1 || Number(line.quantity) > 10 ||
      seen.has(line.ticketTypeId)) return NextResponse.json({ error: "Vérifie les tarifs et quantités." }, { status: 400 });
    seen.add(line.ticketTypeId);
    items.push({ ticketTypeId: line.ticketTypeId, quantity: Number(line.quantity) });
  }

  const ambassador = ambassadorCode
    ? await prisma.eventAmbassador.findFirst({
        where: { eventId, referralCode: ambassadorCode },
        select: { id: true, status: true },
      })
    : null;

  let requestFingerprint: string;
  try {
    requestFingerprint = createCheckoutFingerprint({
      eventId,
      method,
      customer: { phoneE164, fullName, email },
      items,
      ambassadorCode: ambassadorCode || undefined,
    }, process.env.BETTER_AUTH_SECRET);
  } catch {
    return NextResponse.json({ error: "Configuration sécurisée de commande indisponible." }, { status: 503 });
  }

  const reference = `RT-${requestId}`;
  const previous = await prisma.order.findUnique({
    where: { reference },
    include: {
      payment: { select: { provider: true, providerReference: true, rawEvent: true } },
      customer: { select: { phoneE164: true } },
      items: { select: { ticketTypeId: true, quantity: true, ticketType: { select: { eventId: true } } } },
    },
  });
  if (ambassadorCode && (!ambassador || (ambassador.status !== "ACTIVE" && previous?.ambassadorId !== ambassador.id))) {
    return NextResponse.json({ error: "Ce code ambassadeur n’est pas actif pour cet événement." }, { status: 409 });
  }
  if (previous) {
    const matchesRequest = previous.requestFingerprint
      ? previous.requestFingerprint === requestFingerprint
      : matchesLegacyIntent(previous, { method, eventId, phoneE164, items, ambassadorId: ambassador?.id ?? null });
    if (!matchesRequest) {
      return NextResponse.json(
        { error: "Cette référence correspond à un autre panier ou à d’autres coordonnées. Vérifie les éléments utilisés lors de ta première tentative pour reprendre cette commande.", code: "IDEMPOTENCY_CONFLICT" },
        { status: 409 },
      );
    }
    if (!previous.requestFingerprint) {
      await prisma.order.updateMany({
        where: { id: previous.id, requestFingerprint: null },
        data: { requestFingerprint },
      });
    }
    if (method === "CASH" && previous.status === "PENDING" && previous.payment?.provider === "CASH") {
      return NextResponse.json({ reference, statusUrl: `/checkout/status?reference=${encodeURIComponent(reference)}`, expiresAt: previous.expiresAt });
    }
    if (previous.status === "PENDING" && previous.payment?.provider === "WAVE") {
      try {
        const result = await initiateWaveOrder(previous.id);
        if (result.kind === "ready") {
          return NextResponse.json({ reference, checkoutUrl: result.checkoutUrl, expiresAt: previous.expiresAt });
        }
        if (result.kind === "retry_later") {
          return NextResponse.json(
            { error: "La création du paiement est toujours en cours. Réessaie dans quelques instants.", retryAfterSeconds: result.retryAfterSeconds },
            { status: 503, headers: { "Retry-After": String(result.retryAfterSeconds) } },
          );
        }
      } catch (error) {
        console.error("Erreur de reprise de session Wave :", error);
        return NextResponse.json({ error: "La session Wave n’a pas pu être récupérée. Réessaie avec la même commande." }, { status: 502 });
      }
    }
    return NextResponse.json({ error: "Cette commande existe déjà; vérifie son statut avant de recommencer." }, { status: 409 });
  }

  try {
    const order = await prisma.$transaction(async (tx) => {
      const event = await tx.event.findFirst({ where: { id: eventId, status: "PUBLISHED" }, select: { id: true, currency: true, countryCode: true } });
      if (!event) throw new Error("EVENT_UNAVAILABLE");
      if (ambassador) {
        const activeAmbassador = await tx.eventAmbassador.findFirst({
          where: { id: ambassador.id, eventId, status: "ACTIVE" },
          select: { id: true },
        });
        if (!activeAmbassador) throw new Error("AMBASSADOR_INVALID");
      }

      const ticketRows: TicketRow[] = [];
      const now = new Date();
      for (const item of [...items].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId))) {
        const rows = await tx.$queryRaw<TicketRow[]>`
          SELECT "id", "name", "price", "quantity", "sold", "salesStart", "salesEnd"
          FROM "TicketType"
          WHERE "id" = ${item.ticketTypeId} AND "eventId" = ${event.id}
          FOR UPDATE
        `;
        const ticket = rows[0];
        if (!ticket) throw new Error("TICKET_TYPE_UNAVAILABLE");
        const reserved = await tx.orderItem.aggregate({
          where: { ticketTypeId: ticket.id, order: { status: "PENDING", expiresAt: { gt: now } } },
          _sum: { quantity: true },
        });
        const inventory = calculateTicketInventory({
          quantity: ticket.quantity,
          sold: ticket.sold,
          reserved: reserved._sum.quantity ?? 0,
          salesStart: ticket.salesStart,
          salesEnd: ticket.salesEnd,
          now,
        });
        if (inventory.remaining < item.quantity || !inventory.withinSalesWindow) {
          throw new Error("TICKETS_UNAVAILABLE");
        }
        ticketRows.push(ticket);
      }

      const lines = items.map((item) => ({ ...item, price: ticketRows.find((ticket) => ticket.id === item.ticketTypeId)!.price }));
      const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
      if (!Number.isSafeInteger(subtotal) || subtotal <= 0) throw new Error("TOTAL_INVALID");
      const customerRecord = await tx.customer.upsert({
        where: { phoneE164 },
        create: { phoneE164, fullName: fullName || null, email: email || null, countryCode: event.countryCode, source: "CHECKOUT" },
        update: { ...(fullName ? { fullName } : {}), ...(email ? { email } : {}) },
        select: { id: true },
      });
      const expiresAt = new Date(now.getTime() + 30 * 60 * 1000);
      return tx.order.create({
        data: {
          userId: null,
          customerId: customerRecord.id,
          reference,
          requestFingerprint,
          ambassadorId: ambassador?.id ?? null,
          status: "PENDING",
          currency: event.currency,
          subtotal,
          serviceFee: 0,
          total: subtotal,
          expiresAt,
          payment: { create: { provider: method, amount: subtotal, currency: event.currency, status: "PENDING" } },
          items: { create: lines.map((line) => ({ ticketTypeId: line.ticketTypeId, quantity: line.quantity, unitPrice: line.price })) },
        },
        select: { id: true, reference: true, total: true, currency: true, expiresAt: true },
      });
    }, { isolationLevel: "Serializable" });

    if (method === "CASH") {
      return NextResponse.json({
        reference: order.reference,
        statusUrl: `/checkout/status?reference=${encodeURIComponent(order.reference)}`,
        expiresAt: order.expiresAt,
      }, { status: 201 });
    }

    const checkout = await initiateWaveOrder(order.id);
    if (checkout.kind === "retry_later") {
      return NextResponse.json(
        { error: "La création du paiement est toujours en cours. Réessaie dans quelques instants.", retryAfterSeconds: checkout.retryAfterSeconds },
        { status: 503, headers: { "Retry-After": String(checkout.retryAfterSeconds) } },
      );
    }
    if (checkout.kind !== "ready") {
      return NextResponse.json({ error: "La commande a changé d’état avant le démarrage du paiement." }, { status: 409 });
    }
    return NextResponse.json({ reference: order.reference, checkoutUrl: checkout.checkoutUrl, expiresAt: order.expiresAt }, { status: 201 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "AMBASSADOR_INVALID") {
      return NextResponse.json({ error: "Ce code ambassadeur vient d’être désactivé. Actualise la page avant de réessayer." }, { status: 409 });
    }
    if (["EVENT_UNAVAILABLE", "TICKET_TYPE_UNAVAILABLE", "TICKETS_UNAVAILABLE"].includes(code)) {
      return NextResponse.json({ error: "Événement ou billets indisponibles aux quantités demandées." }, { status: 409 });
    }
    console.error("Erreur de création de commande :", error);
    return NextResponse.json({ error: "Le paiement n’a pas pu être initié. La réservation expire automatiquement après 30 minutes." }, { status: 502 });
  }
}
