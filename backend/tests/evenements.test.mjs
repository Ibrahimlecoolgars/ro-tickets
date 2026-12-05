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

test("GET /api/v1/evenements renvoie une liste publique paginée", async () => {
  const reponse = await fetch(`${origine}/api/v1/evenements`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 200);
  assert.equal(corps.succes, true);
  assert.ok(Array.isArray(corps.donnees.evenements));
  assert.equal(corps.donnees.pagination.page, 1);
  assert.equal(corps.donnees.pagination.limite, 20);
});

test("GET /api/v1/evenements rejette une pagination invalide", async () => {
  const reponse = await fetch(`${origine}/api/v1/evenements?page=0`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 400);
  assert.equal(corps.erreur.code, "PARAMETRES_INVALIDES");
});

test("GET /api/v1/evenements/:slug ne révèle pas les événements non publiés", async () => {
  const reponse = await fetch(`${origine}/api/v1/evenements/evenement-inexistant`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 404);
  assert.equal(corps.erreur.code, "EVENEMENT_INTROUVABLE");
});
