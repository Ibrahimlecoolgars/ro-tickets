import assert from "node:assert/strict";
import { test } from "node:test";
import { validerLotSynchronisation } from "../dist/services/validation-synchronisation-hors-ligne.js";

const evenement = "event-ro-demo";
const hash = "a".repeat(64);
const operation = (overrides = {}) => ({
  localOperationId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
  eventId: evenement,
  payload: { ticketCodeHash: hash },
  ...overrides,
});

test("Accepte un lot valide lié à l’événement de l’appareil", () => {
  const resultat = validerLotSynchronisation({ operations: [operation()] }, evenement);
  assert.equal(resultat.success, true);
  if (resultat.success) assert.equal(resultat.operations.length, 1);
});

test("Refuse les lots vides et les lots de plus de 100 opérations", () => {
  assert.equal(validerLotSynchronisation({ operations: [] }, evenement).success, false);
  const operations = Array.from({ length: 101 }, (_, index) => operation({
    localOperationId: `3f2504e0-4f89-41d3-9a0c-${String(index).padStart(12, "0")}`,
  }));
  assert.equal(validerLotSynchronisation({ operations }, evenement).success, false);
});

test("Refuse les identifiants locaux dupliqués dans un même lot", () => {
  assert.equal(validerLotSynchronisation({ operations: [operation(), operation()] }, evenement).success, false);
});

test("Refuse un événement différent de celui de l’appareil", () => {
  assert.equal(validerLotSynchronisation({ operations: [operation({ eventId: "another-event" })] }, evenement).success, false);
});

test("Refuse un hash mal formé et les champs non prévus", () => {
  assert.equal(validerLotSynchronisation({ operations: [operation({ payload: { ticketCodeHash: "not-a-hash" } })] }, evenement).success, false);
  assert.equal(validerLotSynchronisation({ operations: [operation({ extra: true })] }, evenement).success, false);
});
