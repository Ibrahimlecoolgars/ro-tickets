export type WaveCheckoutRequest = {
  orderId: string;
  amount: number;
  currency: string;
  returnUrl: string;
};

export type WaveCheckoutResult = {
  providerReference: string;
  checkoutUrl: string;
};

export function initiateOrRecoverWaveCheckout(
  input: WaveCheckoutRequest,
  dependencies: {
    apiKey: string | undefined;
    fetchImpl?: typeof fetch;
  },
): Promise<WaveCheckoutResult>;
