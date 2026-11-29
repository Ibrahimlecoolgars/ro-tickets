type AmbassadorCommissionInput = { subtotal: number; rateBps: number };
export function calculateAmbassadorCommission(input: AmbassadorCommissionInput): number;
export function recordAmbassadorCommissionForPaidOrder(tx: unknown, orderId: string): Promise<unknown>;
