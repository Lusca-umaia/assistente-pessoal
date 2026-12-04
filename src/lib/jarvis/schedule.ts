import type { DashboardData, PersonalTask } from "@/@types/dashboard";
import { clockLabel, estimate, minutesOfDay } from "@/lib/focus/plan";
import { minutesOfTime } from "@/lib/tasks/dates";
import { describeRepeat } from "@/lib/tasks/repeat";
import { day } from "@/utils/date";

/**
 * Horários exatos do dia, por regra: o que a IA lê para responder "a que horas",
 * "até quando" e "quando estou livre". Sem arredondar nada.
 */

/** Até onde o dia conta para as janelas livres. */
const DAY_END = 22 * 60;
/** Janela livre menor que isso não vale dizer. */
const MIN_FREE = 15;

interface Row {
  start: number;
  end: number;
  text: string;
}

const range = (start: number, end: number) => `${clockLabel(start)}–${end >= 24 * 60 ? "24:00" : clockLabel(end)}`;

/** Tarefas com hora marcada num dia, inclusive as já feitas hoje. */
export function timedTasks(data: DashboardData, date: string): PersonalTask[] {
  const all = [...data.tasks.open, ...(date === data.today ? data.tasks.doneToday : [])];
  return [...new Map(all.filter((t) => t.time !== null && t.date === date).map((t) => [t.key, t])).values()];
}

/** Hoje, hora a hora: compromissos, tarefas com hora marcada e as janelas livres que sobram. */
export function todaySchedule(data: DashboardData, now: Date): string[] {
  const at = minutesOfDay(now, data.timeZone);
  const state = (start: number, end: number) => (end <= at ? ", já passou" : start <= at ? ", acontecendo agora" : "");
  const rows: Row[] = [];
  const allDay: string[] = [];

  for (const m of data.agenda) {
    const times = data.agendaTimes.find((t) => t.id === m.id);
    if (m.allDay || !times) {
      if (m.allDay) allDay.push(m.title);
      continue;
    }
    const start = minutesOfDay(new Date(times.startAt), data.timeZone);
    const end = minutesOfDay(new Date(times.endAt), data.timeZone);
    const stop = end > start ? end : 24 * 60;
    rows.push({ start, end: stop, text: `${range(start, stop)} ${m.title} (compromisso da agenda${state(start, stop)})` });
  }
  for (const t of timedTasks(data, data.today)) {
    const start = minutesOfTime(t.time!);
    const end = Math.min(start + estimate(t, data.rhythm), 24 * 60);
    const done = t.statusGroup === "done" ? ", feita" : state(start, end);
    rows.push({ start, end, text: `${range(start, end)} ${t.title} (tarefa com hora marcada${t.minutes ? "" : ", duração estimada"}${done})` });
  }

  // Janelas livres de agora até o fim do dia, entre o que está marcado.
  let cursor = Math.ceil(at / 5) * 5;
  const free: Row[] = [];
  for (const r of [...rows].sort((a, b) => a.start - b.start)) {
    if (r.end <= cursor) continue;
    if (r.start - cursor >= MIN_FREE) free.push({ start: cursor, end: r.start, text: `${range(cursor, r.start)} sem nada marcado` });
    cursor = Math.max(cursor, r.end);
  }
  if (DAY_END - cursor >= MIN_FREE) free.push({ start: cursor, end: DAY_END, text: `${range(cursor, DAY_END)} sem nada marcado` });

  const lines = [...rows, ...free].sort((a, b) => a.start - b.start || a.end - b.end).map((r) => r.text);
  return [...allDay.map((title) => `o dia todo: ${title}`), ...lines];
}

/** Tarefas com hora marcada nos próximos dias. */
export function timedAhead(data: DashboardData): string[] {
  return data.tasks.open
    .filter((t) => t.time !== null && t.date !== null && t.date > data.today)
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
    .slice(0, 20)
    .map((t) => {
      const start = minutesOfTime(t.time!);
      return `${day(t.date!).format("dddd, DD/MM")}: ${range(start, start + estimate(t, data.rhythm))} ${t.title}`;
    });
}

/** As tarefas que repetem, uma linha por tarefa: a regra, a hora e a próxima ocorrência. */
export function repeatingTasks(data: DashboardData): string[] {
  const nearest = new Map<string, PersonalTask>();
  for (const t of [...data.tasks.open].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"))) {
    const name = t.title.toLowerCase();
    if ((t.repeat || data.tasks.recurring.some((r) => r.key === t.key)) && !nearest.has(name)) nearest.set(name, t);
  }
  return [...nearest.values()].slice(0, 25).map((t) => {
    const rule = describeRepeat(t.repeat) ?? `${t.recurrence?.toLowerCase() ?? "repete"}, sem dia certo`;
    const at = t.time ? `, às ${t.time}` : ", sem hora (é para fazer no dia)";
    const next = t.date ? `; a próxima é ${t.date === data.today ? "hoje" : day(t.date).format("dddd, DD/MM")}` : "";
    return `${t.title}: ${rule}${at}${next}`;
  });
}
