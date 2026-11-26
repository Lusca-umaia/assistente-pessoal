"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setTaskDone } from "@/actions/tasks";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { TaskView } from "@/lib/meetings";

/** Tarefa com checkbox; atualiza na hora e salva em segundo plano. */
export function TaskItem({ task }: { task: TaskView }) {
  const [done, setDone] = useOptimistic(task.done);
  const [, startTransition] = useTransition();

  const toggle = (checked: boolean) =>
    startTransition(async () => {
      setDone(checked);
      try {
        await setTaskDone(task.id, checked);
      } catch {
        toast.error("Não foi possível atualizar a tarefa.");
      }
    });

  return (
    <li className="flex items-start gap-3 py-2">
      <Checkbox
        id={`task-${task.id}`}
        checked={done}
        onCheckedChange={(v) => toggle(v === true)}
        className="mt-0.5"
      />
      <label htmlFor={`task-${task.id}`} className="text-sm leading-5">
        <span className={cn("text-foreground", done && "text-muted-foreground line-through")}>
          {task.description}
        </span>
        {(task.dueDate || task.meetingTitle) && (
          <span className="block text-xs text-muted-foreground">
            {[
              task.dueDate && `até ${task.dueDate.split("-").reverse().join("/")}`,
              task.meetingTitle,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </label>
    </li>
  );
}
