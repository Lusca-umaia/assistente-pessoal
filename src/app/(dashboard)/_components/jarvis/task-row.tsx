"use client";

import { useOptimistic, useState, useTransition } from "react";
import { CheckIcon, PencilIcon } from "lucide-react";
import { toast } from "sonner";
import { setTaskDone } from "@/actions/tasks";
import { DeleteTaskButton } from "@/components/delete-task-button";
import { TaskEditForm } from "@/components/task-edit-form";
import { cn } from "@/lib/utils";
import type { PersonalTask } from "../../types";

const shortDate = (date: string) => date.split("-").reverse().slice(0, 2).join("/");

/** Tarefa com caixa de seleção (marca como feita ou reabre), editar e excluir. */
export function TaskRow({ task, today }: { task: PersonalTask; today: string }) {
  const [done, setDone] = useOptimistic(task.done);
  const [, startTransition] = useTransition();
  const [removed, setRemoved] = useState(false);
  const [editing, setEditing] = useState(false);
  const overdue = !done && task.date !== null && task.date < today;

  const toggle = () =>
    startTransition(async () => {
      const next = !done;
      setDone(next);
      try {
        await setTaskDone(task.id, next);
        if (next) toast.success(`Concluída: ${task.title}`);
      } catch {
        toast.error("Não foi possível atualizar a tarefa.");
      }
    });

  const details = [task.meetingTitle && "de reunião", overdue && `atrasada desde ${shortDate(task.date!)}`].filter(Boolean);

  if (removed) return null;
  if (editing) {
    return (
      <li className="py-2.5">
        <TaskEditForm taskId={task.id} description={task.title} date={task.date} onDone={() => setEditing(false)} />
      </li>
    );
  }

  return (
    <li className="group flex items-start gap-3 py-2.5">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? `Reabrir "${task.title}"` : `Concluir "${task.title}"`}
        onClick={toggle}
        className={cn(
          "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-[3px] border transition-all outline-none focus-visible:ring-2 focus-visible:ring-hud-cyan/60",
          done
            ? "border-hud-cyan bg-hud-cyan text-black"
            : overdue
              ? "border-hud-red/60 hover:bg-hud-red/10"
              : "border-hud-cyan/40 hover:border-hud-cyan hover:bg-hud-cyan/10",
        )}
      >
        {done && <CheckIcon className="size-3.5" strokeWidth={3} />}
      </button>

      <div className="min-w-0 flex-1">
        <p className={cn("text-sm leading-5 text-gray-800", done && "text-gray-400 line-through decoration-hud-cyan/50")}>
          {task.title}
        </p>
        {details.length > 0 && (
          <p className={cn("mt-1 text-[11px] text-gray-500", overdue && "text-hud-red")} title={task.meetingTitle ?? undefined}>
            {details.join(" · ")}
          </p>
        )}
      </div>

      {/* Discretos: aparecem ao passar o mouse ou focar com o teclado. */}
      <button
        type="button"
        onClick={() => setEditing(true)}
        title="Editar tarefa"
        aria-label={`Editar "${task.title}"`}
        className="mt-0.5 shrink-0 rounded-sm p-1 text-gray-400 transition outline-none hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/50 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100"
      >
        <PencilIcon className="size-3.5" />
      </button>
      <DeleteTaskButton
        taskId={task.id}
        title={task.title}
        onRemoved={() => setRemoved(true)}
        onRestored={() => setRemoved(false)}
        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100"
      />
    </li>
  );
}
