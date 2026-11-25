import assert from "node:assert/strict";
import test from "node:test";
import { createCashRefundHandler } from "../src/lib/cash-refund-handler.mjs";

const NOW = new Date("2026-11-25T09:00:00.000Z");
const future = new Date("2026-12-10T20:00:00.000Z");

function makeOrder() {
  return {
    id: "order-1",
    reference: "RT-ORDER-1",
    status: "PAID",
    total: 30000,
    currency: "XOF",
    payment: { id: "payment-1", provider: "CASH", status: "SUCCEEDED", verifiedAt: null },
    tickets: [
      { id: "ticket-1", ticketTypeId: "type-a", status: "VALID", checkedInAt: null, ticketType: { event: { startsAt: future } } },
      { id: "ticket-2", ticketTypeId: "type-a", status: "VALID", checkedInAt: null, ticketType: { event: { startsAt: future } } },
      { id: "ticket-3", ticketTypeId: "type-b", status: "VALID", checkedInAt: null, ticketType: { event: { startsAt: future } } },
    ],
  };
}

function createHarness(options = {}) {
  let state = {
    order: options.order === undefined ? makeOrder() : options.order,
    stock: new Map(options.stock ?? [["type-a", 8], ["type-b", 4]]),
  };
  const calls = { authorize: 0, transactions: 0, locks: 0, stock: [], ticketUpdates: 0, paymentUpdates: 0, orderUpdates: 0, reversals: [], audits: [], transactionOptions: [] };

  const tx = {
    $queryRaw: async () => { calls.locks += 1; },
    order: {
      findUnique: async () => state.order,
      update: async ({ data }) => {
        calls.orderUpdates += 1;
        Object.assign(state.order, data);
        return state.order;
      },
    },
    ticketType: {
      updateMany: async ({ where, data }) => {
        calls.stock.push({ id: where.id, quantity: data.sold.decrement });
        const current = state.stock.get(where.id) ?? 0;
        if (current < where.sold.gte) return { count: 0 };
        state.stock.set(where.id, current - data.sold.decrement);
        return { count: 1 };
      },
    },
    ticket: {
      updateMany: async ({ where, data }) => {
        calls.ticketUpdates += 1;
        const matching = state.order.tickets.filter((ticket) => ticket.orderId !== "other" && ticket.status === where.status);
        for (const ticket of matching) Object.assign(ticket, data);
        return { count: matching.length };
      },
    },
    payment: {
      update: async ({ data }) => {
        calls.paymentUpdates += 1;
        Object.assign(state.order.payment, data);
        return state.order.payment;
      },
    },
    auditLog: { create: async ({ data }) => { calls.audits.push(data); } },
  };

  const prisma = {
    $transaction: async (callback, transactionOptions) => {
      calls.transactions += 1;
      calls.transactionOptions.push(transactionOptions);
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
    return options.access ?? { user: { id: "admin-1", role: "ADMIN" } };
  };
  const handler = createCashRefundHandler({
    authorize,
    prisma,
    recordPlatformFeeReversal: async (_tx, orderId) => { calls.reversals.push(orderId); },
    now: () => new Date(NOW),
    logger: { error() {} },
  });
  return { handler, calls, state: () => state };
}

function refundRequest(body = { orderId: "order-1", cashReturned: true, reason: "Retour demandé par le client" }) {
  return new Request("https://tickets.example.test/api/admin/orders/refund-cash", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function jsonResponse(response) {
  return { status: response.status, body: await response.json() };
}

test("requires the refund permission before reading or mutating an order", async () => {
  const denied = Response.json({ error: "Permission administrative insuffisante." }, { status: 403 });
  const harness = createHarness({ access: { response: denied } });
  const result = await jsonResponse(await harness.handler(refundRequest()));
  assert.equal(result.status, 403);
  assert.equal(harness.calls.transactions, 0);
  assert.equal(harness.calls.stock.length, 0);
});

test("rejects malformed JSON and invalid cash-return confirmation without a transaction", async () => {
  const harness = createHarness();
  const malformed = new Request("https://tickets.example.test/api/admin/orders/refund-cash", {
    method: "POST", headers: { "content-type": "application/json" }, body: "{",
  });
  assert.equal((await jsonResponse(await harness.handler(malformed))).status, 400);
  assert.equal((await jsonResponse(await harness.handler(refundRequest({ orderId: "order-1", cashReturned: false, reason: "Client remboursé" })))).status, 400);
  assert.equal((await jsonResponse(await harness.handler(refundRequest({ orderId: "order-1", cashReturned: true, reason: "no" })))).status, 400);
  assert.equal(harness.calls.transactions, 0);
});

test("returns 404 when the order does not exist", async () => {
  const harness = createHarness({ order: null });
  assert.equal((await jsonResponse(await harness.handler(refundRequest()))).status, 404);
  assert.equal(harness.calls.locks, 1);
  assert.equal(harness.calls.stock.length, 0);
});

test("rejects non-cash payments and orders that are not successfully paid", async () => {
  const nonCash = makeOrder();
  nonCash.payment.provider = "WAVE";
  assert.equal((await jsonResponse(await createHarness({ order: nonCash }).handler(refundRequest()))).status, 409);

  const pending = makeOrder();
  pending.payment.status = "PENDING";
  assert.equal((await jsonResponse(await createHarness({ order: pending }).handler(refundRequest()))).status, 409);

  const refunded = makeOrder();
  refunded.status = "REFUNDED";
  assert.equal((await jsonResponse(await createHarness({ order: refunded }).handler(refundRequest()))).status, 409);
});

test("rejects used tickets and events that have already started", async () => {
  const used = makeOrder();
  used.tickets[0].status = "USED";
  used.tickets[0].checkedInAt = NOW;
  const usedHarness = createHarness({ order: used });
  assert.equal((await jsonResponse(await usedHarness.handler(refundRequest()))).status, 409);
  assert.equal(usedHarness.calls.stock.length, 0);

  const started = makeOrder();
  started.tickets[0].ticketType.event.startsAt = new Date("2026-11-24T20:00:00.000Z");
  const startedHarness = createHarness({ order: started });
  assert.equal((await jsonResponse(await startedHarness.handler(refundRequest()))).status, 409);
  assert.equal(startedHarness.calls.stock.length, 0);
});

test("records one cash refund, restores grouped stock, invalidates tickets and writes audit/ledger entries", async () => {
  const harness = createHarness();
  const result = await jsonResponse(await harness.handler(refundRequest()));
  const state = harness.state();

  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  assert.equal(state.order.status, "REFUNDED");
  assert.equal(state.order.payment.status, "REFUNDED");
  assert.ok(state.order.tickets.every((ticket) => ticket.status === "REFUNDED"));
  assert.deepEqual(Object.fromEntries(state.stock), { "type-a": 6, "type-b": 3 });
  assert.deepEqual(harness.calls.stock, [{ id: "type-a", quantity: 2 }, { id: "type-b", quantity: 1 }]);
  assert.deepEqual(harness.calls.reversals, ["order-1"]);
  assert.equal(harness.calls.audits.length, 1);
  assert.equal(harness.calls.audits[0].data.action, "CASH_REFUND_RECORDED");
  assert.equal(harness.calls.audits[0].data.actorId, "admin-1");
  assert.equal(harness.calls.transactionOptions[0].isolationLevel, "Serializable");
});

test("a replay after a successful refund cannot restore stock or reverse fees twice", async () => {
  const harness = createHarness();
  assert.equal((await harness.handler(refundRequest())).status, 200);
  assert.equal((await harness.handler(refundRequest())).status, 409);
  assert.deepEqual(harness.calls.reversals, ["order-1"]);
  assert.equal(harness.calls.stock.length, 2);
  assert.equal(harness.calls.audits.length, 1);
});

test("rolls back the refund when stock counters are inconsistent", async () => {
  const harness = createHarness({ stock: [["type-a", 1], ["type-b", 4]] });
  const result = await jsonResponse(await harness.handler(refundRequest()));
  const state = harness.state();

  assert.equal(result.status, 500);
  assert.equal(state.order.status, "PAID");
  assert.equal(state.order.payment.status, "SUCCEEDED");
  assert.ok(state.order.tickets.every((ticket) => ticket.status === "VALID"));
  assert.deepEqual(Object.fromEntries(state.stock), { "type-a": 1, "type-b": 4 });
  assert.equal(harness.calls.reversals.length, 0);
  assert.equal(harness.calls.audits.length, 0);
});
