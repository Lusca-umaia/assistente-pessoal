-- AlterTable
ALTER TABLE "NotionTask" ADD COLUMN "recurrence" TEXT;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN "notionPageId" TEXT;

-- CreateTable
CREATE TABLE "TaskChange" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "notionPageId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "meetingTaskId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneAt" DATETIME,
    CONSTRAINT "TaskChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiUsage" (
    "userId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("userId", "date", "kind")
);

-- CreateIndex
CREATE INDEX "TaskChange_userId_createdAt_idx" ON "TaskChange"("userId", "createdAt");
