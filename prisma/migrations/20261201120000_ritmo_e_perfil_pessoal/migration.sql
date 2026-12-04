-- Só acrescenta colunas: recriar "User" apagaria, em cascata, tudo o que depende dela.
ALTER TABLE "User" ADD COLUMN "focusTime" TEXT NOT NULL DEFAULT 'livre';
ALTER TABLE "User" ADD COLUMN "focusMinutes" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "User" ADD COLUMN "maxHours" INTEGER NOT NULL DEFAULT 6;
ALTER TABLE "User" ADD COLUMN "restDays" JSONB;
ALTER TABLE "User" ADD COLUMN "areaOrder" JSONB;
ALTER TABLE "User" ADD COLUMN "tone" TEXT NOT NULL DEFAULT 'padrao';
ALTER TABLE "User" ADD COLUMN "aboutGoals" TEXT;
ALTER TABLE "User" ADD COLUMN "aboutMe" TEXT;
ALTER TABLE "User" ADD COLUMN "aboutAvoid" TEXT;
ALTER TABLE "User" ADD COLUMN "aboutShared" BOOLEAN NOT NULL DEFAULT false;
