import assert from "node:assert/strict";
import { test } from "node:test";
import {
  permissionAdministrateurDelegable,
  permissionAdministrateurRevoquable,
} from "../dist/services/securite/permissions-administrateur.js";

test("REFUNDS_MANAGE ne peut plus être attribuée", () => {
  assert.equal(permissionAdministrateurDelegable("REFUNDS_MANAGE"), false);
});

test("les permissions opérationnelles restent délégables", () => {
  assert.equal(permissionAdministrateurDelegable("SUPPORT_MANAGE"), true);
  assert.equal(permissionAdministrateurDelegable("EVENTS_REVIEW"), true);
});

test("une ancienne permission de remboursement reste révocable", () => {
  assert.equal(permissionAdministrateurRevoquable("REFUNDS_MANAGE"), true);
});

test("les permissions inconnues sont rejetées", () => {
  assert.equal(permissionAdministrateurDelegable("UNKNOWN_PERMISSION"), false);
  assert.equal(permissionAdministrateurRevoquable("UNKNOWN_PERMISSION"), false);
});
