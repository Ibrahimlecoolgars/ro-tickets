import assert from "node:assert/strict";
import test from "node:test";
import { refundWaveCheckout } from "../src/lib/payments/wave-refund.mjs";

test("refunds a Wave checkout using the server-side API key", async () => {
  const calls = [];
  const result = await refundWaveCheckout("cos-abc123", {
    apiKey: "wave-test-key",
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(null, { status: 200 });
    },
  });

  assert.deepEqual(result, { refunded: true, providerReference: "cos-abc123" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.wave.com/v1/checkout/sessions/cos-abc123/refund");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.Authorization, "Bearer wave-test-key");
});

test("rejects invalid checkout references before making a provider request", async () => {
  let called = false;
  await assert.rejects(
    refundWaveCheckout("not-a-checkout", {
      apiKey: "wave-test-key",
      fetchImpl: async () => {
        called = true;
        return new Response(null, { status: 200 });
      },
    }),
  );
  assert.equal(called, false);
});

test("rejects provider errors instead of reporting a successful refund", async () => {
  await assert.rejects(
    refundWaveCheckout("cos-abc123", {
      apiKey: "wave-test-key",
      fetchImpl: async () => new Response("failed", { status: 503 }),
    }),
    /Wave refund failed \(503\)/,
  );
});

test("adds Wave request signing when a signing secret is configured", async () => {
  let headers;
  await refundWaveCheckout("cos-abc123", {
    apiKey: "wave-test-key",
    signingSecret: "signing-secret",
    fetchImpl: async (_url, init) => {
      headers = init.headers;
      return new Response(null, { status: 200 });
    },
  });
  assert.match(headers["Wave-Signature"], /^t=\d+,v1=[a-f0-9]{64}$/);
});
