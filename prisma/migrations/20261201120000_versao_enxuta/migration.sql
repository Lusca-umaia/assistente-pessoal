-- DropIndex
DROP INDEX "NotionTask_userId_notionPageId_key";

-- DropIndex
DROP INDEX "NotionTask_userId_statusGroup_idx";

-- DropIndex
DROP INDEX "TaskChange_userId_createdAt_idx";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "AiUsage";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "DailyClosing";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "NotionTask";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "TaskChange";
PRAGMA foreign_keys=on;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Task" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "meetingId" INTEGER,
    "description" TEXT NOT NULL,
    "dueDate" TEXT,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Task_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Task" ("completedAt", "createdAt", "description", "done", "dueDate", "id", "meetingId", "userId") SELECT "completedAt", "createdAt", "description", "done", "dueDate", "id", "meetingId", "userId" FROM "Task";
DROP TABLE "Task";
ALTER TABLE "new_Task" RENAME TO "Task";
CREATE INDEX "Task_userId_done_idx" ON "Task"("userId", "done");
CREATE TABLE "new_User" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "googleId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "picture" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "googleAccessToken" TEXT,
    "googleRefreshToken" TEXT,
    "googleTokenExpiry" DATETIME,
    "googleScopes" TEXT,
    "onboardedAt" DATETIME,
    "displayName" TEXT,
    "nicknames" TEXT,
    "role" TEXT,
    "team" TEXT,
    "area" TEXT,
    "projects" TEXT,
    "summaryDetail" TEXT NOT NULL DEFAULT 'curto',
    "workStart" TEXT NOT NULL DEFAULT '09:00',
    "workEnd" TEXT NOT NULL DEFAULT '18:00'
);
INSERT INTO "new_User" ("area", "createdAt", "displayName", "email", "googleAccessToken", "googleId", "googleRefreshToken", "googleScopes", "googleTokenExpiry", "id", "name", "nicknames", "onboardedAt", "picture", "projects", "role", "summaryDetail", "team", "workEnd", "workStart") SELECT "area", "createdAt", "displayName", "email", "googleAccessToken", "googleId", "googleRefreshToken", "googleScopes", "googleTokenExpiry", "id", "name", "nicknames", "onboardedAt", "picture", "projects", "role", "summaryDetail", "team", "workEnd", "workStart" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

