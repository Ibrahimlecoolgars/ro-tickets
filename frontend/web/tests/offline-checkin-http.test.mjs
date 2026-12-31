import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createOfflineCheckInSyncHandler } from "../src/lib/offline/checkin-sync-handler.mjs";

const DEVICE_KEY = "d".repeat(43);
const DEVICE_HASH = createHash("sha256").update(DEVICE_KEY, "utf8").digest("hex");
const TICKET_HASH = "a".repeat(64);
const OTHER_HASH = "b".repeat(64);
const EVENT_ID = "event-1";
const USER_ID = "scanner-1";
const NOW = new Date("2026-11-25T09:00:00.000Z");

function operation(localOperationId = "550e8400-e29b-41d4-a716-446655440000", ticketCodeHash = TICKET_HASH, eventId = EVENT_ID) {
  return { localOperationId, eventId, payload: { ticketCodeHash } };
}

function createHarness(options = {}) {
  let state = {
    device: options.device === undefined ? {
      id: "device-1", deviceKeyHash: DEVICE_HASH, userId: USER_ID, eventId: EVENT_ID, revokedAt: null,
    } : options.device,
    ticket: options.ticket === undefined ? {
      id: "ticket-1", codeHash: TICKET_HASH, eventId: EVENT_ID, orderId: "order-1",
      status: "VALID", checkedInAt: null, checkedInBy: null,
    } : options.ticket,
    order: {
      id: "order-1",
      status: options.orderStatus ?? "PAID",
      paymentStatus: options.paymentStatus ?? "SUCCEEDED",
    },
    offlineOperations: new Map(),
    audits: [],
  };
  const calls = { authorize: 0, deviceLookups: 0, transactions: 0, locks: 0, ticketUpdates: 0, operationCreates: 0, operationUpdates: 0, audits: 0, transactionOptions: [] };

  const tx = {
    $queryRaw: async (strings) => {
      calls.locks += 1;
      const sql = Array.from(strings).join("");
      if (sql.includes('"OfflineDevice"')) {
        return state.device && state.device.revokedAt === null ? [{ id: state.device.id }] : [];
      }
      return [{ id: state.order.id }];
    },
    offlineOperation: {
      findUnique: async ({ where }) => {
        const key = where.deviceKeyHash_localOperationId;
        return state.offlineOperations.get(`${key.deviceKeyHash}:${key.localOperationId}`) ?? null;
      },
      create: async ({ data }) => {
        calls.operationCreates += 1;
        const record = {
          id: `offline-${calls.operationCreates}`,
          ...structuredClone(data),
          status: "QUEUED",
          rejectionCode: null,
          processedAt: null,
        };
        state.offlineOperations.set(`${data.deviceKeyHash}:${data.localOperationId}`, record);
        return record;
      },
      update: async ({ where, data }) => {
        calls.operationUpdates += 1;
        const record = Array.from(state.offlineOperations.values()).find((item) => item.id === where.id);
        Object.assign(record, data);
        return record;
      },
    },
    ticket: {
      findFirst: async ({ where }) => {
        if (state.ticket.codeHash !== where.codeHash || state.ticket.eventId !== where.ticketType.eventId) return null;
        return { id: state.ticket.id, orderId: state.ticket.orderId, status: state.ticket.status };
      },
      updateMany: async ({ where, data }) => {
        calls.ticketUpdates += 1;
        if (
          state.ticket.id !== where.id ||
          state.ticket.status !== where.status ||
          state.ticket.checkedInAt !== where.checkedInAt
        ) return { count: 0 };
        Object.assign(state.ticket, data);
        return { count: 1 };
      },
      findUnique: async () => ({ status: state.ticket.status }),
    },
    order: {
      findFirst: async ({ where }) => (
        state.order.id === where.id &&
        state.order.status === where.status &&
        state.order.paymentStatus === where.payment.is.status
          ? { id: state.order.id }
          : null
      ),
    },
    auditLog: {
      create: async ({ data }) => {
        calls.audits += 1;
        state.audits.push(data);
      },
    },
  };

  const prisma = {
    offlineDevice: {
      findUnique: async ({ where }) => {
        calls.deviceLookups += 1;
        return state.device?.deviceKeyHash === where.deviceKeyHash ? state.device : null;
      },
    },
    $transaction: async (callback, transactionOptions) => {
      calls.transactions += 1;
      calls.transactionOptions.push(transactionOptions);
      if (options.serializationConflictOnce && calls.transactions === 1) {
        const conflict = new Error("serialization conflict");
        conflict.code = "P2034";
        throw conflict;
      }
      if (options.revokeBeforeTransaction && state.device) state.device.revokedAt = NOW;
      const before = structuredClone(state);
      try {
        return await callback(tx);
      } catch (error) {
        state = before;
        throw error;
      }
    },
  };

  const authorize = async () => {
    calls.authorize += 1;
    return options.access ?? { user: { id: USER_ID, role: "SCANNER" } };
  };
  const handler = createOfflineCheckInSyncHandler({
    authorize,
    prisma,
    canAccessPublishedEvent: async () => options.eventAccess ?? true,
    now: () => new Date(NOW),
    logger: { error() {} },
  });
  return { handler, calls, state: () => state };
}

