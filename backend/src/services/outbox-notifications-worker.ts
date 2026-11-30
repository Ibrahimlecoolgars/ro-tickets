import { Prisma, type MessageChannel } from "@prisma/client";
import { prisma } from "../configuration/base-donnees.js";

type MessageAEnvoyer = {
  id: string;
  channel: MessageChannel;
  template: string;
  destination: string;
  payload: Prisma.JsonValue;
  attempts: number;
  lockedAt: Date;
};

export type FournisseurNotification = {
  envoyer(input: {
    channel: MessageChannel;
    destination: string;
    template: string;
    payload: Prisma.JsonValue;
    idempotencyKey: string;
  }): Promise<{ providerId?: string }>;
};

const TENTATIVES_MAX = 5;
const BAIL_VERROU_MS = 5 * 60 * 1000;
const DELAI_MIN_MS = 60 * 1000;
const DELAI_MAX_MS = 60 * 60 * 1000;

function delaiNouvelleTentative(attempts: number): number {
  return Math.min(DELAI_MAX_MS, DELAI_MIN_MS * 2 ** Math.max(0, attempts - 1));
}

async function reserverMessages(limite: number): Promise<MessageAEnvoyer[]> {
  const maintenant = new Date();
  const bailExpire = new Date(maintenant.getTime() - BAIL_VERROU_MS);

  return prisma.$transaction(async (tx) => {
    await tx.messageLog.updateMany({
      where: {
        status: "SENDING",
        lockedAt: { lte: bailExpire },
        attempts: { gte: TENTATIVES_MAX },
      },
      data: {
        status: "FAILED",
        lockedAt: null,
        lastError: "Lease du worker expiré après le nombre maximal de tentatives.",
      },
    });

    return tx.$queryRaw<MessageAEnvoyer[]>(Prisma.sql`
    WITH candidats AS (
      SELECT "id"
      FROM "MessageLog"
      WHERE (
        "status" = 'QUEUED'::"MessageStatus"
        AND "nextAttemptAt" <= ${maintenant}
      ) OR (
        "status" = 'SENDING'::"MessageStatus"
        AND "lockedAt" IS NOT NULL
        AND "lockedAt" <= ${bailExpire}
        AND "attempts" < ${TENTATIVES_MAX}
      )
      ORDER BY "queuedAt" ASC
      LIMIT ${limite}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "MessageLog" AS message
    SET
      "status" = 'SENDING'::"MessageStatus",
      "lockedAt" = ${maintenant},
      "attempts" = message."attempts" + 1
    FROM candidats
    WHERE message."id" = candidats."id"
    RETURNING
      message."id",
      message."channel",
      message."template",
      message."destination",
      message."payload",
      message."attempts",
      message."lockedAt"
  `));
  });
}

export async function traiterFileNotifications(
  fournisseur: FournisseurNotification,
  options: { limite?: number } = {},
): Promise<{ reservees: number; envoyees: number; reprogrammees: number; abandonnees: number }> {
  const demande = options.limite ?? 20;
  const limite = Number.isFinite(demande) ? Math.max(1, Math.min(100, Math.floor(demande))) : 20;
  const messages = await reserverMessages(limite);
  let envoyees = 0;
  let reprogrammees = 0;
  let abandonnees = 0;

  for (const message of messages) {
    try {
      const resultat = await fournisseur.envoyer({
        channel: message.channel,
        destination: message.destination,
        template: message.template,
        payload: message.payload,
        idempotencyKey: message.id,
      });

      const maj = await prisma.messageLog.updateMany({
        where: { id: message.id, status: "SENDING", lockedAt: message.lockedAt },
        data: {
          status: "SENT",
          providerId: resultat.providerId ?? null,
          sentAt: new Date(),
          lockedAt: null,
          lastError: null,
        },
      });
      if (maj.count === 1) envoyees += 1;
    } catch (erreur) {
      const definitif = message.attempts >= TENTATIVES_MAX;
      const erreurTexte = (erreur instanceof Error ? erreur.message : "Erreur fournisseur inconnue").slice(0, 1000);
      const maj = await prisma.messageLog.updateMany({
        where: { id: message.id, status: "SENDING", lockedAt: message.lockedAt },
        data: {
          status: definitif ? "FAILED" : "QUEUED",
          lockedAt: null,
          nextAttemptAt: new Date(Date.now() + delaiNouvelleTentative(message.attempts)),
          lastError: erreurTexte,
        },
      });
      if (maj.count === 1) {
        if (definitif) abandonnees += 1;
        else reprogrammees += 1;
      }
    }
  }

  return { reservees: messages.length, envoyees, reprogrammees, abandonnees };
}
