-- CreateTable
CREATE TABLE "IntegrationSetting" (
    "userId" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "config" JSONB,
    "updatedAt" DATETIME NOT NULL,

    PRIMARY KEY ("userId", "key"),
    CONSTRAINT "IntegrationSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- O Gmail já conectado continua conectado.
INSERT INTO "IntegrationSetting" ("userId", "key", "enabled", "updatedAt")
SELECT "id", 'gmail', true, CURRENT_TIMESTAMP FROM "User" WHERE "gmailEnabled" = true;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "gmailEnabled";
