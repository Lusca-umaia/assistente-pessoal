import type { DashboardData, PersonalTask } from "@/services/dashboard/types";

/**
 * Decide por onde começar e encaixa as tarefas nos horários livres.
 * É regra, não IA: a mesma entrada dá sempre a mesma resposta, e o motivo
 * mostrado é exatamente o que pesou na escolha.
 */

export interface FocusCandidate {
  task: PersonalTask;
  score: number;
  /** Duração sugerida, pelo esforço. */
  minutes: number;
  /** Motivos em frases curtas, do mais forte para o mais fraco. */
  reasons: string[];
  /** Sem urgência: só para adiantar, quando não há nada para hoje. */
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
  | { kind: "task"; start: number; end: number; task: PersonalTask; current: boolean }
  | { kind: "free"; start: number; end: number };

export interface DayPlan {
  now: number;
  /** Passou das 22h: hora de encerrar. */
  late: boolean;
  /** Compromisso acontecendo agora. */
  meeting: DayEvent | null;
  next: DayEvent | null;
  focus: FocusCandidate | null;
  /** Fim da janela livre atual. */
  windowEnd: number;
  candidates: FocusCandidate[];
  timeline: TimelineItem[];
  /** Pendentes que não couberam no dia. */
  unplaced: PersonalTask[];
}

const DAY_END = 22 * 60;
const MIDNIGHT = 24 * 60;
const BREAK = 10;
const MIN_GAP = 15;
const MIN_FREE = 45;
const DEEP_MIN = 60;
/** Mais que isso num dia é lista de desejos: o resto aparece como "não cabe hoje". */
const MAX_SUGGESTIONS = 6;
const MAX_REASONS = 3;
const LONG_WINDOW = 4 * 60;

type Effort = "deep" | "medium" | "light" | null;

function effortOf(task: PersonalTask): Effort {
  const e = task.effort?.toLowerCase() ?? "";
  if (/profund|deep|alto|high/.test(e)) return "deep";
  if (/m[ée]di|medium/.test(e)) return "medium";
  if (/ras|shallow|baixo|low|leve/.test(e)) return "light";
  return null;
}

const MINUTES: Record<"deep" | "medium" | "light" | "none", number> = { deep: 90, medium: 45, light: 20, none: 30 };

/** Duração sugerida da tarefa, pelo esforço. */
export const estimate = (task: PersonalTask) => MINUTES[effortOf(task) ?? "none"];

export function minutesOfDay(date: Date, timeZone: string) {
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(date)
    .split(":")
    .map(Number);
  return h * 60 + m;
}

/** 644 → "10:44". */
export const clockLabel = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** 95 → "1 h 35 min". */
export function durationLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && `${h} h`, m > 0 && `${m} min`].filter(Boolean).join(" ") || "0 min";
}

const onDay = (weekday: string) => `${/^(sábado|domingo)/.test(weekday) ? "no" : "na"} ${weekday}`;

/** Frase com os motivos: "Vence amanhã, é profunda e cabe na sua janela livre de 1 h 35 min." */
export function reasonSentence(reasons: string[]) {
  if (reasons.length === 0) return "";
  const text = reasons.length === 1 ? reasons[0] : `${reasons.slice(0, -1).join(", ")} e ${reasons.at(-1)}`;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}

