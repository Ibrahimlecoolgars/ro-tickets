type CashRefundAccess =
  | { user: { id: string; [key: string]: unknown } }
  | { response: Response };

type CashRefundDependencies = {
  authorize: (request: Request) => Promise<CashRefundAccess>;
  prisma: { $transaction: (...args: any[]) => Promise<any> };
  recordPlatformFeeReversal: (...args: any[]) => Promise<unknown>;
  now?: () => Date;
  logger?: { error?: (...args: unknown[]) => void };
};

export function createCashRefundHandler(
  dependencies: CashRefundDependencies
): (request: Request) => Promise<Response>;
