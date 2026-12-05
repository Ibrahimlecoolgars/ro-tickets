const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validate and normalize a cash-sale request before any database work.
 * Returns a stable, typed payload or a machine-readable validation error.
 */
export function parseCashSaleInput(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "INCOMPLETE" };
  }

  const input = value;
  const eventId = typeof input.eventId === "string" ? input.eventId.trim() : "";
  const requestId = typeof input.requestId === "string" ? input.requestId.trim() : "";
  const rawAmbassadorCode = input.ambassadorCode;
  const ambassadorCode = typeof rawAmbassadorCode === "string" ? rawAmbassadorCode.trim().toUpperCase() : "";
  const customer = input.customer;
  if (rawAmbassadorCode !== undefined && rawAmbassadorCode !== null && (typeof rawAmbassadorCode !== "string" || !/^RO[A-F0-9]{10}$/.test(ambassadorCode))) {
    return { ok: false, error: "AMBASSADOR_INVALID" };
  }
  const rawItems = input.items;

  if (
    !eventId ||
    input.cashReceived !== true ||
    !UUID_PATTERN.test(requestId) ||
    !customer ||
    typeof customer !== "object" ||
    Array.isArray(customer) ||
    !Array.isArray(rawItems) ||
    rawItems.length < 1 ||
    rawItems.length > 20
  ) {
    return { ok: false, error: "INCOMPLETE" };
  }

  const phoneE164 = typeof customer.phoneE164 === "string" ? customer.phoneE164.trim() : "";
  const fullName = typeof customer.fullName === "string" ? customer.fullName.trim() : "";
  const email = typeof customer.email === "string" ? customer.email.trim().toLowerCase() : "";
  if (
    !PHONE_PATTERN.test(phoneE164) ||
    fullName.length > 120 ||
    email.length > 254 ||
    (email && !EMAIL_PATTERN.test(email))
  ) {
    return { ok: false, error: "CUSTOMER_INVALID" };
  }

  const items = [];
  const seen = new Set();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { ok: false, error: "ITEM_INVALID" };
    }
    const ticketTypeId = typeof raw.ticketTypeId === "string" ? raw.ticketTypeId.trim() : "";
    const quantity = raw.quantity;
    if (
      !ticketTypeId ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 20 ||
      seen.has(ticketTypeId)
    ) {
      return { ok: false, error: "ITEM_INVALID" };
    }
    seen.add(ticketTypeId);
    items.push({ ticketTypeId, quantity });
  }

  return {
    ok: true,
    value: {
      eventId,
      requestId,
      customer: { phoneE164, fullName, email },
      items,
      ambassadorCode: ambassadorCode || null,
      reference: `RT-${requestId}`,
    },
  };
}
