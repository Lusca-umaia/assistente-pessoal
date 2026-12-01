import type { DashboardData, PersonalTask } from "@/app/(dashboard)/types";

/**
 * O plano do dia, por regras simples:
 * - Foco: a tarefa atrasada mais antiga; se não houver, a primeira de hoje;
 *   se também não houver, uma sem data, para adiantar.
 * - Linha do tempo: os compromissos de hoje e os intervalos livres entre eles.
 */

export interface FocusCandidate {
  task: PersonalTask;
  /** Por que esta tarefa, em uma frase. */
  reason: string;
  /** Sem urgência: só para adiantar. */
  optional: boolean;
}

export interface DayEvent {
  id: number;
  title: string;
  start: number; // minutos desde a meia-noite, no fuso do usuário
  end: number;
  meetLink: string | null;
}

export type TimelineItem =
  | { kind: "event"; start: number; end: number; event: DayEvent; current: boolean }
  | { kind: "free"; start: number; end: number };

export interface DayPlan {
  now: number;
  /** Compromisso acontecendo agora. */
  meeting: DayEvent | null;
  next: DayEvent | null;
  focus: FocusCandidate | null;
  /** Fila de foco, na ordem em que "Trocar" passa por ela. */
  candidates: FocusCandidate[];
  timeline: TimelineItem[];
}

/** Intervalos livres menores que isso não aparecem na linha do tempo. */
const MIN_FREE = 30;
const DAY_END = 22 * 60;

export function minutesOfDay(date: Date, timeZone: string) {
  const [hour, minute] = new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .format(date)
    .split(":")
    .map(Number);
  return hour * 60 + minute;
}

/** 570 → "09:30". */
export const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** 90 → "1 h 30 min". */
export function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

const shortDate = (date: string) => date.split("-").reverse().slice(0, 2).join("/");

/** A fila de foco: atrasadas (mais antigas primeiro), depois as de hoje, depois as sem data. */
function candidatesFor(data: DashboardData): FocusCandidate[] {
  const { overdue, today, noDate } = data.tasks;
  return [
    ...[...overdue]
      .sort((a, b) => a.date!.localeCompare(b.date!))
      .map((task) => ({ task, reason: `Está atrasada desde ${shortDate(task.date!)}.`, optional: false })),
    ...today.filter((t) => !t.done).map((task) => ({ task, reason: "É para hoje.", optional: false })),
    ...noDate.map((task) => ({ task, reason: "Não tem data: bom momento para adiantar.", optional: true })),
  ];
}

/** `skipped`: tarefas que a pessoa pulou com "Trocar" (voltam ao fim da fila). */
export function buildDayPlan(data: DashboardData, nowDate: Date, skipped: string[] = []): DayPlan {
  const now = minutesOfDay(nowDate, data.timeZone);

  const events: DayEvent[] = data.agenda
    .filter((m) => !m.allDay)
    .flatMap((m) => {
      const times = data.agendaTimes.find((t) => t.id === m.id);
      if (!times) return [];
      const start = minutesOfDay(new Date(times.startAt), data.timeZone);
      const end = Math.max(start + 1, minutesOfDay(new Date(times.endAt), data.timeZone));
      return [{ id: m.id, title: m.title, start, end, meetLink: m.meetLink }];
    })
    .sort((a, b) => a.start - b.start);

  // Linha do tempo: do agora até o fim do dia, compromissos e os intervalos livres.
  const timeline: TimelineItem[] = [];
  let cursor = now;
  for (const event of events.filter((e) => e.end > now)) {
    if (event.start - cursor >= MIN_FREE) timeline.push({ kind: "free", start: cursor, end: event.start });
    timeline.push({ kind: "event", start: event.start, end: event.end, event, current: event.start <= now });
    cursor = Math.max(cursor, event.end);
  }
  if (DAY_END - cursor >= MIN_FREE) timeline.push({ kind: "free", start: cursor, end: DAY_END });

  const queue = candidatesFor(data);
  const candidates = [...queue.filter((c) => !skipped.includes(c.task.key)), ...queue.filter((c) => skipped.includes(c.task.key))];

  return {
    now,
    meeting: events.find((e) => e.start <= now && now < e.end) ?? null,
    next: events.find((e) => e.start > now) ?? null,
    focus: candidates[0] ?? null,
    candidates,
    timeline,
  };
}
