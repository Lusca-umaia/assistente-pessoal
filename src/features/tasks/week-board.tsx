"use client";

import { AreaDot } from "@/components/area";
import { useDashboard } from "@/features/dashboard/context";
import { WeatherIcon } from "@/features/info/weather";
import { cn } from "@/lib/utils";
import type { PersonalTask, WeekDay } from "@/services/dashboard/types";

const isOpen = (t: PersonalTask) => t.statusGroup !== "done";

function Line({ task, due }: { task: PersonalTask; due: boolean }) {
  const content = (
    <>
      <span className="flex h-[1.35rem] items-center">
        <AreaDot color={task.areaColor} />
      </span>
      <span className="min-w-0">
        <span className="text-ink">{task.title}</span>
        {due && <span className="ml-1.5 text-due">prazo</span>}
      </span>
    </>
  );
  const className = "flex gap-2 py-1 text-sm leading-[1.35rem]";
  return (
    <li>
      {task.url ? (
        <a href={task.url} target="_blank" rel="noreferrer" className={cn(className, "hover:underline hover:underline-offset-4")}>
          {content}
        </a>
      ) : (
        <span className={className}>{content}</span>
      )}
    </li>
  );
}

function Day({ day }: { day: WeekDay }) {
  const tasks = day.tasks.filter(isOpen);
  const onlyDue = day.deadlines.filter((t) => isOpen(t) && !tasks.some((o) => o.key === t.key));
  const isDue = (t: PersonalTask) => t.dueDate === day.date;

  return (
    <li className="min-w-0 border-t pt-3 xl:border-t-2 xl:first:border-arc">
      <p className="flex items-baseline gap-2 xl:block">
        <span className="wide text-2xl tabular-nums xl:block">{Number(day.dayOfMonth)}</span>
        <span className="text-sm text-ink-3">{day.isToday ? "hoje" : day.weekdayLong.replace("-feira", "")}</span>
        {day.weather && (
          <span className="narrow ml-auto flex items-center gap-1.5 text-sm text-ink-3 xl:mt-1">
            <WeatherIcon code={day.weather.code} className="size-4" />
            {day.weather.max}°{day.weather.rainChance >= 50 && `, chuva ${day.weather.rainChance}%`}
          </span>
        )}
      </p>
      {tasks.length + onlyDue.length > 0 ? (
        <ul className="mt-3 mb-5">
          {tasks.map((t) => (
            <Line key={t.key} task={t} due={isDue(t)} />
          ))}
          {onlyDue.map((t) => (
            <Line key={`prazo-${t.key}`} task={t} due />
          ))}
        </ul>
      ) : (
        <p className="mt-3 mb-5 text-sm text-ink-3">Livre</p>
      )}
    </li>
  );
}

/** Os próximos sete dias, com o que está marcado e o que vence. */
export function WeekBoard() {
  const { data } = useDashboard();
  return (
    <ol className="grid gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
      {data.week.map((d) => (
        <Day key={d.date} day={d} />
      ))}
    </ol>
  );
}