function eventsOf(data: DashboardData, now: Date): DayEvent[] {
  return data.agenda
    .flatMap((m) => {
      const times = data.agendaTimes.find((t) => t.id === m.id);
      if (m.allDay || !times || new Date(times.endAt) <= now) return [];
      const start = minutesOfDay(new Date(times.startAt), data.timeZone);
      const end = minutesOfDay(new Date(times.endAt), data.timeZone);
      // Atravessou a meia-noite: conta até o fim do dia.
      return [{ id: m.id, title: m.title, start, end: end > start ? end : MIDNIGHT, meetLink: m.meetLink }];
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

function score(task: PersonalTask, data: DashboardData, window: number, nextTitle: string | null): FocusCandidate {
  const { today } = data;
  const effort = effortOf(task);
  const minutes = MINUTES[effort ?? "none"];
  const weighted: [points: number, reason: string | null][] = [];

  const dueIn = task.dueDate ? data.week.findIndex((d) => d.date === task.dueDate) : -1;
  const pastDue = task.dueDate !== null && task.dueDate < today;
  if (pastDue) weighted.push([110, "o prazo já passou"]);
  else if (dueIn === 0) weighted.push([100, "vence hoje"]);
  else if (dueIn === 1) weighted.push([35, "vence amanhã"]);
  else if (dueIn > 1 && dueIn <= 3) weighted.push([20, `vence ${onDay(data.week[dueIn].weekdayLong)}`]);

  if (task.date && task.date < today && !pastDue) weighted.push([40, "ficou para trás"]);
  else if (task.date === today && dueIn !== 0) weighted.push([25, "estava planejada para hoje"]);

  if (/alta|high/i.test(task.priority ?? "")) weighted.push([26, "tem prioridade alta"]);
  else if (/m[ée]dia|medium/i.test(task.priority ?? "")) weighted.push([10, null]);
  if (task.statusGroup === "doing") weighted.push([20, "já está em andamento"]);

  if (data.startWith === task.key) weighted.push([60, "você escolheu começar por ela"]);

  let fit: string | null = null;
  if (effort === "deep" && window >= MINUTES.deep) {
    weighted.push([20, null]);
    fit = `cabe inteira na sua janela livre de ${window > LONG_WINDOW ? "mais de 4 horas" : durationLabel(window)}`;
  } else if (effort === "deep" && window < DEEP_MIN) weighted.push([-30, null]);
  else if (effort === "light" && window < MIN_FREE) {
    weighted.push([15, null]);
    fit = nextTitle ? `cabe antes de ${nextTitle}` : "cabe no tempo que resta";
  }

  // Os motivos mais fortes primeiro, sem perder o do encaixe.
  const main = weighted
    .sort(([x], [y]) => y - x)
    .flatMap(([, reason]) => reason ?? [])
    .slice(0, fit ? MAX_REASONS - 1 : MAX_REASONS);
  return {
    task,
    score: weighted.reduce((sum, [points]) => sum + points, 0),
    minutes,
    reasons: fit ? [...main, fit] : main,
    optional: false,
  };
}

const byRank = (a: FocusCandidate, b: FocusCandidate) =>
  b.score - a.score ||
  (a.task.dueDate ?? "9999").localeCompare(b.task.dueDate ?? "9999") ||
  a.task.title.localeCompare(b.task.title, "pt-BR");

/** Tempo mínimo para valer a pena começar. */
const needs = (c: FocusCandidate) => (effortOf(c.task) === "deep" ? DEEP_MIN : Math.min(c.minutes, 30));

function rank(data: DashboardData, window: number, nextTitle: string | null, skipped: string[]): FocusCandidate[] {
  const { today, overdue, doing, backlog } = data.tasks;
  // Prazos próximos que ainda não têm dia marcado (os que têm, ficam para o dia deles).
  const soon = data.week.slice(1, 4).flatMap((d) => d.deadlines.filter((t) => t.date === t.dueDate));
  const unique = new Map<string, PersonalTask>();
  for (const t of [...overdue, ...today, ...doing, ...soon]) if (t.statusGroup !== "done") unique.set(t.key, t);

  let list = [...unique.values()].map((t) => score(t, data, window, nextTitle)).sort(byRank);
  if (list.length === 0) {
    // Dia livre: oferece algo sem data para adiantar.
    list = backlog
      .map((t) => ({ ...score(t, data, window, nextTitle), optional: true }))
      .sort(byRank)
      .slice(0, 3)
      .map((c) => ({ ...c, reasons: ["não há nada pendente para hoje", "esta dá para adiantar"] }));
  }
  // Puladas vão para o fim, na ordem em que foram puladas.
  const order = (c: FocusCandidate) => skipped.indexOf(c.task.key);
  return [...list.filter((c) => order(c) < 0), ...list.filter((c) => order(c) >= 0).sort((a, b) => order(a) - order(b))];
}

/** Ordem de importância sem olhar o relógio: para planejar outro dia. */
export const rankTasks = (data: DashboardData) => rank(data, MINUTES.deep, null, []);

export function buildDayPlan(data: DashboardData, nowDate: Date, skipped: string[] = []): DayPlan {
  const now = minutesOfDay(nowDate, data.timeZone);
  const events = eventsOf(data, nowDate);
  const meeting = events.find((e) => e.start <= now && now < e.end) ?? null;
  const free = meeting ? Math.max(...events.filter((e) => e.start <= now).map((e) => e.end)) : now;
  const next = events.find((e) => e.start > now && e !== meeting) ?? null;
  // Fim do dia: só o que vence hoje (ou já venceu) justifica continuar.
  const late = free >= DAY_END - MIN_GAP;
  const dayEnd = late ? MIDNIGHT : DAY_END;
  const firstAfter = events.find((e) => e.start >= free) ?? null;
  const windowEnd = Math.max(free, Math.min(firstAfter?.start ?? dayEnd, dayEnd));
  const window = windowEnd - free;

  const candidates = rank(data, window, firstAfter?.title ?? null, skipped).filter(
    (c) => !late || (c.task.dueDate !== null && c.task.dueDate <= data.today),
  );
  const focus =
    candidates.find((c) => !skipped.includes(c.task.key) && needs(c) <= window) ??
    candidates.find((c) => needs(c) <= window) ??
    null;

  // --- Encaixe no dia -------------------------------------------------------------
  const timeline: TimelineItem[] = events.map((event) => ({
    kind: "event",
    start: event.start,
    end: event.end,
    event,
    current: event === meeting,
  }));
  const waiting = candidates.filter((c) => !c.optional && c !== focus);
  if (focus && !focus.optional) waiting.unshift(focus);

  let cursor = Math.ceil(free / 5) * 5;
  const gaps: [number, number][] = [];
  for (const e of events.filter((x) => x.end > free)) {
    if (e.start > cursor) gaps.push([cursor, Math.min(e.start, dayEnd)]);
    cursor = Math.max(cursor, e.end);
  }
  if (cursor < dayEnd) gaps.push([cursor, dayEnd]);

  let placed = 0;
  for (const [start, end] of gaps) {
    let at = start;
    while (end - at >= MIN_GAP && placed < MAX_SUGGESTIONS) {
      const index = waiting.findIndex((c) => needs(c) <= end - at);
      if (index < 0) break;
      const [c] = waiting.splice(index, 1);
      placed++;
      const stop = Math.min(at + c.minutes, end);
      timeline.push({ kind: "task", start: at, end: stop, task: c.task, current: !meeting && c === focus && at - now < 10 });
      at = Math.min(end, stop + BREAK);
    }
    if (!late && end - at >= MIN_FREE) timeline.push({ kind: "free", start: at, end });
  }

  return {
    now,
    late,
    meeting,
    next,
    focus,
    windowEnd,
    candidates,
    timeline: timeline.sort((a, b) => a.start - b.start),
    // Prazo dos próximos dias não é pendência de hoje.
    unplaced: waiting.map((c) => c.task).filter((t) => [t.date, t.dueDate].some((d) => d !== null && d <= data.today)),
  };
}
