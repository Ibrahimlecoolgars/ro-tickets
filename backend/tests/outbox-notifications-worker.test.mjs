import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { prisma } from "../dist/configuration/base-donnees.js";
import { traiterFileNotifications } from "../dist/services/outbox-notifications-worker.js";

after(async () => {
  await prisma.$disconnect();
});

async function creerMessage() {
  const suffixe = randomUUID();
  const client = await prisma.customer.create({
    data: {
      phoneE164: "+221" + suffixe.replaceAll("-", "").slice(0, 12),
      source: "TEST_OUTBOX",
    },
  });
  const message = await prisma.messageLog.create({
    data: {
      customerId: client.id,
      channel: "SMS",
      template: "test.outbox",
      destination: client.phoneE164,
      relatedOrderId: null,
      payload: { test: true },
    },
  });
  return { client, message };
}

test("le worker réserve, envoie et marque le message comme envoyé", async () => {
  const { client, message } = await creerMessage();
  const clesIdempotence = [];

  try {
    const resultat = await traiterFileNotifications({
      async envoyer(input) {
        clesIdempotence.push(input.idempotencyKey);
        assert.equal(input.channel, "SMS");
        assert.equal(input.destination, client.phoneE164);
        return { providerId: "provider-test-123" };
      },
    });

    const enregistre = await prisma.messageLog.findUniqueOrThrow({ where: { id: message.id } });
    assert.equal(resultat.reservees, 1);
    assert.equal(resultat.envoyees, 1);
    assert.equal(enregistre.status, "SENT");
    assert.equal(enregistre.providerId, "provider-test-123");
    assert.equal(enregistre.attempts, 1);
    assert.deepEqual(clesIdempotence, [message.id]);
  } finally {
    await prisma.messageLog.deleteMany({ where: { id: message.id } });
    await prisma.customer.delete({ where: { id: client.id } });
  }
});

test("le worker reprogramme une erreur fournisseur avec un délai", async () => {
  const { client, message } = await creerMessage();

  try {
    const resultat = await traiterFileNotifications({
      async envoyer() {
        throw new Error("Fournisseur temporairement indisponible");
      },
    });

    const enregistre = await prisma.messageLog.findUniqueOrThrow({ where: { id: message.id } });
    assert.equal(resultat.reservees, 1);
    assert.equal(resultat.reprogrammees, 1);
    assert.equal(enregistre.status, "QUEUED");
    assert.equal(enregistre.attempts, 1);
    assert.match(enregistre.lastError ?? "", /temporairement indisponible/);
    assert.ok(enregistre.nextAttemptAt > new Date());
    assert.equal(enregistre.lockedAt, null);
  } finally {
    await prisma.messageLog.deleteMany({ where: { id: message.id } });
    await prisma.customer.delete({ where: { id: client.id } });
  }
});