function syncRequest(operations, key = DEVICE_KEY) {
  return new Request("https://tickets.example.test/api/organizer/offline/sync", {
    method: "POST",
    headers: { "content-type": "application/json", "x-ro-device-key": key },
    body: JSON.stringify({ operations }),
  });
}

async function jsonResponse(response) {
  return { status: response.status, body: await response.json(), cacheControl: response.headers.get("cache-control") };
}

test("rejects malformed device credentials and revoked or foreign devices before database transactions", async () => {
  const invalidKey = createHarness();
  assert.equal((await jsonResponse(await invalidKey.handler(syncRequest([operation()], "bad")))).status, 401);
  assert.equal(invalidKey.calls.transactions, 0);

  const revoked = createHarness({ device: {
    id: "device-1", deviceKeyHash: DEVICE_HASH, userId: USER_ID, eventId: EVENT_ID, revokedAt: NOW,
  } });
  assert.equal((await jsonResponse(await revoked.handler(syncRequest([operation()])))).status, 403);
  assert.equal(revoked.calls.transactions, 0);

  const foreign = createHarness({ device: {
    id: "device-1", deviceKeyHash: DEVICE_HASH, userId: "another-user", eventId: EVENT_ID, revokedAt: null,
  } });
  assert.equal((await jsonResponse(await foreign.handler(syncRequest([operation()])))).status, 403);
  assert.equal(foreign.calls.transactions, 0);
});

test("rejects synchronization when the user has lost access to the event", async () => {
  const harness = createHarness({ eventAccess: false });
  const result = await jsonResponse(await harness.handler(syncRequest([operation()])));
  assert.equal(result.status, 409);
  assert.equal(harness.calls.transactions, 0);
});

test("rejects malformed JSON, wrong-event operations, duplicate local IDs and invalid ticket hashes", async () => {
  const harness = createHarness();
  const malformed = new Request("https://tickets.example.test/api/organizer/offline/sync", {
    method: "POST", headers: { "x-ro-device-key": DEVICE_KEY }, body: "{",
  });
  assert.equal((await jsonResponse(await harness.handler(malformed))).status, 400);
  assert.equal((await jsonResponse(await harness.handler(syncRequest([operation("550e8400-e29b-41d4-a716-446655440000", TICKET_HASH, "event-2")])))).status, 400);
  assert.equal((await jsonResponse(await harness.handler(syncRequest([
    operation(), operation("550e8400-e29b-41d4-a716-446655440000", OTHER_HASH),
  ])))).status, 400);
  assert.equal((await jsonResponse(await harness.handler(syncRequest([operation("550e8400-e29b-41d4-a716-446655440000", "not-a-hash")])))).status, 400);
  assert.equal(harness.calls.transactions, 0);
});

