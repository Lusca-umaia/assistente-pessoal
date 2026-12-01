"use client";

import Link from "next/link";
import { VideoIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { clockLabel, type DayPlan, durationLabel, type TimelineItem } from "@/services/focus/plan";
import { useDashboard } from "@/features/dashboard/context";
import { areaColor, HudPanel } from "@/components/hud";

function Item({ item, conflict }: { item: TimelineItem; conflict: boolean }) {
  if (item.kind === "free") {
    return <p className="py-1.5 text-sm text-gray-500">Livre por {durationLabel(item.end - item.start)}</p>;
  }

  if (item.kind === "event") {
    return (
      <div
        className={cn(
          "flex items-center gap-2 rounded-sm border px-3 py-2",
          item.current ? "border-hud-cyan/60 bg-hud-cyan/10" : "border-hud-cyan/20 bg-hud-cyan/[0.04]",
        )}
      >
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-gray-900">{item.event.title}</p>
        {conflict && <span className="shrink-0 text-xs text-hud-gold">conflito</span>}
        <span className="shrink-0 text-xs text-gray-500 tabular-nums">até {clockLabel(item.end)}</span>
        {item.event.meetLink && (
          <a href={item.event.meetLink} target="_blank" rel="noreferrer" title="Entrar no Meet" className="text-gray-500 hover:text-hud-cyan">
            <VideoIcon className="size-4" />
          </a>
        )}
      </div>
    );
  }

  return (
    <div className={cn("flex items-center gap-2.5 rounded-sm border border-dashed px-3 py-2", item.current ? "border-hud-cyan/60" : "border-gray-300")}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: areaColor(item.task.areaColor) }} aria-hidden />
      <p className="min-w-0 flex-1 truncate text-sm text-gray-800">{item.task.title}</p>
      <span className="shrink-0 text-xs text-gray-500 tabular-nums">{durationLabel(item.end - item.start)}</span>
    </div>
  );
}

/** O resto do dia: compromissos e, tracejadas, as tarefas sugeridas nos horários livres. */
export function DayPanel({ plan }: { plan: DayPlan }) {
  const { data } = useDashboard();
  const conflicts = new Set(data.conflictIds);
  const allDay = data.agenda.filter((m) => m.allDay);
  const suggestions = plan.timeline.filter((i) => i.kind === "task").length;

  return (
    <HudPanel label="Seu dia" code={clockLabel(plan.now)} bodyClassName="space-y-3">
      {allDay.map((m) => (
        <p key={m.id} className="text-sm text-gray-700">
          O dia todo: {m.title}
        </p>
      ))}

      {plan.timeline.length === 0 ? (
        <p className="py-4 text-sm text-gray-500">Nada marcado para o resto do dia.</p>
      ) : (
        <ol className="space-y-1.5">
          {plan.timeline.map((item) => (
            <li key={`${item.kind}-${item.start}-${item.kind === "event" ? item.event.id : item.kind === "task" ? item.task.key : ""}`} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2">
              <span className={cn("text-sm tabular-nums", "current" in item && item.current ? "text-hud-cyan" : "text-gray-500")}>
                {clockLabel(item.start)}
              </span>
              <Item item={item} conflict={item.kind === "event" && conflicts.has(item.event.id)} />
            </li>
          ))}
        </ol>
      )}

      {suggestions > 0 && <p className="text-xs text-gray-500">Tracejado: sugestão do Jarvis. Nada é marcado na sua agenda.</p>}
      {plan.unplaced.length > 0 && (
        <p className="text-sm text-hud-gold">
          {plan.unplaced.length === 1 ? "1 tarefa não cabe" : `${plan.unplaced.length} tarefas não cabem`} hoje:{" "}
          {plan.unplaced
            .slice(0, 3)
            .map((t) => t.title)
            .join(", ")}
          {plan.unplaced.length > 3 && "…"}
        </p>
      )}
      {!data.calendar.connected && (
        <p className="text-sm text-gray-500">
          Sem os seus compromissos: a Google Agenda está desconectada.{" "}
          <Link href="/integracoes" className="text-gray-700 underline underline-offset-2 hover:text-hud-cyan">
            Conectar
          </Link>
        </p>
      )}
    </HudPanel>
  );
}
