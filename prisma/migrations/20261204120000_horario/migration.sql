-- Hora marcada da tarefa ("18:30"), para as que têm horário certo, como academia ou aula.
ALTER TABLE "TaskItem" ADD COLUMN "startTime" TEXT;
