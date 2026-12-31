import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type {
  AdaptateurFournisseurPaiement,
  CreerSessionPaiement,
  ContexteWebhookPaiement,
  EvenementPaiementNormalise,
} from "./types-fournisseur-paiement.js";

type NotificationPayTech = {
  type_event?: unknown;
  ref_command?: unknown;
  token?: unknown;
  item_price?: unknown;
  final_item_price?: unknown;
  currency?: unknown;
  api_key_sha256?: unknown;
  api_secret_sha256?: unknown;
  hmac_compute?: unknown;
};

function comparerHex(a: string, b: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  const gauche = Buffer.from(a, "hex");
  const droite = Buffer.from(b, "hex");
  return gauche.length === droite.length && timingSafeEqual(gauche, droite);
}

function decoderNotification(corps: string): NotificationPayTech {
  let valeur: unknown;
  try {
    valeur = JSON.parse(corps);
  } catch {
    const formulaire = new URLSearchParams(corps);
    valeur = Object.fromEntries(formulaire.entries());
  }
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) {
    throw new Error("PAYTECH_NOTIFICATION_INVALIDE");
  }
  return valeur as NotificationPayTech;
}

/** Vérifie le HMAC documenté par PayTech avant toute normalisation IPN. */
export function verifierNotificationPayTech(
  corpsBrut: string,
  apiKey: string,
  apiSecret: string,
): EvenementPaiementNormalise {
  if (!apiKey.trim() || !apiSecret.trim()) throw new Error("PAYTECH_SECRETS_ABSENTS");
  const notification = decoderNotification(corpsBrut);
  const reference = notification.ref_command;
  const token = notification.token;
  const type = notification.type_event;
  if (typeof reference !== "string" || !reference.trim() || typeof token !== "string" || !token.trim()) {
    throw new Error("PAYTECH_NOTIFICATION_INVALIDE");
  }

  const prix = notification.final_item_price ?? notification.item_price;
  const montant = typeof prix === "number" ? prix : Number(prix);
  if (!Number.isSafeInteger(montant) || montant <= 0) throw new Error("PAYTECH_MONTANT_INVALIDE");

  if (typeof notification.hmac_compute === "string" && notification.hmac_compute.length > 0) {
    const message = `${prix}|${reference}|${apiKey}`;
    const attendu = createHmac("sha256", apiSecret).update(message).digest("hex");
    if (!comparerHex(attendu, notification.hmac_compute)) throw new Error("PAYTECH_HMAC_INVALIDE");
  } else {
    const cleAttendue = createHash("sha256").update(apiKey).digest("hex");
    const secretAttendu = createHash("sha256").update(apiSecret).digest("hex");
    if (
      typeof notification.api_key_sha256 !== "string" ||
      typeof notification.api_secret_sha256 !== "string" ||
      !comparerHex(cleAttendue, notification.api_key_sha256) ||
      !comparerHex(secretAttendu, notification.api_secret_sha256)
    ) throw new Error("PAYTECH_SIGNATURE_INVALIDE");
  }

  if (type !== "sale_complete" && type !== "sale_canceled") {
    throw new Error("PAYTECH_TYPE_EVENEMENT_NON_GERE");
  }
  if (type === "sale_canceled") {
    return { referenceFournisseur: token, referenceClient: reference, statut: "FAILED", dateEvenement: new Date() };
  }

  if (typeof notification.currency !== "string" || notification.currency.toUpperCase() !== "XOF") {
    throw new Error("PAYTECH_DEVISE_INVALIDE");
  }
  return {
    referenceFournisseur: token,
    referenceClient: reference,
    statut: "PAID",
    montant,
    devise: "XOF",
    dateEvenement: new Date(),
  };
}

type ReponseCreationPayTech = {
  success?: unknown;
  token?: unknown;
  redirect_url?: unknown;
  redirectUrl?: unknown;
};

export function creerAdaptateurPayTech(configuration: {
  apiKey: string;
  apiSecret: string;
  environnement?: "test" | "prod";
  methodes?: string;
}): AdaptateurFournisseurPaiement {
  const apiKey = configuration.apiKey.trim();
  const apiSecret = configuration.apiSecret.trim();
  if (!apiKey || !apiSecret) throw new Error("PAYTECH_SECRETS_ABSENTS");

  return {
    id: "PAYTECH",
    async creerSession(input: CreerSessionPaiement) {
      if (!input.reference.trim() || !input.idempotencyKey.trim()) {
        throw new Error("REFERENCE_OU_CLE_IDEMPOTENCE_ABSENTE");
      }
      if (!Number.isSafeInteger(input.montant) || input.montant <= 0 || input.devise.toUpperCase() !== "XOF") {
        throw new Error("PAYTECH_MONTANT_OU_DEVISE_INVALIDE");
      }

      const nom = `Billets RO TICKETS - ${input.reference}`.slice(0, 120);
      const reponse = await fetch("https://paytech.sn/api/payment/request-payment", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          API_KEY: apiKey,
          API_SECRET: apiSecret,
        },
        body: JSON.stringify({
          item_name: nom,
          item_price: input.montant,
          currency: "XOF",
          ref_command: input.reference,
          command_name: nom,
          target_payment: configuration.methodes ?? "Wave, Orange Money",
          env: configuration.environnement ?? "test",
          success_url: input.urlRetourSucces,
          cancel_url: input.urlRetourEchec,
          custom_field: JSON.stringify(input.metadata ?? {}),
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!reponse.ok) throw new Error("PAYTECH_CREATION_SESSION_ECHOUEE");
      const resultat = await reponse.json() as ReponseCreationPayTech;
      const urlBrute = resultat.redirect_url ?? resultat.redirectUrl;
      if (resultat.success !== 1 || typeof resultat.token !== "string" || typeof urlBrute !== "string") {
        throw new Error("PAYTECH_REPONSE_SESSION_INVALIDE");
      }
      let url: URL;
      try { url = new URL(urlBrute); } catch { throw new Error("PAYTECH_URL_PAIEMENT_INVALIDE"); }
      if (url.protocol !== "https:" || url.hostname !== "paytech.sn") {
        throw new Error("PAYTECH_URL_PAIEMENT_INVALIDE");
      }
      return { referenceFournisseur: resultat.token, urlPaiement: url.toString() };
    },
    async verifierWebhook(input: ContexteWebhookPaiement): Promise<EvenementPaiementNormalise> {
      return verifierNotificationPayTech(input.corpsBrut, apiKey, apiSecret);
    },
  };
}
