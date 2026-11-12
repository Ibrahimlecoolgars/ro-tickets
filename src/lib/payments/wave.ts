import type { PaymentProviderAdapter } from './types';
import { verifyWaveWebhook } from './wave-webhook.mjs';
import { initiateOrRecoverWaveCheckout } from './wave-checkout.mjs';

export async function expireWaveCheckout(sessionId: string) {
  const apiKey = process.env.WAVE_API_KEY;
  if (!apiKey) throw new Error('Wave non configuré : clé API marchande manquante.');
  if (!/^cos-[a-zA-Z0-9]+$/.test(sessionId)) throw new Error('Référence de session Wave invalide.');
  const url = `https://api.wave.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`;
  const getStatus = async () => {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Wave n’a pas confirmé l’état de la session (${response.status}).`);
    const session: unknown = await response.json();
    if (!session || typeof session !== 'object') throw new Error('État de session Wave invalide.');
    const value = session as Record<string, unknown>;
    if (value.payment_status === 'succeeded' || value.checkout_status === 'complete') {
      throw new Error('Paiement Wave déjà effectué; annulation refusée.');
    }
    return value.checkout_status;
  };

  const currentStatus = await getStatus();
  if (currentStatus === 'expired') return;
  if (currentStatus !== 'open') throw new Error('La session Wave n’est pas dans un état annulable.');

  const response = await fetch(`${url}/expire`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Wave n’a pas pu fermer la session (${response.status}).`);
  const finalStatus = await getStatus();
  if (finalStatus !== 'expired') throw new Error('Wave n’a pas confirmé la fermeture de la session.');
}

export const waveAdapter: PaymentProviderAdapter = {
  async initiate(input) {
    const apiKey = process.env.WAVE_API_KEY;
    const appUrl = process.env.APP_URL;
    if (!appUrl || new URL(appUrl).protocol !== 'https:') {
      throw new Error('Wave nécessite une URL publique HTTPS dans APP_URL.');
    }
    return initiateOrRecoverWaveCheckout({
      orderId: input.orderId,
      amount: input.amount,
      currency: input.currency,
      returnUrl: `${appUrl}/checkout/status?reference=${encodeURIComponent(input.orderId)}`,
    }, { apiKey });
  },
  async verifyWebhook(rawBody, signature) {
    const secret = process.env.WAVE_WEBHOOK_SECRET;
    return verifyWaveWebhook(rawBody, signature, secret);
  }
};
