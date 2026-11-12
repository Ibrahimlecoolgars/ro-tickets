import type { PaymentProviderAdapter } from './types';
// À implémenter selon le pays et le produit Orange Money marchand retenu.
export const orangeMoneyAdapter: PaymentProviderAdapter = {
  async initiate() { throw new Error('Orange Money non configuré : contrat et identifiants requis.'); },
  async verifyWebhook() { throw new Error('Vérification Orange Money non configurée.'); }
};
