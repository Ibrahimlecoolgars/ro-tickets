import type { Prisma } from "@prisma/client";

export function recordPlatformFeeForPaidOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<{ ticketCount: number; feePerTicket: number; amount: number; currency: string }>;

export function recordPlatformFeeReversalForRefundedOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<{ reversed: false } | { reversed: true; amount: number; currency: string }>;
