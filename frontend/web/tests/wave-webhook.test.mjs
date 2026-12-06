import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { verifyWaveWebhook } from "../src/lib/payments/wave-webhook.mjs";
import { initiateOrRecoverWaveCheckout } from "../src/lib/payments/wave-checkout.mjs";
import { createCheckoutFingerprint } from "../src/lib/payments/checkout-fingerprint.mjs";

const secret = "test-wave-webhook-secret";
const now = 1_800_000_000_000;

function sign(rawBody, timestamp = Math.floor(now / 1000), key = secret) {
  const digest = createHmac("sha256", key)
    .update(String(timestamp) + rawBody)
    .digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

function payload(overrides = {}) {
  return JSON.stringify({
    type: "checkout.session.completed",
    data: {
      id: "cos_test123",
      client_reference: "RT-00000000-0000-4000-8000-000000000000",
      payment_status: "succeeded",
      amount: "12500",
      currency: "XOF",
      ...overrides,
    },
  });
}

test("verifies a signed successful payment and normalizes the amount", () => {
  const rawBody = payload();
  assert.deepEqual(
    verifyWaveWebhook(rawBody, sign(rawBody), secret, now),
    {
      providerReference: "cos_test123",
      clientReference: "RT-00000000-0000-4000-8000-000000000000",
      status: "PAID",
      amount: 12500,
      currency: "XOF",
    },
  );
});

test("rejects a modified payload and a signature from another secret", () => {
  const rawBody = payload();
  assert.throws(() => verifyWaveWebhook(`${rawBody} `, sign(rawBody), secret, now));
  assert.throws(() => verifyWaveWebhook(rawBody, sign(rawBody, undefined, "wrong"), secret, now));
});

test("rejects missing, malformed and expired signatures", () => {
  const rawBody = payload();
  assert.throws(() => verifyWaveWebhook(rawBody, null, secret, now));
  assert.throws(() => verifyWaveWebhook(rawBody, "t=nope,v1=invalid", secret, now));
  const stale = Math.floor(now / 1000) - 301;
  assert.throws(() => verifyWaveWebhook(rawBody, sign(rawBody, stale), secret, now));
});

test("rejects malformed JSON and invalid successful payment amounts", () => {
  const malformed = "{";
  assert.throws(() => verifyWaveWebhook(malformed, sign(malformed), secret, now));

  for (const amount of ["0", "-1", "1.5", "9007199254740992"]) {
    const rawBody = payload({ amount });
    assert.throws(() => verifyWaveWebhook(rawBody, sign(rawBody), secret, now));
  }
});

test("accepts a correctly signed payment failure without treating it as paid", () => {
  const rawBody = JSON.stringify({
    type: "checkout.session.payment_failed",
    data: { id: "cos_failed", client_reference: "RT-failed" },
  });
  assert.deepEqual(verifyWaveWebhook(rawBody, sign(rawBody), secret, now), {
    providerReference: "cos_failed",
    clientReference: "RT-failed",
    status: "FAILED",
  });
});

test("recovers an existing Wave checkout by client reference without creating another", async () => {
  const calls = [];
  const result = await initiateOrRecoverWaveCheckout(
    { orderId: "RT-existing", amount: 12500, currency: "XOF", returnUrl: "https://tickets.example/checkout/status" },
    {
      apiKey: "test-key",
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        return Response.json({
          result: [{
            id: "cos-existing",
            client_reference: "RT-existing",
            amount: "12500",
            currency: "XOF",
            wave_launch_url: "https://pay.wave.com/c/cos-existing",
          }],
        });
      },
    },
  );

  assert.deepEqual(result, {
    providerReference: "cos-existing",
    checkoutUrl: "https://pay.wave.com/c/cos-existing",
  });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /client_reference=RT-existing/);
});

test("creates a checkout only after Wave confirms no prior session exists", async () => {
  const calls = [];
  const result = await initiateOrRecoverWaveCheckout(
    { orderId: "RT-new", amount: 5000, currency: "XOF", returnUrl: "https://tickets.example/status" },
    {
      apiKey: "test-key",
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init });
        if (init?.method !== "POST") return Response.json({ result: [] });
        return Response.json({
          id: "cos-created",
          client_reference: "RT-new",
          amount: "5000",
          currency: "XOF",
          wave_launch_url: "https://pay.wave.com/c/cos-created",
        });
      },
    },
  );

  assert.equal(calls.length, 2);
  assert.equal(calls[1].init.method, "POST");
  assert.deepEqual(JSON.parse(calls[1].init.body), {
    amount: "5000",
    currency: "XOF",
    client_reference: "RT-new",
    success_url: "https://tickets.example/status",
    error_url: "https://tickets.example/status",
  });
  assert.equal(result.providerReference, "cos-created");
});

test("does not create a second session when reconciliation or payment validation fails", async () => {
  let postCount = 0;
  const fetchImpl = async (_url, init) => {
    if (init?.method === "POST") postCount += 1;
    return Response.json({
      result: [{
        id: "cos-wrong",
        client_reference: "RT-mismatch",
        amount: "100",
        currency: "XOF",
        wave_launch_url: "https://pay.wave.com/c/cos-wrong",
      }],
    });
  };

  await assert.rejects(
    initiateOrRecoverWaveCheckout(
      { orderId: "RT-mismatch", amount: 5000, currency: "XOF", returnUrl: "https://tickets.example/status" },
      { apiKey: "test-key", fetchImpl },
    ),
  );
  assert.equal(postCount, 0);
});

test("checkout fingerprints are stable across item ordering and bind the full purchase intent", () => {
  const fingerprintSecret = `${secret}${secret}`;
  const base = {
    eventId: "event-1",
    method: "WAVE",
    customer: { phoneE164: "+221771234567", fullName: "Awa Ba", email: "awa@example.test" },
    items: [
      { ticketTypeId: "vip", quantity: 2 },
      { ticketTypeId: "standard", quantity: 1 },
    ],
  };
  const fingerprint = createCheckoutFingerprint(base, fingerprintSecret);
  assert.equal(
    createCheckoutFingerprint({ ...base, items: [...base.items].reverse() }, fingerprintSecret),
    fingerprint,
  );
  assert.notEqual(
    createCheckoutFingerprint({ ...base, method: "CASH" }, fingerprintSecret),
    fingerprint,
  );
  assert.notEqual(
    createCheckoutFingerprint({ ...base, customer: { ...base.customer, phoneE164: "+221781234567" } }, fingerprintSecret),
    fingerprint,
  );
  assert.notEqual(
    createCheckoutFingerprint({ ...base, items: [{ ...base.items[0], quantity: 1 }, base.items[1]] }, fingerprintSecret),
    fingerprint,
  );
});
