import type { DashboardData, PersonalTask, WeekDay } from "@/app/(dashboard)/types";
import { joinList, plural } from "@/lib/speech-text";
import { estimate, type FocusCandidate, rankTasks } from "./plan";

/**
 * Fechamento do dia: o que foi feito, para quando vai o que sobrou e como
 * começa o próximo dia. Como o foco, é regra e não IA.
 */

/** Compromisso dos próximos dias. `time` null: o dia todo. */
export interface UpcomingEvent {
  title: string;
  date: string;
  time: string | null;
  minutes: number;
}

export interface DayOption {
  date: string;
  label: string; // "amanhã", "quarta-feira"
}

export interface ClosingItem {
  task: PersonalTask;
  /** Tarefa de reunião não tem data para mudar. */
  movable: boolean;
  /** Dia sugerido; null deixa como está. */
  suggestion: DayOption | null;
  note: string | null;
}

export interface NextDay extends DayOption {
  events: UpcomingEvent[];
  tasks: FocusCandidate[];
  /** Minutos de tarefas e de compromissos. */
  taskMinutes: number;
  eventMinutes: number;
  heavy: boolean;
}

/** Por tarefa: o dia escolhido, ou null para deixar como está. */
export type Moves = Record<string, string | null>;

/** Tarefas e compromissos que cabem num dia sem apertar. */
const DAY_CAPACITY = 6 * 60;

const isOpen = (t: PersonalTask) => t.statusGroup !== "done";
const isWeekend = (d: WeekDay) => /^(sábado|domingo)/.test(d.weekdayLong);

export const dayOptions = (data: DashboardData): DayOption[] =>
  data.week.slice(1).map((d, i) => ({ date: d.date, label: i === 0 ? "amanhã" : d.weekdayLong }));

/** "para amanhã", "para quarta-feira". */
export const optionLabel = (options: DayOption[], date: string) => options.find((o) => o.date === date)?.label ?? date;

const eventMinutes = (events: UpcomingEvent[], date: string) =>
  events.filter((e) => e.date === date).reduce((sum, e) => sum + e.minutes, 0);

/** O que sobrou de hoje (e de antes) e o dia sugerido para cada tarefa. */
export function pendingItems(data: DashboardData, events: UpcomingEvent[]): ClosingItem[] {
  const options = dayOptions(data);
  const load = new Map(
    data.week.map((d) => [
      d.date,
      eventMinutes(events, d.date) + d.tasks.filter(isOpen).reduce((sum, t) => sum + estimate(t), 0),
    ]),
  );
  const days = data.week.slice(1);
  const pending = new Set([...data.tasks.overdue, ...data.tasks.today].filter(isOpen).map((t) => t.key));

  return rankTasks(data)
    .filter((c) => pending.has(c.task.key))
    .map(({ task, minutes }) => {
      if (task.source === "meeting") return { task, movable: false, suggestion: null, note: "Veio de uma reunião." };
      // Marcada para outro dia, com o prazo hoje: só o prazo a trouxe para a lista.
      if (task.date && task.date > data.today) return { task, movable: true, suggestion: null, note: "Vence hoje." };

      const due = task.dueDate;
      const urgent = due !== null && due <= data.today;
      const allowed = days.filter((d) => (due && !urgent ? d.date <= due : true));
      const weekdays = allowed.filter((d) => !isWeekend(d));
      const fits = (d: WeekDay) => (load.get(d.date) ?? 0) + minutes <= DAY_CAPACITY;
      const chosen = urgent ? days[0] : (weekdays.find(fits) ?? allowed.find(fits) ?? weekdays[0] ?? allowed[0] ?? days[0]);

      load.set(chosen.date, (load.get(chosen.date) ?? 0) + minutes);
      return {
        task,
        movable: true,
        suggestion: options.find((o) => o.date === chosen.date) ?? null,
        note: !urgent ? null : due === data.today ? "Vence hoje." : "O prazo já passou.",
      };
    });
}

