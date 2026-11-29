import { createHmac } from "node:crypto";

export function createCheckoutFingerprint(input, secret) {
  if (!secret || secret.length < 32) {
    throw new Error("A server secret of at least 32 characters is required.");
  }
  const canonical = {
    eventId: input.eventId,
    method: input.method,
    customer: {
      phoneE164: input.customer.phoneE164,
      fullName: input.customer.fullName,
      email: input.customer.email,
    },
    items: [...input.items]
      .map((item) => ({ ticketTypeId: item.ticketTypeId, quantity: item.quantity }))
      .sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId)),
  };
  // Keep fingerprints for pre-ambassador orders backward-compatible when no
  // referral code is supplied, while binding any supplied code to the request.
  if (input.ambassadorCode) canonical.ambassadorCode = input.ambassadorCode;
  return createHmac("sha256", secret)
    .update(JSON.stringify(canonical))
    .digest("hex");
}
