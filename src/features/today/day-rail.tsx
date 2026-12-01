"use client";

import Link from "next/link";
import { VideoIcon } from "lucide-react";
import { areaColor } from "@/components/area";
import { Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { cn } from "@/lib/utils";
import { clockLabel, type DayPlan, durationLabel, type TimelineItem } from "@/services/focus/plan";

/** A altura acompanha a duração, dentro do que dá para ler. */
const heightOf = (item: TimelineItem) => {
  const minutes = item.end - item.start;
  return item.kind === "free" ? Math.min(72, Math.max(20, minutes * 0.3)) : Math.min(150, Math.max(44, minutes * 0.8));
};

function Block({ item, conflict }: { item: TimelineItem; conflict: boolean }) {
  if (item.kind === "free") return <p className="self-center text-sm text-ink-3">{durationLabel(item.end - item.start)} livres</p>;

  const isEvent = item.kind === "event";
  const title = isEvent ? item.event.title : item.task.title;
  return (
    <div
      className={cn("min-w-0 rounded-r-md border-l-[3px] py-2 pr-3 pl-3.5", isEvent ? "bg-raise" : "border-dotted")}
      style={{ borderLeftColor: isEvent ? (item.current ? "var(--color-arc)" : "var(--color-ink-3)") : areaColor(item.task.areaColor) }}
    >
      <p className="flex items-start gap-2 text-[15px] leading-5">
        <span className={cn("min-w-0 flex-1", isEvent ? "font-medium text-ink" : "text-ink-2")}>{title}</span>
        {isEvent && item.event.meetLink && (
          <a href={item.event.meetLink} target="_blank" rel="noreferrer" aria-label="Entrar no Meet" title="Entrar no Meet" className="text-ink-3 hover:text-ink">
            <VideoIcon className="size-4" />
          </a>
        )}
      </p>
      <p className="narrow mt-0.5 text-sm text-ink-3">
        {isEvent ? `até ${clockLabel(item.end)}` : durationLabel(item.end - item.start)}
        {conflict && <span className="text-due"> conflita com outro</span>}
      </p>
    </div>
  );
}

/** O resto do dia numa linha só: compromissos e, pontilhadas, as tarefas sugeridas. */
export function DayRail({ plan }: { plan: DayPlan }) {
  const { data } = useDashboard();
  const conflicts = new Set(data.conflictIds);
  const allDay = data.agenda.filter((m) => m.allDay);
  const suggests = plan.timeline.some((i) => i.kind === "task");

  return (
    <Section title="Resto do dia">
      {allDay.map((m) => (
        <p key={m.id} className="mb-3 text-[15px]">
          O dia todo: {m.title}
        </p>
      ))}

      <ol className="relative">
        <li className="mb-3 grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-3" aria-hidden>
          <span className="narrow text-sm font-semibold text-arc">{clockLabel(plan.now)}</span>
          <span className="h-px bg-arc" />
        </li>
        {plan.timeline.map((item) => (
          <li
            key={`${item.kind}-${item.start}-${item.kind === "event" ? item.event.id : item.kind === "task" ? item.task.key : ""}`}
            className="mb-2 grid grid-cols-[3.25rem_minmax(0,1fr)] gap-3"
            style={{ minHeight: heightOf(item) }}
          >
            <span className={cn("narrow pt-2 text-sm text-ink-3", item.kind === "free" && "self-center pt-0")}>{clockLabel(item.start)}</span>
            <Block item={item} conflict={item.kind === "event" && conflicts.has(item.event.id)} />
          </li>
        ))}
      </ol>

      {plan.timeline.length === 0 && <p className="text-[15px] text-ink-3">Nada marcado até o fim do dia.</p>}
      {suggests && <p className="mt-4 text-sm text-ink-3">Pontilhado é sugestão. Nada é marcado na sua agenda.</p>}
      {plan.unplaced.length > 0 && (
        <p className="mt-2 text-sm text-due">
          Não cabe hoje: {plan.unplaced.slice(0, 3).map((t) => t.title).join(", ")}
          {plan.unplaced.length > 3 && ` e mais ${plan.unplaced.length - 3}`}
        </p>
      )}
      {!data.calendar.connected && (
        <p className="mt-4 text-sm text-ink-3">
          Sem os compromissos: a Google Agenda está desconectada.{" "}
          <Link href="/ajustes" className="underline underline-offset-4 hover:text-ink">
            Conectar
          </Link>
        </p>
      )}
    </Section>
  );
}
