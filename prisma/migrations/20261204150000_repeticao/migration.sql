-- Regra de repetição da tarefa ("d", "s:1,3,5", "m:10"): src/lib/tasks/repeat.ts.
ALTER TABLE "TaskItem" ADD COLUMN "repeat" TEXT;
