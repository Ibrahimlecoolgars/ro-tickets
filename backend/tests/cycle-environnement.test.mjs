import assert from "node:assert/strict";
import { test } from "node:test";
import {
  autoriserReinitialisationTest,
  calculerTransitionEnvironnement,
  TransitionEnvironnementRefusee,
  verifierCoherenceEnvironnementOperation,
} from "../dist/services/environnements/cycle-environnement.service.js";

test("le cycle TEST autorise activation puis remise à zéro uniquement depuis TEST_ACTIVE", () => {
  const activation = calculerTransitionEnvironnement("TEST_READY", {
    type: "ACTIVER_TEST",
    acteurId: "super-admin-test",
  });
  assert.equal(activation.nouvelEtat, "TEST_ACTIVE");
  assert.equal(autoriserReinitialisationTest("TEST_ACTIVE"), true);
  assert.equal(autoriserReinitialisationTest("TEST_READY"), false);

  const remiseAZero = calculerTransitionEnvironnement("TEST_ACTIVE", {
    type: "ARRETER_ET_REINITIALISER_TEST",
    acteurId: "super-admin-test",
  });
  assert.equal(remiseAZero.nouvelEtat, "TEST_READY");
});

test("la production exige le passage par les prérequis et une confirmation explicite", () => {
  const prets = calculerTransitionEnvironnement("TEST_READY", {
    type: "VALIDER_PRE_REQUIS_PRODUCTION",
    acteurId: "super-admin-test",
  });
  assert.equal(prets.nouvelEtat, "PRODUCTION_READY");

  assert.throws(
    () => calculerTransitionEnvironnement("PRODUCTION_READY", {
      type: "ENGAGER_PRODUCTION",
      acteurId: "super-admin-test",
      confirmationExplicite: false,
    }),
    (erreur) => erreur instanceof TransitionEnvironnementRefusee &&
      erreur.message === "CONFIRMATION_PRODUCTION_OBLIGATOIRE",
  );

  const engagement = calculerTransitionEnvironnement("PRODUCTION_READY", {
    type: "ENGAGER_PRODUCTION",
    acteurId: "super-admin-test",
    confirmationExplicite: true,
  });
  assert.equal(engagement.nouvelEtat, "PRODUCTION_LOCKED");
});

test("la production verrouillée ne peut ni revenir en test ni être réinitialisée", () => {
  assert.throws(
    () => calculerTransitionEnvironnement("PRODUCTION_LOCKED", {
      type: "ACTIVER_TEST",
      acteurId: "super-admin-test",
    }),
    TransitionEnvironnementRefusee,
  );
  assert.equal(autoriserReinitialisationTest("PRODUCTION_LOCKED"), false);
});

test("une transition sans acteur est refusée", () => {
  assert.throws(
    () => calculerTransitionEnvironnement("TEST_READY", {
      type: "ACTIVER_TEST",
      acteurId: " ",
    }),
    (erreur) => erreur instanceof TransitionEnvironnementRefusee &&
      erreur.message === "ACTEUR_OBLIGATOIRE",
  );
});

test("une opération ne peut pas être routée vers un autre environnement", () => {
  assert.equal(verifierCoherenceEnvironnementOperation("TEST", "TEST"), true);
  assert.equal(verifierCoherenceEnvironnementOperation("PRODUCTION", "PRODUCTION"), true);
  assert.equal(verifierCoherenceEnvironnementOperation("TEST", "PRODUCTION"), false);
  assert.equal(verifierCoherenceEnvironnementOperation("PRODUCTION", "TEST"), false);
});
