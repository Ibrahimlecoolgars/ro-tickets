import type { MessagingProvider, OutboundMessage, ProviderReceipt } from './types';

export class SmsProvider implements MessagingProvider {
  readonly channel = 'SMS' as const;
  async send(_message: OutboundMessage): Promise<ProviderReceipt> {
    if (!process.env.SMS_API_KEY || !process.env.SMS_API_URL) {
      throw new Error('Fournisseur SMS non configuré : identifiants manquants.');
    }
    // TODO: intégrer le fournisseur SMS retenu après validation du pays, du prix,
    // des expéditeurs autorisés, des accusés de réception et de la signature webhook.
    throw new Error('Connecteur SMS en attente de configuration fournisseur.');
  }
}
