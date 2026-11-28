import assert from "node:assert/strict";
import test from "node:test";
import { calculateTicketInventory } from "../src/lib/tickets/inventory.mjs";

const now = new Date("2026-11-28T12:00:00.000Z");

test("subtracts paid sales and active reservations from shared stock", () => {
  assert.deepEqual(calculateTicketInventory({
    quantity: 100, sold: 40, reserved: 25, now,
  }), {
    remaining: 35, reserved: 25, withinSalesWindow: true, available: true,
  });
});

test("never exposes negative inventory when sales and reservations exceed capacity", () => {
  const result = calculateTicketInventory({ quantity: 10, sold: 8, reserved: 9, now });
  assert.equal(result.remaining, 0);
  assert.equal(result.available, false);
});

test("respects inclusive start and exclusive end of the sales window", () => {
  const startsNow = calculateTicketInventory({
    quantity: 10, sold: 0, salesStart: now, salesEnd: new Date(now.getTime() + 1), now,
  });
  assert.equal(startsNow.available, true);

  const endsNow = calculateTicketInventory({
    quantity: 10, sold: 0, salesEnd: now, now,
  });
  assert.equal(endsNow.available, false);
  assert.equal(endsNow.withinSalesWindow, false);
});

test("marks sold-out inventory unavailable even while sales are open", () => {
  const result = calculateTicketInventory({ quantity: 10, sold: 10, reserved: 0, now });
  assert.equal(result.remaining, 0);
  assert.equal(result.withinSalesWindow, true);
  assert.equal(result.available, false);
});

test("rejects invalid inventory inputs rather than silently showing stock", () => {
  assert.throws(() => calculateTicketInventory({
    quantity: 10, sold: -1, now,
  }), RangeError);
  assert.throws(() => calculateTicketInventory({
    quantity: 10, sold: 0, reserved: 1.5, now,
  }), RangeError);
});