/** Como o dia fica com as mudanças escolhidas. */
function projectDay(data: DashboardData, date: string, moves: Moves) {
  const { overdue, today, doing } = data.tasks;
  const all = [...overdue, ...today, ...doing, ...data.week.flatMap((d) => [...d.tasks, ...d.deadlines])];
  const open = [...new Map(all.filter(isOpen).map((t) => [t.key, t])).values()].map((t) =>
    moves[t.key] ? { ...t, date: moves[t.key] } : t,
  );
  const onDay = (d: string) => open.filter((t) => t.date === d || t.dueDate === d);
  const late = open.filter((t) => t.date && t.date < date);
  const lateKeys = new Set(late.map((t) => t.key));

  return {
    ...data,
    today: date,
    startWith: null,
    week: data.week.filter((d) => d.date >= date).map((d) => ({ ...d, tasks: open.filter((t) => t.date === d.date), deadlines: open.filter((t) => t.dueDate === d.date) })),
    tasks: { ...data.tasks, overdue: late, today: onDay(date).filter((t) => !lateKeys.has(t.key)), doing: [], backlog: [] },
  };
}

/** Amanhã; no fim de semana sem nada marcado, a segunda-feira. */
export function nextDay(data: DashboardData, events: UpcomingEvent[], moves: Moves): NextDay {
  const moved = new Set(Object.values(moves));
  const busy = (d: WeekDay) => moved.has(d.date) || d.tasks.some(isOpen) || events.some((e) => e.date === d.date);
  const days = data.week.slice(1);
  const day = days.find((d) => !isWeekend(d) || busy(d)) ?? days[0];
  const projected = projectDay(data, day.date, moves);
  const keys = new Set([...projected.tasks.today, ...projected.tasks.overdue].map((t) => t.key));
  const tasks = rankTasks(projected).filter((c) => keys.has(c.task.key) && !c.optional);

  const taskMinutes = tasks.reduce((sum, c) => sum + c.minutes, 0);
  const busyMinutes = eventMinutes(events, day.date);
  return {
    date: day.date,
    label: optionLabel(dayOptions(data), day.date),
    events: events.filter((e) => e.date === day.date).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "")),
    tasks,
    taskMinutes,
    eventMinutes: busyMinutes,
    heavy: taskMinutes + busyMinutes > DAY_CAPACITY,
  };
}

const MAX_SPOKEN = 3;

function spokenTitles(tasks: PersonalTask[]) {
  const names = tasks.slice(0, MAX_SPOKEN).map((t) => t.title);
  const rest = tasks.length - names.length;
  return joinList(rest > 0 ? [...names, `mais ${rest}`] : names);
}

/** O fechamento em voz alta. */
export function closingText(done: PersonalTask[], items: ClosingItem[], next: NextDay) {
  const lines: string[] = [];
  if (done.length > 0) lines.push(`Hoje você concluiu ${plural(done.length, "tarefa", "tarefas")}: ${spokenTitles(done)}.`);
  else lines.push("Nenhuma tarefa foi marcada como concluída hoje.");

  const toMove = items.filter((i) => i.suggestion);
  if (items.length === 0) lines.push("Nada ficou em aberto.");
  else {
    lines.push(items.length === 1 ? `Ficou em aberto: ${items[0].task.title}.` : `Ficaram ${items.length} em aberto.`);
    if (toMove.length > 0) {
      const by = joinList(toMove.slice(0, MAX_SPOKEN).map((i) => `${i.task.title} para ${i.suggestion!.label}`));
      lines.push(`Sugiro passar ${by}${toMove.length > MAX_SPOKEN ? ", entre outras" : ""}.`);
    }
  }

  const label = `${next.label.charAt(0).toUpperCase()}${next.label.slice(1)}`;
  const first = next.events.find((e) => e.time);
  if (first) lines.push(`${label}, o primeiro compromisso é ${first.title}, às ${first.time}.`);
  if (next.tasks[0]) lines.push(`${first ? "Para começar" : `${label}, para começar`}: ${next.tasks[0].task.title}.`);
  if (next.heavy) lines.push("O dia vai ficar cheio: talvez valha espalhar mais.");
  lines.push("Se estiver bom assim, diga confirma.");
  return lines.join(" ");
}
