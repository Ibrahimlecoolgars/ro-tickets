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

test("GET /api/v1/organisateur/evenements exige une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/evenements`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});

test("GET /api/v1/organisateur/evenements/:eventId exige une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/evenements/event-inexistant`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});

test("POST /api/v1/organisateur/evenements exige une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/evenements`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "Concert test",
      description: "Description du concert",
      venue: "Dakar Arena",
      city: "Dakar",
      countryCode: "SN",
      startsAt: "2027-06-20T20:00",
      ticketTypes: [{ name: "Standard", price: 5000, quantity: 100 }],
    }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});

test("PATCH /api/v1/organisateur/evenements/:eventId exige une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/evenements/event-inexistant`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: "Modification non autorisée" }),
  });
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});
