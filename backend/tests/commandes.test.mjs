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

test("POST /api/v1/commandes rejette un panier invalide avant tout accès aux données", async () => {
  const reponse = await fetch(`${origine}/api/v1/commandes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      requestId: "not-a-uuid",
      eventId: "",
      method: "WAVE",
      customer: { phoneE164: "invalid" },
      items: [],
    }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 400);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "COMMANDE_INVALIDE");
});

test("POST /api/v1/commandes refuse les doublons de tarifs", async () => {
  const reponse = await fetch(`${origine}/api/v1/commandes`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      requestId: "2e6e5b62-1b90-4f70-9d1c-3a8c6a99ef11",
      eventId: "event-demo",
      method: "WAVE",
      customer: { phoneE164: "+221771234567" },
      items: [
        { ticketTypeId: "ticket-standard", quantity: 1 },
        { ticketTypeId: "ticket-standard", quantity: 2 },
      ],
    }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 400);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "LIGNES_DUPLIQUEES");
});
