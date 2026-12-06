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
  if (!adresse || typeof adresse === "string") {
    throw new Error("Impossible de récupérer le port HTTP de test.");
  }
  origine = `http://127.0.0.1:${adresse.port}`;
});

after(async () => {
  if (serveur) {
    await new Promise((resolve, reject) => {
      serveur.close((erreur) => erreur ? reject(erreur) : resolve());
    });
  }
  await prisma.$disconnect();
});

test("GET /api/v1/sante confirme Express et PostgreSQL", async () => {
  const reponse = await fetch(`${origine}/api/v1/sante`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 200);
  assert.equal(corps.succes, true);
  assert.equal(corps.donnees.service, "ro-tickets-api");
  assert.equal(corps.donnees.etat, "operationnel");
  assert.equal(corps.donnees.baseDeDonnees, "connectee");
  assert.equal(corps.donnees.versionApi, "v1");
});

test("GET /api/v1/auth/session refuse une session absente", async () => {
  const reponse = await fetch(`${origine}/api/v1/auth/session`);
  const corps = await reponse.json();

  assert.equal(reponse.status, 401);
  assert.equal(reponse.headers.get("cache-control"), "no-store");
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "SESSION_ABSENTE");
});
