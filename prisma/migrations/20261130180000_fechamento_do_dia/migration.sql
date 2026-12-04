-- AlterTable
ALTER TABLE "NotionTask" ADD COLUMN "completedAt" DATETIME;

-- CreateTable
CREATE TABLE "DailyClosing" (
    "userId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "done" INTEGER NOT NULL,
    "moved" INTEGER NOT NULL,
    "startWith" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("userId", "date"),
    CONSTRAINT "DailyClosing_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
