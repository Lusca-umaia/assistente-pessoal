"use client";

import { useOptimistic, useTransition } from "react";
import { CalendarPlusIcon, SendIcon } from "lucide-react";
import { toast } from "sonner";
import { setNotionTaskDoneAction } from "@/actions/notion";
import { setTaskDone } from "@/actions/tasks";
import { Area } from "@/components/area";
import { IconButton } from "@/components/button";
import { CheckButton } from "@/components/check-button";
import { useDashboard } from "@/features/dashboard/context";
import { cn } from "@/lib/utils";
import type { PersonalTask } from "@/services/dashboard/types";
import { dateLabel } from "@/services/tasks/dates";
import { useProposalContext } from "./proposal-context";

/** Quando e prazo, no que ainda não é óbvio pelo lugar em que a tarefa está. */
function dateText(task: PersonalTask, today: string, showDay: boolean) {
  const late = [task.date, task.dueDate].some((d) => d !== null && d < today);
  if (task.dueDate && (task.dueDate !== task.date || late || showDay)) {
    return { text: task.dueDate < today ? `venceu em ${dateLabel(task.dueDate, today)}` : `prazo ${dateLabel(task.dueDate, today)}`, late: task.dueDate < today, due: task.dueDate === today };
  }
  if (late && task.date) return { text: `desde ${dateLabel(task.date, today)}`, late: true, due: false };
  return showDay && task.date ? { text: dateLabel(task.date, today), late: false, due: false } : null;
}

interface Props {
  task: PersonalTask;
  /** Em listas sem dia no título, mostra o dia. */
  showDay?: boolean;
  /** Em listas de uma área só, não repete a área. */
  hideArea?: boolean;
  /** Oferece encaixar num dia. */
  placeable?: boolean;
}

/** Tarefa com caixa de seleção; conclui no Notion (ou no banco, se veio de reunião). */
export function TaskRow({ task, showDay = false, hideArea = false, placeable = false }: Props) {
  const { data } = useDashboard();
  const proposal = useProposalContext();
  const [group, setGroup] = useOptimistic(task.statusGroup);
  const [, startTransition] = useTransition();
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

  const date = dateText(task, data.today, showDay);
  const details = [
    !hideArea && task.area && <Area key="area" name={task.area} color={task.areaColor} />,
    group === "doing" && "em andamento",
    /alta|high/i.test(task.priority ?? "") && "prioridade alta",
    task.recurrence && !/^única$/i.test(task.recurrence) && task.recurrence.toLowerCase(),
    task.source === "meeting" && "de uma reunião",
    date && (
      <span key="date" className={cn(date.late && "text-late", date.due && "text-due")}>
        {date.text}
      </span>
    ),
  ].filter(Boolean);

  return (
    <li className="flex items-start gap-3 py-2.5">
      <CheckButton done={done} title={task.title} onClick={toggle} />

      <div className="min-w-0 flex-1">
        {task.url ? (
          <a
            href={task.url}
            target="_blank"
            rel="noreferrer"
            title="Abrir no Notion"
            className={cn("text-[15px] leading-6 hover:underline hover:underline-offset-4", done ? "text-ink-3 line-through" : "text-ink")}
          >
            {task.title}
          </a>
        ) : (
          <p className={cn("text-[15px] leading-6", done ? "text-ink-3 line-through" : "text-ink")}>{task.title}</p>
        )}
        {details.length > 0 && !done && <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-sm text-ink-3">{details.map((d, i) => <span key={i}>{d}</span>)}</p>}
      </div>

      {placeable && proposal && task.source === "notion" && (
        <IconButton label={`Encaixar "${task.title}" num dia`} onClick={() => void proposal.openPlace(task)} className="-my-1.5">
          <CalendarPlusIcon />
        </IconButton>
      )}
      {task.source === "meeting" && !done && proposal && data.taskOptions && (
        <IconButton label={`Levar "${task.title}" para o Notion`} onClick={() => proposal.openFromMeeting(task)} className="-my-1.5">
          <SendIcon />
        </IconButton>
      )}
    </li>
  );
}
