import assert from "node:assert/strict";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { application } from "../dist/application.js";
import { authentification } from "../dist/configuration/authentification.js";
import { environnement } from "../dist/configuration/environnement.js";
import { prisma } from "../dist/configuration/base-donnees.js";
import { creerJetonAccesBillets, hasherJetonAccesBillets } from "../dist/services/securite/jeton-acces-billets.js";

let serveur;
let origine;
let utilisateurId;
let autreUtilisateurId;
let evenementId;
let typeBilletId;
let hashCleAppareil;
let hashCleAppareilAutre;
const commandesIds = [];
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
  const hashesAppareils = [hashCleAppareil, hashCleAppareilAutre].filter(Boolean);
  if (hashesAppareils.length) {
    await prisma.offlineOperation.deleteMany({ where: { deviceKeyHash: { in: hashesAppareils } } });
  }
  if (autreUtilisateurId) {
    await prisma.offlineDevice.deleteMany({ where: { userId: autreUtilisateurId } });
  }
  if (autreUtilisateurId) {
    await prisma.auditLog.deleteMany({ where: { actorId: autreUtilisateurId } });
    await prisma.user.deleteMany({ where: { id: autreUtilisateurId } });
  }
  if (utilisateurId) {
    await prisma.offlineDevice.deleteMany({ where: { userId: utilisateurId } });
    await prisma.auditLog.deleteMany({ where: { actorId: utilisateurId } });
  }
  if (commandesIds.length) {
    await prisma.ticket.deleteMany({ where: { orderId: { in: commandesIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: commandesIds } } });
    await prisma.order.deleteMany({ where: { id: { in: commandesIds } } });
  }
  if (typeBilletId) {
    await prisma.ticketType.deleteMany({ where: { id: typeBilletId } });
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

test("les sessions réelles couvrent les droits organisateur, agents, ambassadeurs et synchronisation hors ligne", async () => {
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

  // Un autre organisateur ne doit ni lire ni modifier cet événement.
  const inscriptionAutre = await authentification.handler(new Request("http://localhost:3000/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Autre organisateur E2E",
      email: `ro-tickets-other-${randomUUID()}@example.test`,
      password: "MotDePasseTest-2026-Securise",
    }),
  }));
  assert.equal(inscriptionAutre.status, 200, await inscriptionAutre.clone().text());
  autreUtilisateurId = (await inscriptionAutre.json()).user?.id;
  assert.ok(autreUtilisateurId);
  const autreUtilisateur = await prisma.user.findUnique({ where: { id: autreUtilisateurId }, select: { email: true } });
  assert.ok(autreUtilisateur?.email);
  const cookieAutre = (inscriptionAutre.headers.getSetCookie?.() ?? [inscriptionAutre.headers.get("set-cookie") ?? ""])
    .map((valeur) => valeur.split(";")[0]).filter(Boolean).join("; ");
  assert.ok(cookieAutre);

  const lectureInterdite = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}`, {
    headers: { cookie: cookieAutre },
  });
  assert.equal(lectureInterdite.status, 404);

  const modificationInterdite = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}`, {
    method: "PATCH",
    headers: { cookie: cookieAutre, "content-type": "application/json" },
    body: JSON.stringify({ title: "Tentative de prise de contrôle" }),
  });
  assert.equal(modificationInterdite.status, 404);

  // Le propriétaire peut affecter un compte SCANNER, puis révoquer son accès.
  await prisma.user.update({ where: { id: autreUtilisateurId }, data: { role: "SCANNER" } });
  const affectationAgent = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}/agents`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ email: autreUtilisateur.email }),
  });
  assert.equal(affectationAgent.status, 201, await affectationAgent.clone().text());
  const donneesAffectation = await affectationAgent.json();
  assert.equal(donneesAffectation.donnees.agent.user.id, autreUtilisateurId);

  const listeAgents = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}/agents`, {
    headers: { cookie },
  });
  assert.equal(listeAgents.status, 200);
  assert.ok((await listeAgents.json()).donnees.agents.some((agent) => agent.user.id === autreUtilisateurId));

  const appareilScanner = await fetch(`${origine}/api/v1/organisateur/hors-ligne/devices`, {
    method: "POST",
    headers: { cookie: cookieAutre, "content-type": "application/json" },
    body: JSON.stringify({ eventId: evenementId, label: "Scanner affecté E2E" }),
  });
  assert.equal(appareilScanner.status, 201, await appareilScanner.clone().text());
  const donneesAppareilScanner = await appareilScanner.json();
  const cleAppareilAutre = donneesAppareilScanner.donnees.deviceKey;
  hashCleAppareilAutre = createHash("sha256").update(cleAppareilAutre, "utf8").digest("hex");

  const retraitAgent = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}/agents`, {
    method: "DELETE",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ userId: autreUtilisateurId }),
  });
  assert.equal(retraitAgent.status, 200, await retraitAgent.clone().text());

  const manifesteScannerRevoque = await fetch(
    `${origine}/api/v1/organisateur/hors-ligne/manifest?eventId=${encodeURIComponent(evenementId)}`,
    { headers: { cookie: cookieAutre, "x-ro-device-key": cleAppareilAutre } },
  );
  assert.equal(manifesteScannerRevoque.status, 403);

  const creationAmbassadeur = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}/ambassadors`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Ambassadeur E2E",
      email: "ambassadeur-e2e@example.test",
      phoneE164: "+221771234567",
      commissionRateBps: 1000,
    }),
  });
  assert.equal(creationAmbassadeur.status, 201, await creationAmbassadeur.clone().text());
  const donneesAmbassadeur = await creationAmbassadeur.json();
  const ambassadeurId = donneesAmbassadeur.donnees.ambassadeur.id;
  assert.match(donneesAmbassadeur.donnees.ambassadeur.referralCode, /^RO[A-F0-9]{10}$/);

  const listeAmbassadeurs = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}/ambassadors`, {
    headers: { cookie },
  });
  assert.equal(listeAmbassadeurs.status, 200);
  assert.ok((await listeAmbassadeurs.json()).donnees.ambassadeurs.some((item) => item.id === ambassadeurId));

  const retraitAmbassadeur = await fetch(`${origine}/api/v1/organisateur/evenements/${evenementId}/ambassadors`, {
    method: "DELETE",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ ambassadorId: ambassadeurId }),
  });
  assert.equal(retraitAmbassadeur.status, 200, await retraitAmbassadeur.clone().text());

  const rapport = await fetch(`${origine}/api/v1/organisateur/rapports/summary`, {
    headers: { cookie },
  });
  assert.equal(rapport.status, 200, await rapport.clone().text());
  const donneesRapport = await rapport.json();
  assert.ok(donneesRapport.donnees.stats.eventCount >= 1);
  assert.equal(donneesRapport.donnees.dailySales.length, 90);
  assert.ok(Array.isArray(donneesRapport.donnees.revenue));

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
  hashCleAppareil = createHash("sha256").update(cle, "utf8").digest("hex");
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

  const typeBillet = await prisma.ticketType.create({
    data: { eventId: evenementId, name: "Entrée intégration", price: 5000, quantity: 10 },
    select: { id: true },
  });
  typeBilletId = typeBillet.id;
  process.env.WAVE_WEBHOOK_SECRET = "test-wave-webhook-secret-which-is-long-enough";
  process.env.TICKET_SIGNING_SECRET = "test-ticket-signing-secret-which-is-long-enough";
  const reference = `RT-${randomUUID()}`;
  const accessToken = creerJetonAccesBillets(reference, environnement.BETTER_AUTH_SECRET);
  const providerReference = `cos-checkin-${randomUUID().replaceAll("-", "")}`;
  const commande = await prisma.order.create({
    data: {
      reference,
      ticketAccessTokenHash: hasherJetonAccesBillets(accessToken),
      status: "PENDING",
      currency: "XOF",
      subtotal: 10000,
      serviceFee: 0,
      total: 10000,
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      payment: {
        create: { provider: "WAVE", providerReference, amount: 10000, currency: "XOF", status: "PENDING" },
      },
      items: { create: [{ ticketTypeId: typeBilletId, quantity: 2, unitPrice: 5000 }] },
    },
    select: { id: true, reference: true },
  });
  commandesIds.push(commande.id);

  // Paiement Wave simulé par webhook signé : aucun appel réseau au fournisseur.
  const webhookPayload = JSON.stringify({
    type: "checkout.session.completed",
    data: {
      id: providerReference,
      client_reference: reference,
      amount: "10000",
      currency: "XOF",
      payment_status: "succeeded",
    },
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", process.env.WAVE_WEBHOOK_SECRET)
    .update(timestamp + webhookPayload)
    .digest("hex");
  let webhook;
  // Wave peut rejouer une notification après une erreur transactionnelle temporaire.
  // On reproduit ce comportement sans jamais appeler le fournisseur externe.
  for (let tentative = 0; tentative < 3; tentative += 1) {
    webhook = await fetch(`${origine}/api/v1/paiements/wave/webhook`, {
      method: "POST",
      headers: { "content-type": "application/json", "wave-signature": `t=${timestamp},v1=${signature}` },
      body: webhookPayload,
    });
    if (webhook.status !== 500) break;
  }
  assert.equal(webhook.status, 200, await webhook.clone().text());
  assert.equal((await webhook.json()).donnees.result, "paid");

  const commandePayee = await prisma.order.findUnique({ where: { id: commande.id }, include: { tickets: true } });
  assert.equal(commandePayee?.status, "PAID");
  assert.equal(commandePayee?.tickets.length, 2);
  const billetsPrives = await fetch(
    `${origine}/api/v1/commandes/${encodeURIComponent(reference)}/billets?token=${encodeURIComponent(accessToken)}`,
  );
  assert.equal(billetsPrives.status, 200, await billetsPrives.clone().text());
  const donneesBilletsPrives = (await billetsPrives.json()).donnees;
  assert.equal(donneesBilletsPrives.tickets.length, 2);
  const codeQr = donneesBilletsPrives.tickets[1].code;
  const billetQr = commandePayee.tickets[1];
  const hashBillet = commandePayee.tickets[0].codeHash;

  // Le QR réellement émis après le paiement est accepté une fois, puis refusé au rejeu.
  const controleQr = () => fetch(`${origine}/api/v1/organisateur/controle-billets/qr`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ eventId: evenementId, token: codeQr }),
  });
  const premierControleQr = await controleQr();
  assert.equal(premierControleQr.status, 200, await premierControleQr.clone().text());
  assert.equal((await premierControleQr.json()).donnees.valide, true);
  const secondControleQr = await controleQr();
  assert.equal(secondControleQr.status, 409, await secondControleQr.clone().text());
  assert.equal((await secondControleQr.json()).erreur.code, "BILLET_DEJA_UTILISE");
  assert.equal(await prisma.ticket.count({ where: { id: billetQr.id, status: "USED" } }), 1);

  const operationId = randomUUID();
  const synchroniser = (ticketCodeHash, localOperationId = operationId) => fetch(
    `${origine}/api/v1/organisateur/hors-ligne/sync`,
    {
      method: "POST",
      headers: { cookie, "x-ro-device-key": cle, "content-type": "application/json" },
      body: JSON.stringify({
        operations: [{ localOperationId, eventId: evenementId, payload: { ticketCodeHash } }],
      }),
    },
  );

  const premierControle = await synchroniser(hashBillet);
  assert.equal(premierControle.status, 200, await premierControle.clone().text());
  const premierResultat = (await premierControle.json()).donnees.results[0];
  assert.equal(premierResultat.status, "SYNCED");

  const rejeu = await synchroniser(hashBillet);
  assert.equal(rejeu.status, 200, await rejeu.clone().text());
  assert.equal((await rejeu.json()).donnees.results[0].status, "SYNCED");
  assert.equal(
    await prisma.ticket.count({ where: { id: commande.tickets[0].id, status: "USED" } }),
    1,
    "Le rejeu idempotent ne doit pas créer un second contrôle",
  );

  const conflit = await synchroniser(createHash("sha256").update("autre-billet").digest("hex"));
  assert.equal(conflit.status, 200, await conflit.clone().text());
  assert.equal((await conflit.json()).donnees.results[0].code, "IDEMPOTENCY_CONFLICT");

  // Deux opérations distinctes tentent de contrôler simultanément le même billet.
  const commandeConcurrente = await prisma.order.create({
    data: {
      reference: `E2E-${randomUUID()}`,
      status: "PAID",
      currency: "XOF",
      subtotal: 5000,
      serviceFee: 0,
      total: 5000,
      payment: {
        create: { provider: "WAVE", amount: 5000, currency: "XOF", status: "SUCCEEDED", verifiedAt: new Date() },
      },
      tickets: {
        create: {
          ticketTypeId: typeBilletId,
          codeHash: createHash("sha256").update(randomUUID()).digest("hex"),
        },
      },
    },
    include: { tickets: true },
  });
  commandesIds.push(commandeConcurrente.id);
  const hashBilletConcurrent = commandeConcurrente.tickets[0].codeHash;
  const operationConcurrenteA = randomUUID();
  const operationConcurrenteB = randomUUID();

  const [reponseA, reponseB] = await Promise.all([
    synchroniser(hashBilletConcurrent, operationConcurrenteA),
    synchroniser(hashBilletConcurrent, operationConcurrenteB),
  ]);
  assert.equal(reponseA.status, 200, await reponseA.clone().text());
  assert.equal(reponseB.status, 200, await reponseB.clone().text());
  const resultatA = (await reponseA.json()).donnees.results[0];
  const resultatB = (await reponseB.json()).donnees.results[0];
  assert.equal(
    [resultatA, resultatB].filter((resultat) => resultat.status === "SYNCED").length,
    1,
    "Un seul scanner doit pouvoir valider le billet",
  );
  const operationARejouee = resultatA.status === "RETRY"
    ? (await synchroniser(hashBilletConcurrent, operationConcurrenteA)).json()
    : Promise.resolve(null);
  const operationBRejouee = resultatB.status === "RETRY"
    ? (await synchroniser(hashBilletConcurrent, operationConcurrenteB)).json()
    : Promise.resolve(null);
  const [rejeuA, rejeuB] = await Promise.all([operationARejouee, operationBRejouee]);
  const resultatsFinaux = [
    rejeuA?.donnees?.results?.[0] ?? resultatA,
    rejeuB?.donnees?.results?.[0] ?? resultatB,
  ];
  assert.equal(resultatsFinaux.filter((resultat) => resultat.status === "SYNCED").length, 1);
  assert.equal(
    resultatsFinaux.filter((resultat) => resultat.code === "ALREADY_USED").length,
    1,
    "Le second scanner doit recevoir un rejet explicite de billet déjà utilisé",
  );
  assert.equal(
    await prisma.ticket.count({ where: { orderId: commandeConcurrente.id, status: "USED" } }),
    1,
  );

  const revocation = await fetch(`${origine}/api/v1/organisateur/hors-ligne/devices/${appareil.id}`, {
    method: "DELETE",
    headers: { cookie },
  });
  assert.equal(revocation.status, 200);

  const synchronisationApresRevocation = await synchroniser(hashBillet, randomUUID());
  assert.equal(synchronisationApresRevocation.status, 403, "Un appareil révoqué ne doit plus pouvoir synchroniser des contrôles.");

  const manifesteApresRevocation = await fetch(
    `${origine}/api/v1/organisateur/hors-ligne/manifest?eventId=${encodeURIComponent(evenementId)}`,
    { headers: { cookie, "x-ro-device-key": cle } },
  );
  assert.equal(manifesteApresRevocation.status, 403);
});
