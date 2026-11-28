export type TicketInventoryInput = {
  quantity: number;
  sold: number;
  reserved?: number;
  salesStart?: Date | string | null;
  salesEnd?: Date | string | null;
  now?: Date | string;
};

export type TicketInventoryResult = {
  remaining: number;
  reserved: number;
  withinSalesWindow: boolean;
  available: boolean;
};

export function calculateTicketInventory(
  input: TicketInventoryInput
): TicketInventoryResult;
