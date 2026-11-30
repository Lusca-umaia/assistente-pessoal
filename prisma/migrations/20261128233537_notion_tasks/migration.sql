-- AlterTable
ALTER TABLE "User" ADD COLUMN "notionSyncError" TEXT;
ALTER TABLE "User" ADD COLUMN "notionSyncedAt" DATETIME;

-- CreateTable
CREATE TABLE "NotionTask" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "notionPageId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT,
    "statusGroup" TEXT NOT NULL DEFAULT 'todo',
    "area" TEXT,
    "areaColor" TEXT,
    "priority" TEXT,
    "effort" TEXT,
    "scheduledDate" TEXT,
    "dueDate" TEXT,
    "url" TEXT NOT NULL,
    "notionEditedAt" DATETIME NOT NULL,
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "NotionTask_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "NotionTask_userId_statusGroup_idx" ON "NotionTask"("userId", "statusGroup");

-- CreateIndex
CREATE UNIQUE INDEX "NotionTask_userId_notionPageId_key" ON "NotionTask"("userId", "notionPageId");