test("rejects a batch if the device is revoked after preflight but before the sync lock", async () => {
  const harness = createHarness({ revokeBeforeTransaction: true });
  const result = await jsonResponse(await harness.handler(syncRequest([operation()])));

  assert.equal(result.status, 200);
  assert.equal(result.body.results[0].status, "REJECTED");
  assert.equal(result.body.results[0].code, "DEVICE_REVOKED");
  assert.equal(harness.state().ticket.status, "VALID");
  assert.equal(harness.calls.operationCreates, 0);
  assert.equal(harness.calls.ticketUpdates, 0);
});

test("retries a serializable conflict without duplicating the check-in", async () => {
  const harness = createHarness({ serializationConflictOnce: true });
  const result = await jsonResponse(await harness.handler(syncRequest([operation()])));

  assert.equal(result.status, 200);
  assert.equal(result.body.results[0].status, "SYNCED");
  assert.equal(harness.calls.transactions, 2);
  assert.equal(harness.calls.operationCreates, 1);
  assert.equal(harness.calls.ticketUpdates, 1);
  assert.equal(harness.state().ticket.status, "USED");
});

test("synchronizes a valid ticket exactly once and returns the stored result on replay", async () => {
  const harness = createHarness();
  const input = [operation()];
  const first = await jsonResponse(await harness.handler(syncRequest(input)));
  const second = await jsonResponse(await harness.handler(syncRequest(input)));
  const state = harness.state();

  assert.equal(first.status, 200);
  assert.equal(first.body.results[0].status, "SYNCED");
  assert.equal(second.body.results[0].status, "SYNCED");
  assert.equal(second.body.results[0].code, null);
  assert.equal(state.ticket.status, "USED");
  assert.equal(state.ticket.checkedInBy, USER_ID);
  assert.equal(harness.calls.ticketUpdates, 1);
  assert.equal(harness.calls.operationCreates, 1);
  assert.equal(harness.calls.audits, 1);
  assert.equal(harness.calls.transactionOptions[0].isolationLevel, "Serializable");
  assert.equal(first.cacheControl, "no-store");
});

test("rejects reuse of an idempotency key with a different ticket payload", async () => {
  const harness = createHarness();
  const id = "550e8400-e29b-41d4-a716-446655440000";
  await harness.handler(syncRequest([operation(id, TICKET_HASH)]));
  const replay = await jsonResponse(await harness.handler(syncRequest([operation(id, OTHER_HASH)])));

  assert.equal(replay.status, 200);
  assert.equal(replay.body.results[0].status, "REJECTED");
  assert.equal(replay.body.results[0].code, "IDEMPOTENCY_CONFLICT");
  assert.equal(harness.calls.ticketUpdates, 1);
  assert.equal(harness.calls.operationCreates, 1);
  assert.equal(harness.calls.audits, 1);
});

test("rejects a second local operation for a ticket already checked in", async () => {
  const harness = createHarness();
  await harness.handler(syncRequest([operation("550e8400-e29b-41d4-a716-446655440000")]));
  const second = await jsonResponse(await harness.handler(syncRequest([
    operation("550e8400-e29b-41d4-a716-446655440001"),
  ])));

  assert.equal(second.body.results[0].status, "REJECTED");
  assert.equal(second.body.results[0].code, "ALREADY_USED");
  assert.equal(harness.calls.ticketUpdates, 2);
  assert.equal(harness.calls.audits, 1);
});

test("records non-paid and unknown tickets as rejected without checking them in", async () => {
  const unpaid = createHarness({ orderStatus: "PENDING" });
  const unpaidResult = await jsonResponse(await unpaid.handler(syncRequest([operation()])));
  assert.equal(unpaidResult.body.results[0].status, "REJECTED");
  assert.equal(unpaidResult.body.results[0].code, "NOT_PAID");
  assert.equal(unpaid.state().ticket.status, "VALID");
  assert.equal(unpaid.calls.audits, 0);

  const unknown = createHarness();
  const unknownResult = await jsonResponse(await unknown.handler(syncRequest([
    operation("550e8400-e29b-41d4-a716-446655440002", OTHER_HASH),
  ])));
  assert.equal(unknownResult.body.results[0].status, "REJECTED");
  assert.equal(unknownResult.body.results[0].code, "NOT_VALID");
  assert.equal(unknown.calls.ticketUpdates, 0);
});
