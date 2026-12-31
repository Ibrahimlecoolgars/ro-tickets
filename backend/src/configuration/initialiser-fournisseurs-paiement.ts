import { listerFournisseursPaiementDisponibles, enregistrerFournisseurPaiement } from "../services/paiements/registre-fournisseurs-paiement.js";
import { creerAdaptateurWave } from "../services/paiements/wave.adapter.js";
import { creerAdaptateurPayTech } from "../services/paiements/paytech.adapter.js";

/**
 * Enregistre uniquement les fournisseurs disposant de leurs deux secrets.
 * Les valeurs factices du fichier .env.example ne doivent jamais activer Wave.
 */
export function initialiserFournisseursPaiement(): string[] {
  const apiKey = process.env.WAVE_API_KEY?.trim();
  const webhookSecret = process.env.WAVE_WEBHOOK_SECRET?.trim();
  const secretsDisponibles =
    Boolean(apiKey && webhookSecret) &&
    !apiKey!.startsWith("replace-with-") &&
    !webhookSecret!.startsWith("replace-with-");

  if (secretsDisponibles && !listerFournisseursPaiementDisponibles().includes("WAVE")) {
    enregistrerFournisseurPaiement(creerAdaptateurWave(apiKey!));
  }

  const paytechApiKey = process.env.PAYTECH_API_KEY?.trim();
  const paytechApiSecret = process.env.PAYTECH_API_SECRET?.trim();
  const paytechSecretsDisponibles =
    Boolean(paytechApiKey && paytechApiSecret) &&
    !paytechApiKey!.startsWith("replace-with-") &&
    !paytechApiSecret!.startsWith("replace-with-");

  if (paytechSecretsDisponibles && !listerFournisseursPaiementDisponibles().includes("PAYTECH")) {
    const environnement = process.env.PAYTECH_ENV === "prod" ? "prod" : "test";
    enregistrerFournisseurPaiement(creerAdaptateurPayTech({
      apiKey: paytechApiKey!,
      apiSecret: paytechApiSecret!,
      environnement,
    }));
  }

  return listerFournisseursPaiementDisponibles();
}
