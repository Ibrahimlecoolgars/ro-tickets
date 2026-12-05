export type VerifiedWaveWebhook = {
  providerReference: string;
  clientReference?: string;
  status: "PAID" | "FAILED";
  amount?: number;
  currency?: string;
};

export function verifyWaveWebhook(
  rawBody: string,
  signature: string | null,
  secret: string | undefined,
  now?: number,
): VerifiedWaveWebhook;
