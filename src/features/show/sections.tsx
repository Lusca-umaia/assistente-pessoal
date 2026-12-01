"use client";

import { Empty, Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { Email } from "@/features/info/email";
import { Markets } from "@/features/info/markets";
import { News } from "@/features/info/news";
import { Weather } from "@/features/info/weather";
import { TaskRow } from "@/features/tasks/task-row";
import { WeekBoard } from "@/features/tasks/week-board";
import type { Voice } from "@/features/voice/use-voice";
import { cn } from "@/lib/utils";
import { type SectionId, type StepId, topicOf } from "@/services/jarvis/steps";
import { Greeting } from "./greeting";

function Tasks() {
  const { data } = useDashboard();
  const { overdue, today } = data.tasks;
  const list = [...overdue, ...today];
  return (
    <Section title="Tarefas de hoje">
      {list.length === 0 ? <Empty>Nada planejado para hoje.</Empty> : <ul className="divide-y">{list.map((t) => <TaskRow key={t.key} task={t} />)}</ul>}
    </Section>
  );
}

function Agenda() {
  const { data } = useDashboard();
  return (
    <Section title="Agenda">
      {data.agenda.length === 0 ? (
        <Empty>Nenhum compromisso hoje.</Empty>
      ) : (
        <ol className="divide-y">
          {data.agenda.map((m) => (
            <li key={m.id} className={cn("grid grid-cols-[7rem_minmax(0,1fr)] gap-4 py-2.5 text-[15px]", m.ended && "opacity-50")}>
              <span className="narrow text-ink-3">{m.time}</span>
              <span className="text-ink">{m.title}</span>
            </li>
          ))}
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
}

/** Uma seção da apresentação. */
export function ShowSection({ id, voice, visible, active, summaries, closing }: Props) {
  switch (id) {
    case "nucleo":
      return <Greeting voice={voice} />;
    case "clima":
      return <Weather />;
    case "mercado":
      return <Markets />;
    case "tarefas":
      return <Tasks />;
    case "agenda":
      return <Agenda />;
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
      return <p className="wide max-w-3xl text-2xl leading-snug text-balance sm:text-3xl">{closing.join(" ")}</p>;
  }
}
