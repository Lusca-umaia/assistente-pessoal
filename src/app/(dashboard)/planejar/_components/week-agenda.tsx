"use client";

import { cn } from "@/lib/utils";
import { HudPanel } from "../../_components/jarvis/hud";
import { WeatherIcon } from "../../_components/jarvis/panels";
import { TaskRow } from "../../_components/jarvis/task-row";
import { useDashboard } from "../../context";
import type { PersonalTask, WeekDay } from "../../types";

const isOpen = (t: PersonalTask) => !t.done;

/** "Hoje", "Amanhã" ou "Quarta-feira". */
function dayLabel(d: WeekDay, index: number) {
  if (d.isToday) return "Hoje";
  if (index === 1) return "Amanhã";
  return d.weekdayLong.charAt(0).toUpperCase() + d.weekdayLong.slice(1);
}

function Day({ day, index, today }: { day: WeekDay; index: number; today: string }) {
  const open = day.tasks.filter(isOpen);
  const done = day.tasks.length - open.length;
  const month = day.date.split("-")[1]; // YYYY-MM-DD

  return (
    <li className="grid gap-x-6 gap-y-2 py-4 first:pt-0 last:pb-0 sm:grid-cols-[9rem_1fr]">
      <div>
        <p className={cn("font-semibold", day.isToday ? "text-hud-cyan" : "text-gray-900")}>{dayLabel(day, index)}</p>
        <p className="text-xs text-gray-500 tabular-nums">
          {day.dayOfMonth}/{month}
          {day.weather && (
            <span className="ml-2 inline-flex items-center gap-1">
              <WeatherIcon code={day.weather.code} className="size-3 text-hud-gold/80" />
              {day.weather.max}°{day.weather.rainChance >= 50 && ` · chuva ${day.weather.rainChance}%`}
            </span>
          )}
        </p>
      </div>

      <div className="min-w-0">
        {open.length === 0 ? (
          <p className="py-1 text-sm text-gray-500">{done > 0 ? "Tudo concluído." : "Livre"}</p>
        ) : (
          <ul className="divide-y divide-hud-cyan/[0.07]">
            {open.map((t) => (
              <TaskRow key={t.key} task={t} today={today} />
            ))}
          </ul>
        )}
        {done > 0 && open.length > 0 && <p className="mt-1 text-xs text-gray-500">+ {done} concluída{done > 1 ? "s" : ""}</p>}
      </div>
    </li>
  );
}

/** Os próximos sete dias em lista, um dia por linha, com o título completo das tarefas. */
export function WeekAgenda() {
  const { data } = useDashboard();
  const planned = data.week.reduce((n, d) => n + d.tasks.filter(isOpen).length, 0);

  return (
    <HudPanel label="Próximos 7 dias" code={`${planned} planejada${planned === 1 ? "" : "s"}`}>
      <ol className="divide-y divide-hud-cyan/10">
        {data.week.map((d, i) => (
          <Day key={d.date} day={d} index={i} today={data.today} />
        ))}
      </ol>
    </HudPanel>
  );
}
