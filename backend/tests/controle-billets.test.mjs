import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { application } from "../dist/application.js";
import { prisma } from "../dist/configuration/base-donnees.js";

let serveur;
let origine;

before(async () => {
  serveur = application.listen(0);
  await new Promise((resolve, reject) => {
    serveur.once("listening", resolve);
    serveur.once("error", reject);
  });
  const adresse = serveur.address();
  if (!adresse || typeof adresse === "string") throw new Error("Port HTTP de test indisponible.");
  origine = `http://127.0.0.1:${adresse.port}`;
});

after(async () => {
  if (serveur) await new Promise((resolve, reject) => serveur.close((erreur) => erreur ? reject(erreur) : resolve()));
  await prisma.$disconnect();
});

test("Le contrôle QR exige une session avant toute opération", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/controle-billets/qr`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ eventId: "event-demo", token: "ticket-demo" }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});

test("Le contrôle QR refuse un corps invalide", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/controle-billets/qr`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ eventId: "", token: "" }),
  });
  const corps = await reponse.json();

  // L'authentification est volontairement vérifiée avant la validation métier.
  assert.equal(reponse.status, 401);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});


test("La recherche et le contrôle par téléphone exigent une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/controle-billets/telephone`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ eventId: "event-demo", phone: "771234567" }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});
