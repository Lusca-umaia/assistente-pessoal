"use client";

import { Empty, Section } from "@/components/section";
import { useDashboard } from "@/context/dashboard-context";
import { Email } from "@/components/info/email";
import { Markets } from "@/components/info/markets";
import { News } from "@/components/info/news";
import { Weather } from "@/components/info/weather";
import { useMemo } from "react";
import { AreaDot } from "@/components/area";
import { TaskRow } from "@/components/tasks/task-row";
import { WeekBoard } from "@/components/tasks/week-board";
import type { Heard } from "@/hooks/use-show";
import type { Voice } from "@/hooks/use-voice";
import { cn } from "@/utils/cn";
import { buildDayPlan, clockLabel, dayLoad, durationLabel, estimate, type TimelineItem } from "@/lib/focus/plan";
import type { PersonalTask } from "@/@types/dashboard";
import { mentioned, talksAboutFit } from "@/lib/jarvis/mention";
import { type SectionId, type StepId, type StoicQuote, topicOf } from "@/lib/jarvis/steps";
import { dateLabel } from "@/lib/tasks/dates";
import { Greeting } from "./greeting";

type PlannedTask = Extract<TimelineItem, { kind: "task" }>;

/**
 * Enquanto o Jarvis fala da parte, cada item aparece quando é citado e fica em
 * evidência enquanto a fala é sobre ele. Na última fala, entra o que faltou.
 */
function cues(heard: Heard | null | undefined, titles: string[]) {
  const shown = (title: string) => !heard || heard.done || mentioned(title, heard.said);
  const speaking = (title: string) => mentioned(title, heard?.line ?? "");
  const pointing = titles.some(speaking);
  return {
    shown,
    /** Classe da linha: escondida (guardando o lugar), em evidência ou apagada enquanto outra está. */
    row: (title: string) => cn("transition-opacity duration-500", !shown(title) ? "opacity-0" : pointing && !speaking(title) ? "opacity-45" : "opacity-100"),
  };
}

/**
 * As tarefas de hoje: primeiro as com hora marcada, no horário delas; depois as sem hora,
 * na ordem sugerida. Com quanto somam e o que não cabe.
 */
function Tasks({ heard }: { heard?: Heard | null }) {
  const { data } = useDashboard();
  const plan = useMemo(() => buildDayPlan(data, new Date()), [data]);
  const minutesOf = (task: PersonalTask) => plan.candidates.find((c) => c.task.key === task.key)?.minutes ?? estimate(task, data.rhythm);
  const planned = [
    ...plan.timeline.filter((i): i is PlannedTask => i.kind === "task").map((p) => ({ task: p.task, at: clockLabel(p.start), minutes: p.end - p.start })),
    ...plan.order.map((task) => ({ task, at: "no dia", minutes: minutesOf(task) })),
  ];
  const load = dayLoad(plan);
  const first = plan.focus && !plan.focus.optional ? plan.focus.task.key : null;
  const cue = cues(heard, planned.map((p) => p.task.title));
  const showUnplaced = !heard || heard.done || talksAboutFit(heard.said) || load.unplaced.some((t) => mentioned(t.title, heard.said));

  if (planned.length === 0) {
    const list = [...data.tasks.overdue, ...data.tasks.today];
    return (
      <Section title="Tarefas de hoje">
        {list.length === 0 ? <Empty>Nada planejado para hoje.</Empty> : <ul className="divide-y">{list.map((t) => <TaskRow key={t.key} task={t} />)}</ul>}
      </Section>
    );
  }

  return (
    <Section title="Tarefas de hoje" aside={load.minutes > 0 ? `cerca de ${durationLabel(load.minutes)} no total` : undefined}>
      <ol className="divide-y">
        {planned.map(({ task, at, minutes }) => (
          <li key={task.key} className={cn("grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-3 py-2.5", cue.row(task.title))}>
            <span className="narrow text-sm text-ink-3">{at}</span>
            <span className="min-w-0">
              <span className={cn("flex items-center gap-2 text-[15px]", task.key === first ? "font-medium text-ink" : "text-ink-2")}>
                <AreaDot color={task.areaColor} />
                <span className="min-w-0 truncate">{task.title}</span>
              </span>
              {task.key === first && <span className="block pl-4 text-sm text-arc">Comece por aqui</span>}
            </span>
            <span className="narrow text-sm text-ink-3">{durationLabel(minutes)}</span>
          </li>
        ))}
      </ol>
      {load.unplaced.length > 0 && (
        <p className={cn("mt-3 text-sm text-due transition-opacity duration-500", !showUnplaced && "opacity-0")}>
          Não cabe hoje: {load.unplaced.slice(0, 3).map((t) => t.title).join(", ")}
          {load.unplaced.length > 3 && ` e mais ${load.unplaced.length - 3}`}
        </p>
      )}
    </Section>
  );
}

function Agenda({ heard }: { heard?: Heard | null }) {
  const { data } = useDashboard();
  const cue = cues(heard, data.agenda.map((m) => m.title));
  return (
    <Section title="Agenda">
      {data.agenda.length === 0 ? (
        <Empty>Nenhum compromisso hoje.</Empty>
      ) : (
        <ol className="divide-y">
          {data.agenda.map((m) => {
            const previous = data.previousMeetings.find((p) => p.meetingId === m.id);
            const left = previous && (previous.pending[0] ? `Pendente da última, ${dateLabel(previous.date, data.today)}: ${previous.pending[0]}` : `Decidido na última, ${dateLabel(previous.date, data.today)}: ${previous.decisions[0]}`);
            return (
              <li key={m.id} className={cn("grid grid-cols-[7rem_minmax(0,1fr)] gap-4 py-2.5 text-[15px]", cue.row(m.title), m.ended && cue.shown(m.title) && "opacity-50")}>
                <span className="narrow text-ink-3">{m.time}</span>
                <span className="min-w-0">
                  <span className="block text-ink">{m.title}</span>
                  {left && <span className="mt-0.5 block text-sm leading-5 text-ink-3">{left}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </Section>
  );
}

interface Props {
  id: SectionId;
  voice: Voice;
  visible: StepId[];
  active: StepId | null;
  summaries: Record<string, string>;
  closing: string[];
  /** A frase do estoico, no encerramento. */
  quote: StoicQuote | null;
  /** O que já foi dito desta seção, quando ela está em cena. */
  heard?: Heard | null;
}

/** Uma seção da apresentação. */
export function ShowSection({ id, voice, visible, active, summaries, closing, quote, heard }: Props) {
  switch (id) {
    case "nucleo":
      return <Greeting voice={voice} />;
    case "clima":
      return <Weather />;
    case "mercado":
      return <Markets />;
    case "tarefas":
      return <Tasks heard={heard} />;
    case "agenda":
      return <Agenda heard={heard} />;
    case "semana":
      return (
        <Section title="Semana">
          <WeekBoard />
        </Section>
      );
    case "email":
      return <Email />;
    case "noticias":
      return <News topics={visible.map(topicOf).filter((t) => t !== null)} active={active && topicOf(active)} summaries={summaries} />;
    case "motivacao":
      return (
        <div className="max-w-3xl">
          <p className="wide text-2xl leading-snug text-balance sm:text-3xl">{closing.join(" ")}</p>
          {quote && (
            <figure className="mt-10 border-l-2 border-arc pl-5">
              <blockquote className="text-xl leading-snug text-balance text-ink-2 sm:text-2xl">“{quote.text}”</blockquote>
              <figcaption className="mt-2 text-[15px] text-ink-3">{quote.author}</figcaption>
            </figure>
          )}
        </div>
      );
  }
}
