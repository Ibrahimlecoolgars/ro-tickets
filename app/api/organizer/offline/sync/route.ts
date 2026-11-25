import { authorizeApiRole } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { canAccessPublishedEvent } from "@/lib/event-access";
import { createOfflineCheckInSyncHandler } from "@/src/lib/offline/checkin-sync-handler.mjs";

export const runtime = "nodejs";

export const POST = createOfflineCheckInSyncHandler({
  authorize: (request) => authorizeApiRole(["ORGANIZER", "SCANNER", "ADMIN"], request),
  prisma,
  canAccessPublishedEvent,
});
