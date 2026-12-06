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

test("La synchronisation hors ligne exige une session", async () => {
  const reponse = await fetch(`${origine}/api/v1/organisateur/hors-ligne/sync`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-ro-device-key": "a".repeat(48) },
    body: JSON.stringify({ operations: [] }),
  });
  const corps = await reponse.json();
  assert.equal(reponse.status, 401);
  assert.equal(corps.succes, false);
  assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
});

test("Les routes des appareils et du manifeste exigent une session", async () => {
  const cas = [
    ["GET", "/api/v1/organisateur/hors-ligne/devices"],
    ["POST", "/api/v1/organisateur/hors-ligne/devices", { eventId: "event-demo", label: "Scanner test" }],
    ["DELETE", "/api/v1/organisateur/hors-ligne/devices/device-demo"],
    ["GET", "/api/v1/organisateur/hors-ligne/manifest?eventId=event-demo"],
  ];
  for (const [method, path, body] of cas) {
    const reponse = await fetch(`${origine}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const corps = await reponse.json();
    assert.equal(reponse.status, 401, `${method} ${path}`);
    assert.equal(corps.erreur.code, "AUTHENTIFICATION_REQUISE");
  }
});
