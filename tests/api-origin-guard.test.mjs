import assert from "node:assert/strict";
import test from "node:test";
import { isAllowedMutationOrigin } from "../lib/api-origin-guard.mjs";

const appUrl = "https://tickets.example.com/base-path";

test("allows same-origin state-changing requests", () => {
  const request = new Request("https://tickets.example.com/api/admin/orders/refund-cash", {
    method: "POST", headers: { origin: "https://tickets.example.com" },
  });
  assert.equal(isAllowedMutationOrigin(request, appUrl), true);
});

test("rejects cross-origin state-changing requests", () => {
  const request = new Request("https://tickets.example.com/api/admin/orders/refund-cash", {
    method: "POST", headers: { origin: "https://attacker.example" },
  });
  assert.equal(isAllowedMutationOrigin(request, appUrl), false);
});

test("allows state-changing requests without Origin for non-browser clients", () => {
  const request = new Request("https://tickets.example.com/api/admin/orders/cancel", { method: "POST" });
  assert.equal(isAllowedMutationOrigin(request, appUrl), true);
});

test("does not apply mutation-origin rejection to safe methods", () => {
  for (const method of ["GET", "HEAD"]) {
    const request = new Request("https://tickets.example.com/api/admin/orders", {
      method, headers: { origin: "https://attacker.example" },
    });
    assert.equal(isAllowedMutationOrigin(request, appUrl), true);
  }
});

test("normalizes configured URL paths and default ports when comparing origins", () => {
  const request = new Request("https://tickets.example.com/api/admin/orders/cancel", {
    method: "POST", headers: { origin: "https://tickets.example.com" },
  });
  assert.equal(
    isAllowedMutationOrigin(request, "https://tickets.example.com:443/base-path/"),
    true
  );
});
