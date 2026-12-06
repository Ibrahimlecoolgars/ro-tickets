type OfflineSyncAccess =
  | { user: { id: string; [key: string]: unknown } }
  | { response: Response };

type OfflineSyncDependencies = {
  authorize: (request: Request) => Promise<OfflineSyncAccess>;
  prisma: {
    offlineDevice: { findUnique: (...args: any[]) => Promise<any> };
    $transaction: (...args: any[]) => Promise<any>;
  };
  canAccessPublishedEvent: (user: { id: string; [key: string]: unknown }, eventId: string) => Promise<boolean>;
  now?: () => Date;
  logger?: { error?: (...args: unknown[]) => void };
};

export function createOfflineCheckInSyncHandler(
  dependencies: OfflineSyncDependencies
): (request: Request) => Promise<Response>;
