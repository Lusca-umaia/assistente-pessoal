-- As tarefas passam a morar aqui. O Notion, se conectado, vira uma cópia sincronizada.

-- CreateTable
CREATE TABLE "TaskItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT,
    "statusGroup" TEXT NOT NULL DEFAULT 'todo',
    "area" TEXT,
    "areaColor" TEXT,
    "priority" TEXT,
    "effort" TEXT,
    "recurrence" TEXT,
    "scheduledDate" TEXT,
    "dueDate" TEXT,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notionPageId" TEXT,
    "url" TEXT,
    "notionEditedAt" DATETIME,
    "syncedAt" DATETIME,
    "notionDirty" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "TaskItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- As tarefas que vieram do Notion continuam ligadas às páginas de lá, com os mesmos ids.
INSERT INTO "TaskItem" ("id", "userId", "title", "status", "statusGroup", "area", "areaColor", "priority", "effort", "recurrence", "scheduledDate", "dueDate", "completedAt", "createdAt", "updatedAt", "notionPageId", "url", "notionEditedAt", "syncedAt")
SELECT "id", "userId", "title", "status", "statusGroup", "area", "areaColor", "priority", "effort", "recurrence", "scheduledDate", "dueDate", "completedAt", "notionEditedAt", "notionEditedAt", "notionPageId", "url", "notionEditedAt", "syncedAt" FROM "NotionTask";

-- CreateTable
CREATE TABLE "Area" (
    "userId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'gray',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("userId", "name"),
    CONSTRAINT "Area_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- As áreas em uso; as que estão vazias no Notion chegam na próxima sincronização.
INSERT INTO "Area" ("userId", "name", "color")
SELECT "userId", "area", COALESCE(MAX("areaColor"), 'gray') FROM "NotionTask" WHERE "area" IS NOT NULL GROUP BY "userId", "area";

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
    "taskItemId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Task_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Task_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "Meeting" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Tarefa de reunião já levada: aponta para a tarefa local da mesma página.
INSERT INTO "new_Task" ("completedAt", "createdAt", "description", "done", "dueDate", "id", "meetingId", "userId", "taskItemId")
SELECT t."completedAt", t."createdAt", t."description", t."done", t."dueDate", t."id", t."meetingId", t."userId",
  CASE WHEN t."notionPageId" IS NULL THEN NULL
       ELSE COALESCE((SELECT n."id" FROM "NotionTask" n WHERE n."userId" = t."userId" AND n."notionPageId" = t."notionPageId"), 0) END
FROM "Task" t;
DROP TABLE "Task";
ALTER TABLE "new_Task" RENAME TO "Task";
CREATE INDEX "Task_userId_done_idx" ON "Task"("userId", "done");
CREATE TABLE "new_TaskChange" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "taskId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "meetingTaskId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "undoneAt" DATETIME,
    CONSTRAINT "TaskChange_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Mudança de uma página que não está mais aqui não tem mais o que desfazer, mas conta no limite do dia.
INSERT INTO "new_TaskChange" ("after", "before", "createdAt", "id", "kind", "meetingTaskId", "origin", "title", "undoneAt", "userId", "taskId")
SELECT c."after", c."before", c."createdAt", c."id", c."kind", c."meetingTaskId", c."origin", c."title", c."undoneAt", c."userId",
  COALESCE((SELECT n."id" FROM "NotionTask" n WHERE n."userId" = c."userId" AND n."notionPageId" = c."notionPageId"), 0)
FROM "TaskChange" c;
DROP TABLE "TaskChange";
ALTER TABLE "new_TaskChange" RENAME TO "TaskChange";
CREATE INDEX "TaskChange_userId_createdAt_idx" ON "TaskChange"("userId", "createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- A tarefa escolhida no fechamento muda de prefixo; o id é o mesmo.
UPDATE "DailyClosing" SET "startWith" = 'local-' || substr("startWith", 8) WHERE "startWith" LIKE 'notion-%';

-- DropTable
DROP INDEX "NotionTask_userId_notionPageId_key";
DROP INDEX "NotionTask_userId_statusGroup_idx";
PRAGMA foreign_keys=off;
DROP TABLE "NotionTask";
PRAGMA foreign_keys=on;

-- CreateIndex
CREATE INDEX "TaskItem_userId_statusGroup_idx" ON "TaskItem"("userId", "statusGroup");

-- CreateIndex
CREATE UNIQUE INDEX "TaskItem_userId_notionPageId_key" ON "TaskItem"("userId", "notionPageId");
