import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWaveWebhook(rawBody, signature, secret, now = Date.now()) {
  if (!secret || !signature) throw new Error("Wave webhook secret or signature is missing.");

  const parts = signature.split(",").map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith("t="))?.slice(2);
  const signatures = parts
    .filter((part) => part.startsWith("v1="))
    .map((part) => part.slice(3));

  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) {
    throw new Error("Invalid Wave webhook signature format.");
  }
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) {
    throw new Error("Expired Wave webhook signature.");
  }

  const expected = createHmac("sha256", secret)
    .update(timestamp + rawBody)
    .digest();
  const valid = signatures.some((candidate) => {
    if (!/^[a-f0-9]{64}$/i.test(candidate)) return false;
    const received = Buffer.from(candidate, "hex");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
  if (!valid) throw new Error("Invalid Wave webhook signature.");

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    throw new Error("Invalid Wave webhook JSON.");
  }

  if (!event || typeof event !== "object" || typeof event.data?.id !== "string") {
    throw new Error("Incomplete Wave webhook event.");
  }
  const data = event.data;
  const base = {
    providerReference: data.id,
    ...(typeof data.client_reference === "string"
      ? { clientReference: data.client_reference }
      : {}),
  };

  if (event.type === "checkout.session.payment_failed") {
    return { ...base, status: "FAILED" };
  }
  if (
    event.type !== "checkout.session.completed" ||
    typeof data.amount !== "string" ||
    typeof data.currency !== "string" ||
    typeof data.client_reference !== "string" ||
    data.payment_status !== "succeeded"
  ) {
    throw new Error("Incomplete or unsuccessful Wave webhook event.");
  }

  const amount = Number(data.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Invalid Wave payment amount.");
  }
  return {
    ...base,
    status: "PAID",
    amount,
    currency: data.currency,
  };
}
