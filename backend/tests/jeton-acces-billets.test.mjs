import assert from "node:assert/strict";
import { test } from "node:test";
import {
  creerJetonAccesBillets,
  hasherJetonAccesBillets,
  verifierJetonAccesBillets,
} from "../dist/services/securite/jeton-acces-billets.js";

const secret = "ro-tickets-test-secret-which-is-at-least-32-characters";

test("le jeton privé est stable pour permettre la reprise idempotente", () => {
  const first = creerJetonAccesBillets("RT-00000000-0000-4000-8000-000000000001", secret);
  const second = creerJetonAccesBillets("RT-00000000-0000-4000-8000-000000000001", secret);
  assert.equal(first, second);
  assert.notEqual(first, "RT-00000000-0000-4000-8000-000000000001");
});

test("seul le hash permet de vérifier le jeton privé", () => {
  const token = creerJetonAccesBillets("RT-00000000-0000-4000-8000-000000000002", secret);
  const hash = hasherJetonAccesBillets(token);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(verifierJetonAccesBillets(token, hash), true);
  assert.equal(verifierJetonAccesBillets(token + "x", hash), false);
  assert.equal(verifierJetonAccesBillets(token, "not-a-hash"), false);
});

test("la dérivation refuse un secret trop court", () => {
  assert.throws(() => creerJetonAccesBillets("RT-demo", "short"), /SECRET_JETON_BILLET_INVALIDE/);
});
