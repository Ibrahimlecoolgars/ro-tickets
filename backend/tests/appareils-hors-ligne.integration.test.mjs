import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { application } from "../dist/application.js";
import { authentification } from "../dist/configuration/authentification.js";
import { prisma } from "../dist/configuration/base-donnees.js";

let serveur;
let origine;
let utilisateurId;
let evenementId;
const email = `ro-tickets-e2e-${randomUUID()}@example.test`;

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
  if (utilisateurId) {
    await prisma.offlineDevice.deleteMany({ where: { userId: utilisateurId } });
    await prisma.auditLog.deleteMany({ where: { actorId: utilisateurId } });
  }
  if (evenementId) {
    await prisma.event.deleteMany({ where: { id: evenementId } });
  }
  if (utilisateurId) {
    await prisma.user.deleteMany({ where: { id: utilisateurId } });
  }
  if (serveur) {
    await new Promise((resolve, reject) => {
      serveur.close((erreur) => erreur ? reject(erreur) : resolve());
    });
  }
  await prisma.$disconnect();
});

test("une session Better Auth réelle autorise l'enregistrement, le manifeste et la révocation d'un appareil", async () => {
  const inscription = await authentification.handler(new Request("http://localhost:3000/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Test RO TICKETS",
      email,
      password: "MotDePasseTest-2026-Securise",
    }),
  }));

  assert.equal(inscription.status, 200, await inscription.clone().text());
  const donneesInscription = await inscription.json();
  utilisateurId = donneesInscription.user?.id;
  assert.ok(utilisateurId, "Better Auth doit créer un utilisateur de test");

  const cookies = inscription.headers.getSetCookie?.() ?? [inscription.headers.get("set-cookie") ?? ""];
  const cookie = cookies.map((valeur) => valeur.split(";")[0]).filter(Boolean).join("; ");
  assert.ok(cookie, "Better Auth doit émettre un cookie de session");

  const utilisateur = await prisma.user.findUnique({ where: { id: utilisateurId }, select: { role: true } });
  assert.equal(utilisateur?.role, "ORGANIZER");

  const evenement = await prisma.event.create({
    data: {
      organizerId: utilisateurId,
      title: "Événement d'intégration",
      slug: `e2e-${randomUUID()}`,
      description: "Événement temporaire pour les tests d'intégration.",
      venue: "Dakar",
      city: "Dakar",
      countryCode: "SN",
      currency: "XOF",
      startsAt: new Date("2027-01-01T20:00:00.000Z"),
      status: "PUBLISHED",
    },
    select: { id: true },
  });
  evenementId = evenement.id;

  const session = await fetch(`${origine}/api/v1/auth/session`, {
    headers: { cookie },
  });
  assert.equal(session.status, 200);
  const donneesSession = await session.json();
  assert.equal(donneesSession.donnees.utilisateur.id, utilisateurId);

  const creation = await fetch(`${origine}/api/v1/organisateur/hors-ligne/devices`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ eventId: evenementId, label: "Scanner E2E" }),
  });
  assert.equal(creation.status, 201, await creation.clone().text());
  const donneesCreation = await creation.json();
  const appareil = donneesCreation.donnees.device;
  const cle = donneesCreation.donnees.deviceKey;
  assert.ok(appareil.id);
  assert.match(cle, /^[A-Za-z0-9_-]{40,60}$/);

  const liste = await fetch(`${origine}/api/v1/organisateur/hors-ligne/devices`, {
    headers: { cookie },
  });
  assert.equal(liste.status, 200);
  const donneesListe = await liste.json();
  assert.ok(donneesListe.donnees.devices.some((element) => element.id === appareil.id));

  const manifeste = await fetch(
    `${origine}/api/v1/organisateur/hors-ligne/manifest?eventId=${encodeURIComponent(evenementId)}`,
    { headers: { cookie, "x-ro-device-key": cle } },
  );
  assert.equal(manifeste.status, 200, await manifeste.clone().text());
  const donneesManifeste = await manifeste.json();
  assert.equal(donneesManifeste.donnees.eventId, evenementId);
  assert.deepEqual(donneesManifeste.donnees.tickets, []);
  assert.ok(donneesManifeste.donnees.expiresAt);

  const revocation = await fetch(`${origine}/api/v1/organisateur/hors-ligne/devices/${appareil.id}`, {
    method: "DELETE",
    headers: { cookie },
  });
  assert.equal(revocation.status, 200);

  const manifesteApresRevocation = await fetch(
    `${origine}/api/v1/organisateur/hors-ligne/manifest?eventId=${encodeURIComponent(evenementId)}`,
    { headers: { cookie, "x-ro-device-key": cle } },
  );
  assert.equal(manifesteApresRevocation.status, 403);
});
