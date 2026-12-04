import type { DashboardData, PersonalTask } from "@/@types/dashboard";
import { minutesByTitle } from "@/lib/tasks/infer";
import { PEAK, type Rhythm } from "@/lib/rhythm";
import { areaRank } from "@/lib/tasks/areas";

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

interface DayEvent {
  id: number;
  title: string;
  start: number; // minutos desde a meia-noite, no fuso do usuário
  end: number;
  meetLink: string | null;
  /** Nome da agenda de onde veio; null: a principal. */
  calendar: string | null;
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
  /** A linha de horas: compromissos, tarefas com hora marcada e o tempo sem nada marcado. */
  timeline: TimelineItem[];
  /** Sem hora marcada: o que é para fazer hoje, na ordem sugerida, fora da linha de horas. */
  order: PersonalTask[];
  /** Pendentes que não couberam no dia. */
  unplaced: PersonalTask[];
}

const DAY_END = 22 * 60;
const MIDNIGHT = 24 * 60;
const BREAK = 10;
const MIN_GAP = 15;
const MIN_FREE = 45;
const DEEP_MIN = 60;
/** Só desempata: vale menos que a menor prioridade. */
const AREA_WEIGHT = 9;
/** Guardar ou usar o melhor horário da pessoa. */
const PEAK_WEIGHT = 15;
/** Mais que isso num dia é lista de desejos: o resto aparece como "não cabe hoje". */
const MAX_SUGGESTIONS = 6;
const MAX_REASONS = 3;
const LONG_WINDOW = 4 * 60;

type Effort = "deep" | "medium" | "light" | null;

function effortOf(task: Pick<PersonalTask, "effort">): Effort {
  const e = task.effort?.toLowerCase() ?? "";
  if (/profund|deep|alto|high/.test(e)) return "deep";
  if (/m[ée]di|medium/.test(e)) return "medium";
  if (/ras|shallow|baixo|low|leve/.test(e)) return "light";
  return null;
}

const MINUTES: Record<"medium" | "light" | "none", number> = { medium: 45, light: 20, none: 30 };

/**
 * Quanto a tarefa leva: a duração dada pela pessoa; senão, pelo esforço (uma profunda
 * leva uma sessão de foco); senão, pelo nome ("Pagar a conta" é rápido, "Prova" é longa).
 */
export function estimate(task: Pick<PersonalTask, "title" | "effort" | "minutes">, rhythm: Pick<Rhythm, "session">) {
  if (task.minutes) return task.minutes;
  const effort = effortOf(task);
  if (effort) return effort === "deep" ? rhythm.session : MINUTES[effort];
  return minutesByTitle(task.title, rhythm.session) ?? MINUTES.none;
}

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

/** Quanto somam as tarefas de hoje e as atrasadas, e as que não cabem no dia. */
export function dayLoad(plan: Pick<DayPlan, "candidates" | "unplaced">) {
  const pending = plan.candidates.filter((c) => !c.optional);
  return { count: pending.length, minutes: pending.reduce((sum, c) => sum + c.minutes, 0), unplaced: plan.unplaced };
}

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
      return [{ id: m.id, title: m.title, start, end: end > start ? end : MIDNIGHT, meetLink: m.meetLink, calendar: m.calendar }];
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Tarefa de hoje com hora marcada: ocupa o horário dela, como um compromisso. */
interface Pinned {
  task: PersonalTask;
  start: number;
  end: number;
}

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** As tarefas de hoje com hora marcada que ainda não terminaram. */
function pinnedOf(data: DashboardData, now: number): Pinned[] {
  const seen = new Set<string>();
  return [...data.tasks.today, ...data.tasks.doing]
    .filter((t) => t.time !== null && t.statusGroup !== "done" && t.date === data.today && !seen.has(t.key) && seen.add(t.key))
    .map((task) => {
      const start = toMinutes(task.time!);
      return { task, start, end: Math.min(start + estimate(task, data.rhythm), MIDNIGHT) };
    })
    .filter((p) => p.end > now)
    .sort((a, b) => a.start - b.start);
}

/** O melhor horário da pessoa, visto de agora: já é, ainda vem, ou não conta. */
type Peak = "now" | "ahead" | null;

/** Para onde a tarefa vai: o espaço, o compromisso seguinte e o horário. */
interface Slot {
  window: number;
  nextTitle: string | null;
  peak: Peak;
}

