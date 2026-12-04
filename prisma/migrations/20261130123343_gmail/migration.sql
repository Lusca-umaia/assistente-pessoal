-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
    "gmailEnabled" BOOLEAN NOT NULL DEFAULT false,
    "onboardedAt" DATETIME,
    "displayName" TEXT,
    "nicknames" TEXT,
    "role" TEXT,
    "team" TEXT,
    "area" TEXT,
    "projects" TEXT,
    "summaryDetail" TEXT NOT NULL DEFAULT 'curto',
    "workStart" TEXT NOT NULL DEFAULT '09:00',
    "workEnd" TEXT NOT NULL DEFAULT '18:00',
    "notionToken" TEXT,
    "notionDatabaseId" TEXT,
    "notionDatabaseTitle" TEXT,
    "notionSyncedAt" DATETIME,
    "notionSyncError" TEXT
);
INSERT INTO "new_User" ("area", "createdAt", "displayName", "email", "googleAccessToken", "googleId", "googleRefreshToken", "googleTokenExpiry", "id", "name", "nicknames", "notionDatabaseId", "notionDatabaseTitle", "notionSyncError", "notionSyncedAt", "notionToken", "onboardedAt", "picture", "projects", "role", "summaryDetail", "team", "workEnd", "workStart") SELECT "area", "createdAt", "displayName", "email", "googleAccessToken", "googleId", "googleRefreshToken", "googleTokenExpiry", "id", "name", "nicknames", "notionDatabaseId", "notionDatabaseTitle", "notionSyncError", "notionSyncedAt", "notionToken", "onboardedAt", "picture", "projects", "role", "summaryDetail", "team", "workEnd", "workStart" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
