import "server-only";
import type { DashboardData } from "@/@types/dashboard";
import type { User } from "@/generated/prisma/client";
import { clockLabel, minutesOfDay } from "@/lib/focus/plan";
import { prisma } from "@/lib/prisma";
import { getUpcoming } from "@/lib/sync/upcoming";
import { addDays, minutesOfTime } from "@/lib/tasks/dates";
import { day } from "@/utils/date";
import { withTimeout } from "@/utils/promise";
import { joinList } from "@/utils/speech-text";
import { seriesKey } from "./meetings";
import { repeatingTasks, timedAhead, todaySchedule } from "./schedule";

/**
 * A rotina da pessoa, para perguntas como "a que horas é a academia?", "quando
 * termina a aula de quinta?" ou "como é a minha terça?". Junta, com horas exatas:
 * - hoje, hora a hora;
 * - os próximos dias da agenda;
 * - o que se repete: eventos com o mesmo nome em dias diferentes, com os dias da
 *   semana e o horário de costume (das últimas semanas e das próximas);
 * - as tarefas com hora marcada.
 */

/** Quantos dias para trás contam para achar o que se repete. */
const HISTORY_DAYS = 56;
const MAX_SERIES = 12;
const MAX_UPCOMING = 40;

interface Occurrence {
  title: string;
  date: string;
  start: string;
  end: string;
}

/** Segunda primeiro, como se fala da semana. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

function weekdaysText(dates: string[]) {
  const days = new Set<number>(dates.map((d) => day(d).day()));
  if (days.size === 7) return "todos os dias";
  if (days.size === 5 && [1, 2, 3, 4, 5].every((d) => days.has(d))) return "de segunda a sexta";
  const names = WEEK_ORDER.filter((d) => days.has(d)).map((d) => day("2026-11-29").add(d, "day").format("dddd")); // 29/11/2026 é domingo
  return joinList(names);
}

/** O que se repete, com o horário mais comum. */
function seriesOf(occurrences: Occurrence[]): string[] {
  const groups = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    const key = seriesKey(o.title);
    if (key.length < 3) continue;
    groups.set(key, [...(groups.get(key) ?? []), o]);
  }
  return [...groups.values()]
    .map((list) => [...new Map(list.map((o) => [`${o.date} ${o.start}`, o])).values()])
    .filter((list) => new Set(list.map((o) => o.date)).size >= 2)
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_SERIES)
    .map((list) => {
      const slots = new Map<string, number>();
      for (const o of list) slots.set(`${o.start} às ${o.end}`, (slots.get(`${o.start} às ${o.end}`) ?? 0) + 1);
      const [usual, count] = [...slots.entries()].sort((a, b) => b[1] - a[1])[0];
      const others = [...slots.keys()].filter((s) => s !== usual).slice(0, 2);
      const dates = list.map((o) => o.date).sort();
      const when = count === list.length ? `das ${usual}` : `em geral das ${usual} (às vezes das ${others.join(" ou ")})`;
      const seen = `${list.length} vezes entre ${day(dates[0]).format("DD/MM")} e ${day(dates.at(-1)!).format("DD/MM")}`;
      // "Aula 5" é a quinta da série: o nome dela é "Aula".
      const name = list.at(-1)!.title.replace(/[\s-]*\d+$/, "");
      return `${name}: ${weekdaysText(dates)}, ${when}; ${seen}`;
    });
}

/** Tudo o que se sabe de horários e rotina, em texto para a IA. */
export async function routineContext(user: User, data: DashboardData, now: Date): Promise<string> {
  const tz = data.timeZone;
  const clockOf = (date: Date) => clockLabel(minutesOfDay(date, tz));
  const [past, upcoming] = await Promise.all([
    prisma.meeting.findMany({
      where: { userId: user.id, allDay: false, date: { gte: addDays(data.today, -HISTORY_DAYS), lt: data.today } },
      select: { title: true, date: true, startAt: true, endAt: true },
    }),
    data.calendar.connected ? withTimeout(getUpcoming(user), 4000, null) : null,
  ]);

  const todays: Occurrence[] = data.agenda.flatMap((m) => {
    const t = data.agendaTimes.find((x) => x.id === m.id);
    return m.allDay || !t ? [] : [{ title: m.title, date: data.today, start: clockOf(new Date(t.startAt)), end: clockOf(new Date(t.endAt)) }];
  });
  const ahead: Occurrence[] = (upcoming ?? []).flatMap((e) =>
    e.time ? [{ title: e.title, date: e.date, start: e.time, end: clockLabel(Math.min(minutesOfTime(e.time) + e.minutes, 24 * 60 - 1)) }] : [],
  );
  const history: Occurrence[] = past.map((m) => ({ title: m.title, date: m.date, start: clockOf(m.startAt), end: clockOf(m.endAt) }));

  // Os próximos dias, um por linha.
  const byDay = new Map<string, string[]>();
  for (const e of (upcoming ?? []).slice(0, MAX_UPCOMING)) {
    const end = e.time ? clockLabel(Math.min(minutesOfTime(e.time) + e.minutes, 24 * 60 - 1)) : null;
    byDay.set(e.date, [...(byDay.get(e.date) ?? []), e.time ? `${e.time}–${end} ${e.title}` : `o dia todo: ${e.title}`]);
  }
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => `${day(date).format("dddd, DD/MM")}: ${list.join("; ")}`);

  const series = seriesOf([...history, ...todays, ...ahead]);
  const timed = timedAhead(data);
  const repeating = repeatingTasks(data);
  const today = todaySchedule(data, now);

  return [
    `[agora] ${clockOf(now)} de ${data.todayLabel}`,
    `[hoje, hora a hora] ${today.length ? today.join("; ") : "nada marcado"}`,
    !data.calendar.connected
      ? "[agenda] A agenda do Google não está conectada: só há as tarefas."
      : upcoming === null
        ? "[próximos dias na agenda] A agenda não respondeu agora."
        : `[próximos dias na agenda, até 14 dias] ${days.length ? days.join(" | ") : "nada marcado"}`,
    series.length > 0 && `[o que se repete na agenda] ${series.join(" | ")}`,
    timed.length > 0 && `[tarefas com hora marcada nos próximos dias] ${timed.join(" | ")}`,
    repeating.length > 0 && `[tarefas que repetem] ${repeating.join(" | ")}`,
    `[expediente] das ${user.workStart} às ${user.workEnd}`,
  ]
    .filter(Boolean)
    .join("\n");
}
