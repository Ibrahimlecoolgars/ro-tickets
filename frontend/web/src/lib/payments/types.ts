export type PaymentRequest = { orderId: string; amount: number; currency: string; customerPhone: string; returnUrl: string };
export type PaymentInit = { providerReference: string; checkoutUrl: string };
export interface PaymentProviderAdapter {
  initiate(input: PaymentRequest): Promise<PaymentInit>;
  verifyWebhook(rawBody: string, signature: string | null): Promise<{ providerReference: string; clientReference?: string; status: 'PAID' | 'FAILED'; amount?: number; currency?: string }>;
}
