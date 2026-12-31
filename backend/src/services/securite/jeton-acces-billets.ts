import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export function creerJetonAccesBillets(reference: string, secret: string): string {
  if (!secret || secret.length < 32) {
    throw new Error("SECRET_JETON_BILLET_INVALIDE");
  }
  return createHmac("sha256", secret)
    .update("ro-tickets:ticket-access:" + reference)
    .digest("base64url");
}

export function hasherJetonAccesBillets(jeton: string): string {
  return createHash("sha256").update(jeton, "utf8").digest("hex");
}

export function verifierJetonAccesBillets(jeton: string, hashAttendu: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(hashAttendu)) return false;
  const hashRecu = createHash("sha256").update(jeton, "utf8").digest();
  const hashStocke = Buffer.from(hashAttendu, "hex");
  return hashStocke.length === hashRecu.length && timingSafeEqual(hashStocke, hashRecu);
}
