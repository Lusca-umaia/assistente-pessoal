-- Guarda a tarefa antes de editar ou apagar, para desfazer.
ALTER TABLE "TaskChange" ADD COLUMN "snapshot" JSONB;
