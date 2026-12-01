"use client";

import { useTransition } from "react";
import Link from "next/link";
import { CheckIcon, ClockIcon, Loader2Icon, ShuffleIcon, VideoIcon } from "lucide-react";
import { clockLabel, type DayPlan, durationLabel } from "@/services/focus/plan";
import { useDashboard } from "../../context";
import { HudButton } from "./hud";
import type { TaskActions } from "./use-task-actions";

const titleClass = "font-display text-2xl font-semibold text-balance text-gray-900 sm:text-3xl";

interface Props {
  plan: DayPlan;
  /** Passa para a próxima da fila, sem mexer na tarefa. */
  onSkip: (key: string) => void;
  actions: TaskActions;
}

/** Uma coisa de cada vez: o que fazer agora e por quê. */
export function FocusCard({ plan, onSkip, actions }: Props) {
  const { data } = useDashboard();
  const [pending, startTransition] = useTransition();
  const { focus, meeting, next, now } = plan;
  const task = focus?.task;

  // --- Em reunião ----------------------------------------------------------------
  if (meeting) {
    return (
      <Frame>
        <p className="text-sm text-gray-600">Acontecendo agora, até {clockLabel(meeting.end)}</p>
        <h2 className={titleClass}>{meeting.title}</h2>
        {task && <p className="mt-1.5 text-[15px] text-gray-700">Depois: {task.title}.</p>}
        {meeting.meetLink && (
          <a
            href={meeting.meetLink}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-sm border border-hud-cyan/60 bg-hud-cyan/10 px-3.5 font-display text-xs font-semibold tracking-[0.14em] text-hud-cyan uppercase hover:bg-hud-cyan/20"
          >
            <VideoIcon className="size-4" /> Entrar no Meet
          </a>
        )}
      </Frame>
    );
  }

  // --- Sem tarefas -------------------------------------------------------------
  if (!focus || !task) {
    const soon = next && next.start - now < 20;
    return (
      <Frame>
        <h2 className={titleClass}>{soon ? `${next.title} às ${clockLabel(next.start)}` : "Nada pendente"}</h2>
        <p className="mt-1.5 text-[15px] text-gray-700">
          {soon ? `Faltam ${durationLabel(next.start - now)}.` : "Não há tarefas para hoje nem atrasadas."}
        </p>
        {!soon && (
          <Link
            href="/tarefas"
            className="mt-4 inline-flex h-9 items-center rounded-sm border border-hud-cyan/60 bg-hud-cyan/10 px-3.5 font-display text-xs font-semibold tracking-[0.14em] text-hud-cyan uppercase hover:bg-hud-cyan/20"
          >
            Abrir Tarefas
          </Link>
        )}
      </Frame>
    );
  }

  // --- Foco --------------------------------------------------------------------
  const queue = plan.candidates.filter((c) => c.task.key !== task.key);
  const run = (job: () => Promise<unknown>) => startTransition(async () => void (await job()));

  return (
    <Frame>
      <p className="text-sm text-gray-600">
        {focus.optional ? "Para adiantar" : next ? `Foco agora, até ${clockLabel(next.start)}` : "Foco agora"}
        {task.meetingTitle && <span className="text-gray-500"> · da reunião {task.meetingTitle}</span>}
      </p>
      <h2 className={`${titleClass} mt-1`}>{task.title}</h2>
      <p className="mt-1.5 max-w-prose text-[15px] text-gray-700">{focus.reason}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <HudButton variant="primary" onClick={() => run(() => actions.complete(task))} disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Concluir
        </HudButton>
        {queue.length > 0 && (
          <HudButton onClick={() => onSkip(task.key)} disabled={pending} title="Mostrar outra tarefa, sem mexer nesta">
            <ShuffleIcon /> Trocar
          </HudButton>
        )}
        {!focus.optional && (
          <HudButton onClick={() => run(() => actions.postpone(task, data.week[1].date, "amanhã"))} disabled={pending} title="Passar para amanhã">
            <ClockIcon /> Adiar
          </HudButton>
        )}
        {queue[0] && <p className="min-w-0 flex-1 basis-48 truncate text-right text-sm text-gray-500 max-sm:text-left">Depois: {queue[0].task.title}</p>}
      </div>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <section aria-label="Foco agora" className="hud-panel border-hud-cyan/40! px-5 py-5 sm:px-7 sm:py-6">
      {children}
    </section>
  );
}
