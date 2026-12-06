import { createHmac, timingSafeEqual } from "node:crypto";
import type { EvenementWave } from "../ledger-financier-wave.service.js";
import type {
  AdaptateurFournisseurPaiement,
  CreerSessionPaiement,
  ContexteWebhookPaiement,
  EvenementPaiementNormalise,
} from "./types-fournisseur-paiement.js";

export function verifierEvenementWave(rawBody: string, signature: string | undefined): EvenementWave {
  const secret = process.env.WAVE_WEBHOOK_SECRET;
  if (!secret || !signature) throw new Error("SIGNATURE_ABSENTE");

  const parties = signature.split(",").map((partie) => partie.trim());
  const timestamp = parties.find((partie) => partie.startsWith("t="))?.slice(2);
  const signatures = parties.filter((partie) => partie.startsWith("v1=")).map((partie) => partie.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || signatures.length === 0) throw new Error("SIGNATURE_INVALIDE");
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) throw new Error("SIGNATURE_EXPIREE");

  const attendue = createHmac("sha256", secret).update(timestamp + rawBody).digest();
  const valide = signatures.some((candidate) => {
    if (!/^[a-f0-9]{64}$/i.test(candidate)) return false;
    const recue = Buffer.from(candidate, "hex");
    return recue.length === attendue.length && timingSafeEqual(recue, attendue);
  });
  if (!valide) throw new Error("SIGNATURE_INVALIDE");

  const evenement = JSON.parse(rawBody) as {
    type?: string;
    data?: {
      id?: unknown;
      client_reference?: unknown;
      amount?: unknown;
      currency?: unknown;
      payment_status?: unknown;
    };
  };
  const data = evenement?.data;
  if (!data || typeof data.id !== "string") throw new Error("EVENEMENT_INVALIDE");

  if (evenement.type === "checkout.session.payment_failed") {
    return {
      providerReference: data.id,
      ...(typeof data.client_reference === "string" ? { clientReference: data.client_reference } : {}),
      status: "FAILED",
    };
  }

  if (
    evenement.type !== "checkout.session.completed" ||
    typeof data.client_reference !== "string" ||
    typeof data.amount !== "string" ||
    typeof data.currency !== "string" ||
    data.payment_status !== "succeeded"
  ) throw new Error("EVENEMENT_INVALIDE");

  const amount = Number(data.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("MONTANT_INVALIDE");

  return {
    providerReference: data.id,
    clientReference: data.client_reference,
    status: "PAID",
    amount,
    currency: data.currency,
  };
}

type SessionWave = {
  id?: unknown;
  client_reference?: unknown;
  amount?: unknown;
  currency?: unknown;
  wave_launch_url?: unknown;
};

function extraireSessionWave(session: SessionWave, reference: string, montant: number, devise: string) {
  if (
    session.client_reference !== reference ||
    Number(session.amount) !== montant ||
    session.currency !== devise ||
    typeof session.id !== "string" ||
    !/^cos-[a-zA-Z0-9]+$/.test(session.id) ||
    typeof session.wave_launch_url !== "string"
  ) return null;
  try {
    const url = new URL(session.wave_launch_url);
    if (url.protocol !== "https:" || url.hostname !== "pay.wave.com") return null;
    return { providerReference: session.id, checkoutUrl: url.toString() };
  } catch {
    return null;
  }
}

export async function trouverOuCreerSessionWave(input: {
  reference: string;
  montant: number;
  devise: string;
  retourUrl?: string;
  retourUrlSucces?: string;
  retourUrlEchec?: string;
  apiKey: string;
}) {
  const endpoint = "https://api.wave.com/v1/checkout/sessions";
  const recherche = new URL(endpoint + "/search");
  recherche.searchParams.set("client_reference", input.reference);

  const resultatRecherche = await fetch(recherche, {
    headers: { Authorization: "Bearer " + input.apiKey },
    signal: AbortSignal.timeout(8000),
  });
  if (!resultatRecherche.ok) throw new Error("WAVE_SEARCH_FAILED");
  const corpsRecherche = await resultatRecherche.json() as { result?: SessionWave[] };
  if (!Array.isArray(corpsRecherche.result)) throw new Error("WAVE_SEARCH_INVALID");

  const correspondantes = corpsRecherche.result.filter((session) => session.client_reference === input.reference);
  if (correspondantes.length) {
    const session = correspondantes
      .map((candidate) => extraireSessionWave(candidate, input.reference, input.montant, input.devise))
      .find(Boolean);
    if (!session) throw new Error("WAVE_SESSION_MISMATCH");
    return session;
  }

  const creation = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + input.apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: String(input.montant),
      currency: input.devise,
      client_reference: input.reference,
      success_url: input.retourUrlSucces ?? input.retourUrl,
      error_url: input.retourUrlEchec ?? input.retourUrl,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!creation.ok) throw new Error("WAVE_CREATE_FAILED");
  const session = extraireSessionWave(await creation.json() as SessionWave, input.reference, input.montant, input.devise);
  if (!session) throw new Error("WAVE_CREATE_INVALID");
  return session;
}


/**
 * Adaptateur conforme au contrat commun RO TICKETS.
 * La référence métier stable sert de clé d'idempotence côté Wave :
 * avant toute création, on recherche une session portant cette référence.
 */
export function creerAdaptateurWave(apiKey: string): AdaptateurFournisseurPaiement {
  if (!apiKey.trim()) throw new Error("WAVE_API_KEY_ABSENTE");

  return {
    id: "WAVE",
    async creerSession(input: CreerSessionPaiement) {
      if (!input.reference.trim() || !input.idempotencyKey.trim()) {
        throw new Error("REFERENCE_OU_CLE_IDEMPOTENCE_ABSENTE");
      }
      const session = await trouverOuCreerSessionWave({
        reference: input.reference,
        montant: input.montant,
        devise: input.devise,
        retourUrlSucces: input.urlRetourSucces,
        retourUrlEchec: input.urlRetourEchec,
        apiKey,
      });
      return {
        referenceFournisseur: session.providerReference,
        urlPaiement: session.checkoutUrl,
      };
    },
    async verifierWebhook(input: ContexteWebhookPaiement): Promise<EvenementPaiementNormalise> {
      const signature = Object.entries(input.entetes).find(
        ([nom]) => nom.toLowerCase() === "wave-signature",
      )?.[1];
      const evenement: EvenementWave = verifierEvenementWave(input.corpsBrut, signature);
      return {
        referenceFournisseur: evenement.providerReference,
        ...(evenement.clientReference ? { referenceClient: evenement.clientReference } : {}),
        statut: evenement.status,
        ...(evenement.status === "PAID"
          ? { montant: evenement.amount, devise: evenement.currency }
          : {}),
        dateEvenement: new Date(),
      };
    },
  };
}
