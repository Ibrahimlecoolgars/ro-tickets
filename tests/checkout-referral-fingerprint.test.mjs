import assert from "node:assert/strict";
import test from "node:test";
import { createCheckoutFingerprint } from "../src/lib/payments/checkout-fingerprint.mjs";

const secret = "test-secret-that-is-long-enough-for-hmac";
const base = {
  eventId: "event-1",
  method: "WAVE",
  customer: { phoneE164: "+221771234567", fullName: "Awa", email: "awa@example.com" },
  items: [{ ticketTypeId: "ticket-1", quantity: 2 }],
};

test("keeps legacy checkout fingerprints stable when no referral code is supplied", () => {
  assert.equal(
    createCheckoutFingerprint(base, secret),
    createCheckoutFingerprint({ ...base, ambassadorCode: undefined }, secret),
  );
});

test("binds a referral code to the checkout fingerprint", () => {
  assert.notEqual(
    createCheckoutFingerprint(base, secret),
    createCheckoutFingerprint({ ...base, ambassadorCode: "ROABCDEF1234" }, secret),
  );
});
