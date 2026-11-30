import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { application } from "../dist/application.js";
import { prisma } from "../dist/configuration/base-donnees.js";

let serveur;
let origine;

before(async () => {
  process.env.TICKET_SIGNING_SECRET = "test-ticket-signing-secret-which-is-long-enough";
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

test("La liste des commandes espèces exige une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/commandes-especes/en-attente`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});

test("La confirmation espèces exige une session avant tout traitement", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/commandes-especes/order-demo/confirmer`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cashReceived: true }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});


test("La consultation de la réserve organisateur exige une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/portefeuille?currency=XOF`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});
