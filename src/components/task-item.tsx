"use client";

import { useOptimistic, useState, useTransition } from "react";
import { PencilIcon } from "lucide-react";
import { toast } from "sonner";
import { setTaskDone } from "@/actions/tasks";
import { Checkbox } from "@/components/ui/checkbox";
import { DeleteTaskButton } from "./delete-task-button";
import { TaskEditForm } from "./task-edit-form";
import { cn } from "@/lib/utils";
import type { TaskView } from "@/lib/meetings";

/** Tarefa com checkbox, editar e excluir; atualiza na hora e salva em segundo plano. */
export function TaskItem({ task }: { task: TaskView }) {
  const [done, setDone] = useOptimistic(task.done);
  const [, startTransition] = useTransition();
  const [removed, setRemoved] = useState(false);
  const [editing, setEditing] = useState(false);

  const toggle = (checked: boolean) =>
    startTransition(async () => {
      setDone(checked);
      try {
        await setTaskDone(task.id, checked);
      } catch {
        toast.error("Não foi possível atualizar a tarefa.");
      }
    });

  if (removed) return null;
  if (editing) {
    return (
      <li className="py-2">
        <TaskEditForm taskId={task.id} description={task.description} date={task.dueDate} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className="flex items-start gap-3 py-2">
      <Checkbox
        id={`task-${task.id}`}
        checked={done}
        onCheckedChange={(v) => toggle(v === true)}
        className="mt-0.5"
      />
      <label htmlFor={`task-${task.id}`} className="min-w-0 flex-1 text-sm leading-5">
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
      <button
        type="button"
        onClick={() => setEditing(true)}
        title="Editar tarefa"
        aria-label={`Editar "${task.description}"`}
        className="mt-0.5 shrink-0 rounded-sm p-1 text-gray-400 transition outline-none hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/50"
      >
        <PencilIcon className="size-3.5" />
      </button>
      <DeleteTaskButton taskId={task.id} title={task.description} onRemoved={() => setRemoved(true)} onRestored={() => setRemoved(false)} />
    </li>
  );
}
