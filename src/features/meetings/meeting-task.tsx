"use client";

import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";
import { setTaskDone } from "@/actions/tasks";
import { CheckButton } from "@/components/check-button";
import type { TaskView } from "@/lib/meetings";
import { cn } from "@/lib/utils";

/** Tarefa identificada na transcrição. */
export function MeetingTask({ task }: { task: TaskView }) {
  const [done, setDone] = useOptimistic(task.done);
  const [, startTransition] = useTransition();

  const toggle = () =>
    startTransition(async () => {
      setDone(!done);
      try {
        await setTaskDone(task.id, !done);
      } catch {
        toast.error("Não foi possível atualizar a tarefa.");
      }
    });

  return (
    <li className="flex items-start gap-3 py-2.5">
      <CheckButton done={done} title={task.description} onClick={toggle} />
      <div className="min-w-0 text-[15px] leading-6">
        <p className={cn(done ? "text-ink-3 line-through" : "text-ink")}>{task.description}</p>
        {task.dueDate && !done && <p className="text-sm text-ink-3">até {task.dueDate.split("-").reverse().join("/")}</p>}
      </div>
    </li>
  );
}
