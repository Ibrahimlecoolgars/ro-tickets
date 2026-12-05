import test from "node:test";
import assert from "node:assert/strict";
import { isOfflineDeviceKey, isTicketCodeHash, validateCheckInOperations } from "../src/lib/offline/protocol.mjs";
import { isManagedUserRole } from "../src/lib/security/roles.mjs";

const eventId = "event-1";
const localOperationId = "18f7a64e-bae5-4d7f-9af7-419664b0dfe1";
const ticketCodeHash = "a".repeat(64);

test("accepts only random-looking device keys in the supported length range", () => {
  assert.equal(isOfflineDeviceKey("A".repeat(43)), true);
  assert.equal(isOfflineDeviceKey("short"), false);
  assert.equal(isOfflineDeviceKey("A".repeat(43) + "!"), false);
});

test("accepts only lowercase SHA-256 hex digests", () => {
  assert.equal(isTicketCodeHash(ticketCodeHash), true);
  assert.equal(isTicketCodeHash("A".repeat(64)), false);
  assert.equal(isTicketCodeHash("b".repeat(63)), false);
});

test("normalizes a valid batch without accepting arbitrary client fields", () => {
  const result = validateCheckInOperations([
    { localOperationId, eventId, payload: { ticketCodeHash, extra: "ignored" }, extra: "ignored" },
  ], eventId);
  assert.deepEqual(result, { ok: true, operations: [{ localOperationId, eventId, ticketCodeHash }] });
});

test("rejects duplicate IDs, cross-event scans, malformed hashes and oversized batches", () => {
  const valid = { localOperationId, eventId, payload: { ticketCodeHash } };
  assert.equal(validateCheckInOperations([valid, valid], eventId).ok, false);
  assert.equal(validateCheckInOperations([{ ...valid, eventId: "another-event" }], eventId).ok, false);
  assert.equal(validateCheckInOperations([{ ...valid, payload: { ticketCodeHash: "bad" } }], eventId).ok, false);
  assert.equal(validateCheckInOperations([{ ...valid, localOperationId: "-".repeat(36) }], eventId).ok, false);
  assert.equal(validateCheckInOperations(Array.from({ length: 101 }, (_, index) => ({ ...valid, localOperationId: `${index}` })), eventId).ok, false);
});

test("allows only non-admin roles through routine role management", () => {
  assert.equal(isManagedUserRole("CUSTOMER"), true);
  assert.equal(isManagedUserRole("ORGANIZER"), true);
  assert.equal(isManagedUserRole("SCANNER"), true);
  assert.equal(isManagedUserRole("ADMIN"), false);
  assert.equal(isManagedUserRole("ROOT"), false);
});
