"use client";

import { useOptimistic, useTransition } from "react";
import { ArrowUpRightIcon, CheckIcon, FlameIcon, SendIcon } from "lucide-react";
import { toast } from "sonner";
import { setNotionTaskDoneAction } from "@/actions/notion";
import { setTaskDone } from "@/actions/tasks";
import { cn } from "@/lib/utils";
import { useDashboard } from "@/features/dashboard/context";
import type { PersonalTask } from "@/services/dashboard/types";
import { AreaChip } from "@/components/hud";
import { useProposalContext } from "./proposal-context";

const shortDate = (date: string) => date.split("-").reverse().slice(0, 2).join("/");

/** Tarefa com caixa de seleção; conclui no Notion (ou no banco, se veio de reunião). */
export function TaskRow({ task, today, overdue = false }: { task: PersonalTask; today: string; overdue?: boolean }) {
  const [group, setGroup] = useOptimistic(task.statusGroup);
  const [, startTransition] = useTransition();
  const proposal = useProposalContext();
  const { data } = useDashboard();
  const done = group === "done";

  const toggle = () =>
    startTransition(async () => {
      const next = !done;
      setGroup(next ? "done" : "todo");
      try {
        if (task.source === "notion") {
          const result = await setNotionTaskDoneAction(task.id, next);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
        } else await setTaskDone(task.id, next);
        if (next) toast.success(`Concluída: ${task.title}`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível atualizar a tarefa.");
      }
    });

  const high = /alta|high/i.test(task.priority ?? "");
  const dueLabel =
    task.dueDate && task.dueDate !== task.date
      ? `prazo ${task.dueDate === today ? "hoje" : shortDate(task.dueDate)}`
      : overdue && task.date
        ? `desde ${shortDate(task.date)}`
        : null;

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
            ? "border-hud-cyan bg-hud-cyan text-black shadow-[0_0_10px_-2px_var(--color-hud-cyan)]"
            : overdue
              ? "border-hud-red/60 hover:bg-hud-red/10"
              : "border-hud-cyan/40 hover:border-hud-cyan hover:bg-hud-cyan/10",
        )}
      >
        {done && <CheckIcon className="size-3.5" strokeWidth={3} />}
      </button>

      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-sm leading-5 text-gray-800 transition-colors",
            done && "text-gray-400 line-through decoration-hud-cyan/50",
          )}
        >
          {high && !done && <FlameIcon className="mr-1 mb-0.5 inline size-3.5 text-hud-gold" aria-label="Prioridade alta" />}
          {task.title}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-500">
          {task.area && <AreaChip name={task.area} color={task.areaColor} />}
          {group === "doing" && <span className="text-hud-cyan">● em andamento</span>}
          {task.effort && <span>{task.effort}</span>}
          {task.recurrence && !/^única$/i.test(task.recurrence) && <span>{task.recurrence.toLowerCase()}</span>}
          {task.source === "meeting" && <span>de reunião</span>}
          {dueLabel && <span className={cn(overdue && "text-hud-red", task.dueDate === today && "text-hud-gold")}>{dueLabel}</span>}
        </div>
      </div>

      {task.source === "meeting" && !done && proposal && data.taskOptions && (
        <button
          type="button"
          onClick={() => proposal.openFromMeeting(task)}
          title="Levar para o Notion"
          aria-label={`Levar "${task.title}" para o Notion`}
          className="mt-0.5 rounded-sm p-1 text-gray-400 transition hover:text-hud-cyan focus-visible:text-hud-cyan"
        >
          <SendIcon className="size-3.5" />
        </button>
      )}
      {task.url && (
        <a
          href={task.url}
          target="_blank"
          rel="noreferrer"
          title="Abrir no Notion"
          className="mt-0.5 rounded-sm p-1 text-gray-400 opacity-0 transition group-hover:opacity-100 hover:text-hud-cyan focus-visible:opacity-100"
        >
          <ArrowUpRightIcon className="size-3.5" />
        </a>
      )}
    </li>
  );
}
