import assert from "node:assert/strict";
import test from "node:test";
import { parseCashSaleInput } from "../src/lib/cash-sale-input.mjs";

const valid = () => ({
  eventId: "event-1",
  cashReceived: true,
  requestId: "550e8400-e29b-41d4-a716-446655440000",
  customer: { phoneE164: "+221771234567", fullName: "Awa Diallo", email: "AWA@EXAMPLE.COM" },
  items: [{ ticketTypeId: "ticket-standard", quantity: 2 }],
});

test("normalizes a valid cash sale and derives a stable idempotency reference", () => {
  const result = parseCashSaleInput(valid());
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value, {
    eventId: "event-1",
    requestId: "550e8400-e29b-41d4-a716-446655440000",
    customer: { phoneE164: "+221771234567", fullName: "Awa Diallo", email: "awa@example.com" },
    items: [{ ticketTypeId: "ticket-standard", quantity: 2 }],
    ambassadorCode: null,
    reference: "RT-550e8400-e29b-41d4-a716-446655440000",
  });
});

test("rejects requests without explicit cash-received confirmation", () => {
  const input = valid();
  input.cashReceived = false;
  assert.deepEqual(parseCashSaleInput(input), { ok: false, error: "INCOMPLETE" });
});

test("rejects malformed request IDs before they can form an order reference", () => {
  const input = valid();
  input.requestId = "not-a-uuid";
  assert.deepEqual(parseCashSaleInput(input), { ok: false, error: "INCOMPLETE" });
});

test("rejects invalid phone and email data", () => {
  const badPhone = valid();
  badPhone.customer.phoneE164 = "771234567";
  assert.deepEqual(parseCashSaleInput(badPhone), { ok: false, error: "CUSTOMER_INVALID" });

  const badEmail = valid();
  badEmail.customer.email = "not-an-email";
  assert.deepEqual(parseCashSaleInput(badEmail), { ok: false, error: "CUSTOMER_INVALID" });
});

test("rejects duplicate ticket types rather than allowing ambiguous line totals", () => {
  const input = valid();
  input.items.push({ ticketTypeId: "ticket-standard", quantity: 1 });
  assert.deepEqual(parseCashSaleInput(input), { ok: false, error: "ITEM_INVALID" });
});

test("rejects unsafe, fractional, zero, negative, and excessive quantities", () => {
  for (const quantity of [0, -1, 1.5, 21, Number.MAX_SAFE_INTEGER + 1]) {
    const input = valid();
    input.items[0].quantity = quantity;
    assert.deepEqual(parseCashSaleInput(input), { ok: false, error: "ITEM_INVALID" });
  }
});

test("rejects empty or oversized item collections", () => {
  const empty = valid();
  empty.items = [];
  assert.deepEqual(parseCashSaleInput(empty), { ok: false, error: "INCOMPLETE" });

  const oversized = valid();
  oversized.items = Array.from({ length: 21 }, (_, index) => ({
    ticketTypeId: `ticket-${index}`,
    quantity: 1,
  }));
  assert.deepEqual(parseCashSaleInput(oversized), { ok: false, error: "INCOMPLETE" });
});

test("normalizes and validates an optional ambassador referral code", () => {
  const input = valid();
  input.ambassadorCode = "roabcdef1234";
  const result = parseCashSaleInput(input);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.ambassadorCode, "ROABCDEF1234");

  const invalid = valid();
  invalid.ambassadorCode = "not-a-code";
  assert.deepEqual(parseCashSaleInput(invalid), { ok: false, error: "AMBASSADOR_INVALID" });
});
