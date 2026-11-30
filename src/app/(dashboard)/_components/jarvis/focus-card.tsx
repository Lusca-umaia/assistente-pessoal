"use client";

import { useTransition } from "react";
import Link from "next/link";
import { ArrowUpRightIcon, CheckIcon, ClockIcon, Loader2Icon, ShuffleIcon, VideoIcon } from "lucide-react";
import { toast } from "sonner";
import { postponeTaskAction, restoreTaskDateAction, setNotionTaskDoneAction } from "@/actions/notion";
import { setTaskDone } from "@/actions/tasks";
import { clockLabel, type DayPlan, durationLabel, reasonSentence } from "@/services/focus/plan";
import { useDashboard } from "../../context";
import type { PersonalTask } from "../../types";
import { AreaChip, HudButton } from "./hud";

const setDone = (task: PersonalTask, done: boolean) =>
  task.source === "notion" ? setNotionTaskDoneAction(task.id, done) : setTaskDone(task.id, done);

function failed(error: unknown) {
  toast.error(error instanceof Error ? error.message : "Não foi possível atualizar a tarefa. Tente de novo.");
}

const titleClass = "font-display text-2xl font-semibold text-balance text-gray-900 sm:text-3xl";

interface Props {
  plan: DayPlan;
  /** Passa para a próxima da fila, sem mexer na tarefa. */
  onSkip: (key: string) => void;
}

/** Uma coisa de cada vez: o que fazer agora e por quê. */
export function FocusCard({ plan, onSkip }: Props) {
  const { data } = useDashboard();
  const [pending, startTransition] = useTransition();
  const { focus, meeting, next, now, windowEnd, late } = plan;
  const task = focus?.task;

  const complete = (t: PersonalTask) =>
    startTransition(async () => {
      try {
        await setDone(t, true);
        toast.success(`Concluída: ${t.title}`, {
          action: { label: "Desfazer", onClick: () => void setDone(t, false).catch(failed) },
        });
      } catch (error) {
        failed(error);
      }
    });

  const postpone = (t: PersonalTask) =>
    startTransition(async () => {
      const result = await postponeTaskAction(t.id);
      if (!result.ok) return failed(new Error(result.error));
      const dueSoon = t.dueDate !== null && t.dueDate <= data.today;
      toast.success(`${t.title} ficou para amanhã.`, {
        description: dueSoon ? "O prazo dela não mudou." : undefined,
        action: {
          label: "Desfazer",
          onClick: () =>
            void restoreTaskDateAction(t.id, result.data.previous).then((r) => !r.ok && failed(new Error(r.error))),
        },
      });
    });

  // --- Em reunião --------------------------------------------------------------------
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

  // --- Sem foco ------------------------------------------------------------------------
  if (!focus || !task) {
    const soon = next && next.start - now < 20;
    const message = soon
      ? { title: `${next.title} às ${clockLabel(next.start)}`, text: `Faltam ${durationLabel(next.start - now)}. Pouco tempo para começar outra coisa.` }
      : late
        ? { title: "Por hoje, chega", text: "Nada do que sobrou vence hoje." }
        : data.notion.configured
          ? { title: "Dia em dia", text: "Nada pendente para hoje. Escolha algo da semana em Planejar." }
          : { title: "Traga suas tarefas", text: "Com o Notion conectado, o Jarvis mostra por onde começar e encaixa as tarefas no seu dia." };

    return (
      <Frame>
        <h2 className={titleClass}>{message.title}</h2>
        <p className="mt-1.5 text-[15px] text-gray-700">{message.text}</p>
        {!soon && !late && (
          <Link
            href={data.notion.configured ? "/planejar" : "/integracoes"}
            className="mt-4 inline-flex h-9 items-center rounded-sm border border-hud-cyan/60 bg-hud-cyan/10 px-3.5 font-display text-xs font-semibold tracking-[0.14em] text-hud-cyan uppercase hover:bg-hud-cyan/20"
          >
            {data.notion.configured ? "Abrir Planejar" : "Conectar o Notion"}
          </Link>
        )}
      </Frame>
    );
  }

  // --- Foco ------------------------------------------------------------------------------
  const queue = plan.candidates.filter((c) => c.task.key !== task.key);

  return (
    <Frame>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600">
        <span>{focus.optional ? "Para adiantar" : next ? `Foco agora, até ${clockLabel(windowEnd)}` : "Foco agora"}</span>
        {task.area && <AreaChip name={task.area} color={task.areaColor} />}
        <span className="text-gray-500">cerca de {durationLabel(focus.minutes)}</span>
      </div>
      <h2 className={`${titleClass} mt-1`}>
        {task.title}
        {task.url && (
          <a href={task.url} target="_blank" rel="noreferrer" title="Abrir no Notion" className="ml-2 inline-flex text-gray-500 hover:text-hud-cyan">
            <ArrowUpRightIcon className="size-5" />
          </a>
        )}
      </h2>
      <p className="mt-1.5 max-w-prose text-[15px] text-gray-700">{reasonSentence(focus.reasons)}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <HudButton variant="primary" onClick={() => complete(task)} disabled={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} Concluir
        </HudButton>
        {queue.length > 0 && (
          <HudButton onClick={() => onSkip(task.key)} disabled={pending} title="Mostrar outra tarefa, sem mexer nesta">
            <ShuffleIcon /> Trocar
          </HudButton>
        )}
        {task.source === "notion" && !focus.optional && (
          <HudButton onClick={() => postpone(task)} disabled={pending} title="Mudar para amanhã no Notion">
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
