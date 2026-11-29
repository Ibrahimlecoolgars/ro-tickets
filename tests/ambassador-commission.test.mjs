import assert from "node:assert/strict";
import test from "node:test";
import { calculateAmbassadorCommission } from "../src/lib/ambassadors/commission.mjs";

test("calculates percentage commissions in integer minor currency units", () => {
  assert.equal(calculateAmbassadorCommission({ subtotal: 100000, rateBps: 1000 }), 10000);
  assert.equal(calculateAmbassadorCommission({ subtotal: 999, rateBps: 1250 }), 124);
});

test("returns zero for a zero rate and small rounded-down amounts", () => {
  assert.equal(calculateAmbassadorCommission({ subtotal: 5000, rateBps: 0 }), 0);
  assert.equal(calculateAmbassadorCommission({ subtotal: 1, rateBps: 500 }), 0);
});

test("rejects invalid subtotals and rates", () => {
  assert.throws(() => calculateAmbassadorCommission({ subtotal: -1, rateBps: 1000 }), RangeError);
  assert.throws(() => calculateAmbassadorCommission({ subtotal: 1.5, rateBps: 1000 }), RangeError);
  assert.throws(() => calculateAmbassadorCommission({ subtotal: 100, rateBps: 10001 }), RangeError);
});
