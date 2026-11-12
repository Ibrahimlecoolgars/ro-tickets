-- CreateTable
CREATE TABLE "EventAgent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "EventAgent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventAgent_userId_revokedAt_idx" ON "EventAgent"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "EventAgent_eventId_revokedAt_idx" ON "EventAgent"("eventId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EventAgent_eventId_userId_key" ON "EventAgent"("eventId", "userId");

-- AddForeignKey
ALTER TABLE "EventAgent" ADD CONSTRAINT "EventAgent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAgent" ADD CONSTRAINT "EventAgent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventAgent" ADD CONSTRAINT "EventAgent_assignedBy_fkey" FOREIGN KEY ("assignedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
