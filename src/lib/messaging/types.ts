export type MessageChannel = 'WHATSAPP' | 'SMS';
export type MessagePurpose = 'TRANSACTIONAL' | 'MARKETING';

export type OutboundMessage = {
  to: string;
  template: string;
  variables: Record<string, string>;
  purpose: MessagePurpose;
};

export type ProviderReceipt = { providerMessageId: string };

export interface MessagingProvider {
  readonly channel: MessageChannel;
  send(message: OutboundMessage): Promise<ProviderReceipt>;
}

// Les notifications transactionnelles (confirmation, billet, changement d'événement)
// sont distinctes des campagnes marketing, qui exigent un consentement vérifiable.
