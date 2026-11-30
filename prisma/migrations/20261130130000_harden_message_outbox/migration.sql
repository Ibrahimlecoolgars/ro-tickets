-- Durable outbox leases and retry scheduling.
ALTER TABLE "MessageLog"
  ADD COLUMN "lockedAt" TIMESTAMP(3),
  ADD COLUMN "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DROP INDEX IF EXISTS "MessageLog_status_queuedAt_idx";
CREATE INDEX "MessageLog_status_nextAttemptAt_queuedAt_idx"
  ON "MessageLog"("status", "nextAttemptAt", "queuedAt");

CREATE UNIQUE INDEX "MessageLog_relatedOrderId_channel_template_key"
  ON "MessageLog"("relatedOrderId", "channel", "template");
