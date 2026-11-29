export type CheckoutFingerprintInput = {
  eventId: string;
  method: "WAVE" | "CASH";
  customer: {
    phoneE164: string;
    fullName: string;
    email: string;
  };
  items: Array<{ ticketTypeId: string; quantity: number }>;
  ambassadorCode?: string;
};

export function createCheckoutFingerprint(
  input: CheckoutFingerprintInput,
  secret: string | undefined,
): string;
