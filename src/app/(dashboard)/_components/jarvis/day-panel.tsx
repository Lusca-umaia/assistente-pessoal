"use client";

import Link from "next/link";
import { VideoIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { clockLabel, type DayPlan, durationLabel, type TimelineItem } from "@/services/focus/plan";
import { useDashboard } from "../../context";
import { HudPanel } from "./hud";

function Item({ item, conflict }: { item: TimelineItem; conflict: boolean }) {
  if (item.kind === "free") {
    return <p className="py-1.5 text-sm text-gray-500">Livre por {durationLabel(item.end - item.start)}</p>;
  }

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

/** O resto do dia: os compromissos e os intervalos livres entre eles. */
export function DayPanel({ plan }: { plan: DayPlan }) {
  const { data } = useDashboard();
  const conflicts = new Set(data.conflictIds);
  const allDay = data.agenda.filter((m) => m.allDay);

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
            <li key={`${item.kind}-${item.start}-${item.kind === "event" ? item.event.id : ""}`} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-2">
              <span className={cn("text-sm tabular-nums", "current" in item && item.current ? "text-hud-cyan" : "text-gray-500")}>
                {clockLabel(item.start)}
              </span>
              <Item item={item} conflict={item.kind === "event" && conflicts.has(item.event.id)} />
            </li>
          ))}
        </ol>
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
