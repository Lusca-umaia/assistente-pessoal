"use client";

import { useOptimistic, useState, useTransition } from "react";
import { CalendarPlusIcon, PencilIcon, RepeatIcon, SendIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { deleteMeetingTaskAction, deleteTaskItemAction, setTaskDone, setTaskItemDoneAction } from "@/actions/tasks";
import { Area } from "@/components/area";
import { Button, IconButton } from "@/components/button";
import { CheckButton } from "@/components/check-button";
import { useDashboard } from "@/context/dashboard-context";
import { cn } from "@/utils/cn";
import type { PersonalTask } from "@/@types/dashboard";
import { dateLabel, minutesOfTime } from "@/lib/tasks/dates";
import { clockLabel } from "@/lib/focus/plan";
import { describeRepeat } from "@/lib/tasks/repeat";
import { FormTaskProvider } from "@/context/form-task-context";
import { useProposalContext } from "@/context/proposal-context";
import { TaskEditForm } from "./task-edit-form";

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

/** Tarefa com caixa de seleção, editar e excluir. Mudanças também vão para o Notion, se a tarefa tem página lá. */
export function TaskRow({ task, showDay = false, hideArea = false, placeable = false }: Props) {
  const { data } = useDashboard();
  const proposal = useProposalContext();
  const [group, setGroup] = useOptimistic(task.statusGroup);
  const [, startTransition] = useTransition();
  const [mode, setMode] = useState<"view" | "edit" | "confirm-delete" | "deleted">("view");
  const [deleting, startDelete] = useTransition();
  const done = group === "done";

  const remove = () =>
    startDelete(async () => {
      const action = task.source === "local" ? deleteTaskItemAction : deleteMeetingTaskAction;
      const result = await action(task.id).catch(() => null);
      if (!result?.ok) {
        setMode("view");
        return void toast.error(result?.error ?? "Não foi possível excluir a tarefa.");
      }
      setMode("deleted");
      toast.success(`Excluída: ${task.title}`);
    });

  const toggle = () =>
    startTransition(async () => {
      const next = !done;
      setGroup(next ? "done" : "todo");
      try {
        if (task.source === "local") {
          const result = await setTaskItemDoneAction(task.id, next);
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
    task.time && (
      <span key="time" className="narrow text-ink-2">
        {task.time}
        {task.minutes ? `–${clockLabel(minutesOfTime(task.time) + task.minutes)}` : ""}
      </span>
    ),
    !hideArea && task.area && <Area key="area" name={task.area} color={task.areaColor} />,
    group === "doing" && "em andamento",
    /alta|high/i.test(task.priority ?? "") && "prioridade alta",
    task.repeat && (
      <span key="repeat" className="inline-flex items-center gap-1">
        <RepeatIcon className="size-3.5" aria-hidden />
        {describeRepeat(task.repeat)}
      </span>
    ),
    task.source === "meeting" && "de uma reunião",
    date && (
      <span key="date" className={cn(date.late && "text-late", date.due && "text-due")}>
        {date.text}
      </span>
    ),
  ].filter(Boolean);

  if (mode === "deleted") return null;
  if (mode === "edit") {
    return (
      <li className="py-3">
        <FormTaskProvider task={task} onDone={() => setMode("view")}>
          <TaskEditForm />
        </FormTaskProvider>
      </li>
    );
  }

  return (
    <li className="group flex flex-wrap items-start gap-3 py-2.5">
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

      {placeable && proposal && task.source === "local" && (
        <IconButton label={`Encaixar "${task.title}" num dia`} onClick={() => void proposal.openPlace(task)} className="-my-1.5">
          <CalendarPlusIcon />
        </IconButton>
      )}
      {/* Editar e excluir: discretos, aparecem ao passar o mouse ou focar com o teclado. */}
      <div className="-my-1.5 flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100">
        <IconButton label={`Editar "${task.title}"`} onClick={() => setMode("edit")}>
          <PencilIcon />
        </IconButton>
        <IconButton label={`Excluir "${task.title}"`} onClick={() => setMode("confirm-delete")} className="hover:text-late">
          <Trash2Icon />
        </IconButton>
      </div>
      {task.source === "meeting" && !done && proposal && data.taskOptions && (
        <IconButton label={`Levar "${task.title}" para as tarefas`} onClick={() => proposal.openFromMeeting(task)} className="-my-1.5">
          <SendIcon />
        </IconButton>
      )}

      {mode === "confirm-delete" && (
        <div className="flex basis-full flex-wrap items-center gap-3 pl-8 text-sm text-ink-2">
          <span>
            Excluir esta tarefa?
            {task.url ? " A página no Notion vai para a lixeira." : task.source === "meeting" ? " Refazer o resumo da reunião a recria." : ""}
          </span>
          <Button variant="danger" busy={deleting} onClick={remove}>
            Excluir
          </Button>
          <Button onClick={() => setMode("view")} disabled={deleting}>
            Cancelar
          </Button>
        </div>
      )}
    </li>
  );
}
