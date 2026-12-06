import type { MessagingProvider, OutboundMessage, ProviderReceipt } from './types';

export class WhatsAppProvider implements MessagingProvider {
  readonly channel = 'WHATSAPP' as const;
  async send(_message: OutboundMessage): Promise<ProviderReceipt> {
    if (!process.env.WHATSAPP_ACCESS_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) {
      throw new Error('WhatsApp Cloud API non configurée : identifiants manquants.');
    }
    // TODO: appeler l'API officielle WhatsApp Business Cloud depuis le serveur,
    // vérifier les réponses et webhooks, gérer les modèles approuvés et les retries.
    throw new Error('Connecteur WhatsApp en attente de configuration fournisseur.');
  }
}