function score(task: PersonalTask, data: DashboardData, { window, nextTitle, peak }: Slot): FocusCandidate {
  const { today, areaOrder, rhythm } = data;
  const effort = effortOf(task);
  const minutes = estimate(task, rhythm);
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

  const rank = areaRank(areaOrder, task.area);
  if (rank < areaOrder.length && areaOrder.length > 1) {
    const points = Math.round(AREA_WEIGHT * (1 - rank / (areaOrder.length - 1)));
    weighted.push([points, rank === 0 ? `${task.area} vem primeiro na sua ordem` : null]);
  }
  if (effort === "deep" && peak === "now") weighted.push([PEAK_WEIGHT, "pega o seu melhor horário"]);

  let fit: string | null = null;
  if (effort === "deep" && peak === "ahead") {
    // Pode esperar pelo melhor horário, a menos que o prazo fale mais alto.
    weighted.push([-PEAK_WEIGHT, null]);
  } else if (effort === "deep" && window >= minutes) {
    weighted.push([20, null]);
    fit = `cabe inteira na sua janela livre de ${window > LONG_WINDOW ? "mais de 4 horas" : durationLabel(window)}`;
  } else if (effort === "deep" && window < Math.min(DEEP_MIN, minutes)) weighted.push([-30, null]);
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
const needs = (c: FocusCandidate) => Math.min(c.minutes, effortOf(c.task) === "deep" ? DEEP_MIN : 30);

function rank(data: DashboardData, slot: Slot, skipped: string[]): FocusCandidate[] {
  const { today, overdue, doing, backlog } = data.tasks;
  // Prazos próximos que ainda não têm dia marcado (os que têm, ficam para o dia deles).
  const soon = data.week.slice(1, 4).flatMap((d) => d.deadlines.filter((t) => t.date === t.dueDate));
  const unique = new Map<string, PersonalTask>();
  for (const t of [...overdue, ...today, ...doing, ...soon]) if (t.statusGroup !== "done") unique.set(t.key, t);

  let list = [...unique.values()].map((t) => score(t, data, slot)).sort(byRank);
  if (list.length === 0 && !data.week[0].rest) {
    // Nada para hoje: oferece algo sem data para adiantar, menos no descanso.
    list = backlog
      .map((t) => ({ ...score(t, data, slot), optional: true }))
      .sort(byRank)
      .slice(0, 3)
      .map((c) => ({ ...c, reasons: ["não há nada pendente para hoje", "esta dá para adiantar"] }));
  }
  // Puladas vão para o fim, na ordem em que foram puladas.
  const order = (c: FocusCandidate) => skipped.indexOf(c.task.key);
  return [...list.filter((c) => order(c) < 0), ...list.filter((c) => order(c) >= 0).sort((a, b) => order(a) - order(b))];
}

/** Ordem de importância sem olhar o relógio: para planejar outro dia. */
export const rankTasks = (data: DashboardData) => rank(data, { window: data.rhythm.session, nextTitle: null, peak: null }, []);

export function buildDayPlan(data: DashboardData, nowDate: Date, skipped: string[] = []): DayPlan {
  const now = minutesOfDay(nowDate, data.timeZone);
  const events = eventsOf(data, nowDate);
  const pinned = pinnedOf(data, now);
  // O que ocupa a linha do dia: compromissos e tarefas com hora marcada.
  const blocks: DayEvent[] = [...events, ...pinned.map((p) => ({ id: -p.task.id, title: p.task.title, start: p.start, end: p.end, meetLink: null, calendar: null }))].sort(
    (a, b) => a.start - b.start || a.end - b.end,
  );
  const meeting = events.find((e) => e.start <= now && now < e.end) ?? null;
  const busy = blocks.some((e) => e.start <= now && now < e.end);
  const free = busy ? Math.max(...blocks.filter((e) => e.start <= now).map((e) => e.end)) : now;
  const next = events.find((e) => e.start > now && e !== meeting) ?? null;
  // Fim do dia: só o que vence hoje (ou já venceu) justifica continuar.
  const late = free >= DAY_END - MIN_GAP;
  const dayEnd = late ? MIDNIGHT : DAY_END;
  const firstAfter = blocks.find((e) => e.start >= free) ?? null;
  const windowEnd = Math.max(free, Math.min(firstAfter?.start ?? dayEnd, dayEnd));
  const window = windowEnd - free;

  const cursorStart = Math.ceil(free / 5) * 5;
  const gaps: [number, number][] = [];
  let cursor = cursorStart;
  for (const e of blocks.filter((x) => x.end > free)) {
    if (e.start > cursor) gaps.push([cursor, Math.min(e.start, dayEnd)]);
    cursor = Math.max(cursor, e.end);
  }
  if (cursor < dayEnd) gaps.push([cursor, dayEnd]);
  // O tempo sem nada marcado, antes de o melhor horário dividir as janelas.
  const openGaps = gaps.map(([start, end]): [number, number] => [start, end]);

  const range = PEAK[data.rhythm.focusTime];
  const deepMinutes = Math.min(DEEP_MIN, data.rhythm.session);
  // Começar o melhor horário abre um espaço novo na linha do dia.
  if (range) {
    const split = gaps.findIndex(([start, end]) => start < range[0] && range[0] < end);
    if (split >= 0) gaps.splice(split, 1, [gaps[split][0], range[0]], [range[0], gaps[split][1]]);
  }
  const peakRoom = range ? gaps.reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, range[1]) - Math.max(start, range[0])), 0) : 0;
  const peakAt = (at: number): Peak => {
    if (!range || at >= range[1]) return null;
    if (at >= range[0]) return "now";
    // Só vale esperar se sobrar espaço nele.
    return gaps.some(([start, end]) => Math.min(end, range[1]) - Math.max(start, range[0]) >= deepMinutes) ? "ahead" : null;
  };

  const candidates = rank(data, { window, nextTitle: firstAfter?.title ?? null, peak: peakAt(free) }, skipped).filter(
    (c) => !late || (c.task.dueDate !== null && c.task.dueDate <= data.today),
  );
  // Com hora marcada, a tarefa já tem lugar: não é sugestão de encaixe.
  const isPinned = (c: FocusCandidate) => c.task.time !== null && c.task.date === data.today;
  const loose = candidates.filter((c) => !isPinned(c));
  const focus =
    loose.find((c) => !skipped.includes(c.task.key) && needs(c) <= window) ??
    loose.find((c) => needs(c) <= window) ??
    null;

  const timeline: TimelineItem[] = events.map((event) => ({
    kind: "event",
    start: event.start,
    end: event.end,
    event,
    current: event === meeting,
  }));
  for (const p of pinned) timeline.push({ kind: "task", start: p.start, end: p.end, task: p.task, current: p.start <= now && now < p.end });
  const waiting = loose.filter((c) => !c.optional && c !== focus);
  if (focus && !focus.optional) waiting.unshift(focus);

  const urgent = (c: FocusCandidate) => c.task.dueDate !== null && c.task.dueDate <= data.today;
  const isDeep = (c: FocusCandidate) => effortOf(c.task) === "deep";
  // O que o dia ainda aguenta, descontando o que já foi feito. Os compromissos já ocupam o lugar deles.
  // Prazo de hoje passa do limite.
  let budget = data.rhythm.capacity - [...data.tasks.doneToday, ...pinned.map((p) => p.task)].reduce((sum, t) => sum + estimate(t, data.rhythm), 0);
  const choose = (at: number, room: number) => {
    const fits = waiting.filter((c) => needs(c) <= room && (c === focus || urgent(c) || c.minutes <= budget));
    if (fits[0] === focus) return fits[0];
    const peak = peakAt(at);
    const due = fits.find(urgent);
    if (due || peak === null) return due ?? fits[0];
    if (peak === "now") return fits.find(isDeep) ?? fits[0];
    // As profundas que cabem no melhor horário esperam por ele.
    const held = waiting.filter((c) => isDeep(c) && !urgent(c)).slice(0, Math.floor(peakRoom / (data.rhythm.session + BREAK)) || 1);
    return fits.find((c) => !isDeep(c)) ?? fits.find((c) => !held.includes(c));
  };

  // Sem hora marcada, a tarefa é para fazer no dia: encaixar nas janelas só decide a
  // ordem e o que não cabe. Na linha de horas ela não entra.
  const order: PersonalTask[] = [];
  for (const [start, end] of gaps) {
    let at = start;
    while (end - at >= MIN_GAP && order.length < MAX_SUGGESTIONS) {
      const c = choose(at, end - at);
      if (!c) break;
      waiting.splice(waiting.indexOf(c), 1);
      budget -= c.minutes;
      order.push(c.task);
      at = Math.min(end, Math.min(at + c.minutes, end) + BREAK);
    }
  }
  if (!late) for (const [start, end] of openGaps) if (end - start >= MIN_FREE) timeline.push({ kind: "free", start, end });

  return {
    now,
    late,
    meeting,
    next,
    focus,
    windowEnd,
    candidates,
    timeline: timeline.sort((a, b) => a.start - b.start),
    order,
    // Prazo dos próximos dias não é pendência de hoje.
    unplaced: waiting.map((c) => c.task).filter((t) => [t.date, t.dueDate].some((d) => d !== null && d <= data.today)),
  };
}
