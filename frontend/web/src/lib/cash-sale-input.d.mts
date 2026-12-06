export type CashSaleLine = { ticketTypeId: string; quantity: number };
export type CashSaleInput = {
  eventId: string;
  requestId: string;
  customer: { phoneE164: string; fullName: string; email: string };
  items: CashSaleLine[];
  ambassadorCode: string | null;
  reference: string;
};
export type CashSaleParseResult =
  | { ok: true; value: CashSaleInput }
  | { ok: false; error: "INCOMPLETE" | "CUSTOMER_INVALID" | "ITEM_INVALID" | "AMBASSADOR_INVALID" };
export function parseCashSaleInput(value: unknown): CashSaleParseResult;
