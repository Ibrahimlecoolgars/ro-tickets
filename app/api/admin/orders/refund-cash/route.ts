import { authorizeAdminPermission } from "@/lib/admin-permissions";
import { prisma } from "@/lib/prisma";
import { recordPlatformFeeReversalForRefundedOrder } from "@/src/lib/finance/platform-fees";
import { createCashRefundHandler } from "@/src/lib/cash-refund-handler.mjs";

export const runtime = "nodejs";

export const POST = createCashRefundHandler({
  authorize: (request) => authorizeAdminPermission("REFUNDS_MANAGE", request),
  prisma,
  recordPlatformFeeReversal: recordPlatformFeeReversalForRefundedOrder,
});
