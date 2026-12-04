-- Nome da agenda do Google de onde veio o evento; null: a principal.
ALTER TABLE "Meeting" ADD COLUMN "calendar" TEXT;
