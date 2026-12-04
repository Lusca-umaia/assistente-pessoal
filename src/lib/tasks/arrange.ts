import type { DashboardData, PersonalTask, WeekDay } from "@/@types/dashboard";
import { joinList } from "@/utils/speech-text";
import type { UpcomingEvent } from "@/lib/focus/closing";
import { estimate, rankTasks } from "@/lib/focus/plan";
import { durationLabel } from "@/lib/focus/plan";
import { dateLabel } from "./dates";
import { describeRepeat } from "./repeat";
import { type CreateItem, type EditItem, MAX_ITEMS, type MoveItem, newItemId, type Proposal, type ProposalItem, type TaskFields } from "./proposal";

/** Escolha do dia por regra: prazo, dias de descanso, horas por dia, agenda e o que já está marcado. */

const isOpen = (t: PersonalTask) => t.statusGroup !== "done";

/** Acontece num dia certo: não se adianta uma prova. */
const FIXED = /(^|[\s-])(ap\s?\d|prova|exame|apresenta[çc][ãa]o|semin[áa]rio|reuni[ãa]o|entrevista|consulta)\b/i;

/** Repete: o dia de cada ocorrência vem da regra (src/lib/tasks/repeat.ts), e a próxima nasce sozinha. */
export const repeats = (t: Pick<PersonalTask, "repeat">) => t.repeat !== null;

/** Repete todo dia. */
export const isDaily = (t: Pick<PersonalTask, "repeat">) => t.repeat === "d";

/** Tem dia certo: já aparece no calendário de prazos, sem precisar do Quando. */
export const hasFixedDay = (t: Pick<PersonalTask, "title" | "dueDate">) => t.dueDate !== null && FIXED.test(t.title);

/**
 * Encontra dias, somando o que já foi colocado.
 * - cedo: o primeiro dia em que couber (o que sobrou de hoje)
 * - espalhado: o dia mais leve, com folga antes do prazo (organizar a semana)
 */
export function createPlacer(data: DashboardData, events: UpcomingEvent[], mode: "cedo" | "espalhado" = "cedo") {
  const load = new Map(
    data.week.map((d) => [
      d.date,
      events.filter((e) => e.date === d.date).reduce((sum, e) => sum + e.minutes, 0) + d.tasks.filter(isOpen).reduce((sum, t) => sum + estimate(t, data.rhythm), 0),
    ]),
  );
  const days = data.week.slice(1);

  return {
    /** Minutos já ocupados em cada dia. */
    load,
    place({ title, dueDate, minutes }: { title: string; dueDate: string | null; minutes: number }): string {
      const urgent = dueDate !== null && dueDate <= data.today;
      const fixed = dueDate !== null && !urgent && FIXED.test(title);
      const allowed = days.filter((d) => dueDate === null || urgent || d.date <= dueDate);
      const workdays = allowed.filter((d) => !d.rest);
      const busy = (d: WeekDay) => load.get(d.date) ?? 0;
      const fits = (d: WeekDay) => busy(d) + minutes <= data.rhythm.capacity;
      const lightest = (list: WeekDay[]) => list.reduce((best, d) => (busy(d) < busy(best) ? d : best));
      // Descanso só se o prazo obrigar: sem prazo, aperta o dia mais leve.
      const overflow = (dueDate !== null && allowed.find(fits)) || lightest([workdays, allowed, days].find((list) => list.length > 0)!);
      const early = () => workdays.find(fits) ?? overflow;
      const light = () => {
        const relaxed = workdays.filter((d) => dueDate === null || d.date < dueDate);
        const pool = [relaxed, workdays].find((list) => list.some(fits));
        return pool ? lightest(pool.filter(fits)) : overflow;
      };
      const chosen = fixed ? dueDate : urgent ? days[0].date : (mode === "cedo" ? early() : light()).date;
      load.set(chosen, (load.get(chosen) ?? 0) + minutes);
      return chosen;
    },
  };
}

export type ArrangeScope = "overdue" | "week" | "undated";

const moveOf = (task: PersonalTask, to: string, note: string | null): MoveItem => ({
  kind: "move",
  id: newItemId(),
  taskId: task.id,
  title: task.title,
  from: task.when,
  to,
  due: task.dueDate,
  note,
});

function reasonFor(task: PersonalTask, data: DashboardData) {
  if (task.dueDate && task.dueDate < data.today) return "O prazo já passou.";
  if (task.dueDate === data.today) return "Vence hoje.";
  if (task.dueDate) return `Prazo: ${dateLabel(task.dueDate, data.today)}.`;
  return task.when && task.when < data.today ? "Ficou para trás." : "Estava sem dia.";
}

/** O que mudar no calendário, sugerido por regra. Null quando não há o que mudar. */
export function arrange(data: DashboardData, events: UpcomingEvent[], scope: ArrangeScope, area: string | null = null): Proposal | null {
  const { overdue, backlog } = data.tasks;
  const soon = data.week.flatMap((d) => d.deadlines).filter((t) => isOpen(t) && t.when === null && !hasFixedDay(t));
  const pool: Record<ArrangeScope, PersonalTask[]> = {
    overdue,
    week: [...overdue, ...soon, ...backlog.filter((t) => /alta|high/i.test(t.priority ?? ""))],
    undated: [...soon, ...backlog],
  };
  const wanted = new Map(pool[scope].filter((t) => t.source === "local" && !repeats(t) && (area === null || t.area === area)).map((t) => [t.key, t]));
  if (wanted.size === 0) return null;

  // Na ordem de importância: quem é mais urgente escolhe o dia primeiro.
  const ranked = rankTasks(data).map((c) => c.task).filter((t) => wanted.has(t.key));
  const order = [...ranked, ...[...wanted.values()].filter((t) => !ranked.some((r) => r.key === t.key))].slice(0, MAX_ITEMS);
  const placer = createPlacer(data, events, "espalhado");
  const items = order
    .map((t) => moveOf(t, placer.place({ title: t.title, dueDate: t.dueDate, minutes: estimate(t, data.rhythm) }), reasonFor(t, data)))
    .filter((i) => i.to !== i.from);
  return items.length > 0 ? { origin: "regra", message: describe(items, data.today), items } : null;
}

/** Encaixa uma tarefa só no primeiro dia que couber. */
export function arrangeOne(data: DashboardData, events: UpcomingEvent[], task: PersonalTask): Proposal {
  const to = createPlacer(data, events, "espalhado").place({ title: task.title, dueDate: task.dueDate, minutes: estimate(task, data.rhythm) });
  const items = [moveOf(task, to, task.dueDate ? `Prazo: ${dateLabel(task.dueDate, data.today)}.` : null)];
  return { origin: "regra", message: describe(items, data.today), items };
}

const MAX_NAMED = 3;

function createText({ fields }: CreateItem, today: string) {
  const parts = [
    fields.area && `em ${fields.area}`,
    fields.when && `para ${dateLabel(fields.when, today)}`,
    fields.due && `com prazo em ${dateLabel(fields.due, today)}`,
    fields.priority && `prioridade ${fields.priority.toLowerCase()}`,
    fields.effort && `esforço ${fields.effort.toLowerCase()}`,
    fields.time && `às ${fields.time}`,
    fields.repeat && `repetindo ${describeRepeat(fields.repeat)}`,
    fields.minutes && `cerca de ${durationLabel(fields.minutes)}`,
  ].filter(Boolean);
  return `criar ${fields.title}${parts.length ? `, ${parts.join(", ")}` : ", sem dia marcado"}`;
}

/** Nome de cada campo, como se fala. */
export const FIELD_LABELS: Record<keyof TaskFields, string> = {
  title: "nome",
  area: "área",
  when: "dia",
  due: "prazo",
  priority: "prioridade",
  effort: "esforço",
  repeat: "repetição",
  minutes: "duração",
  time: "horário",
};

/** O valor de um campo, como se fala. */
export function fieldValue(field: keyof TaskFields, value: string | number | null, today: string) {
  if (value === null) return "nenhum";
  if (typeof value === "number") return durationLabel(value);
  if (field === "repeat") return describeRepeat(value) ?? value;
  return field === "when" || field === "due" ? dateLabel(value, today) : value;
}

function editText({ title, changes }: EditItem, today: string) {
  const parts = (Object.keys(changes) as (keyof TaskFields)[]).map((field) => {
    const value = changes[field] ?? null;
    return value === null ? `${field === "repeat" ? "parar de repetir" : `tirar ${field === "area" || field === "minutes" ? "a" : "o"} ${FIELD_LABELS[field]}`}` : `${FIELD_LABELS[field]} para ${fieldValue(field, value, today)}`;
  });
  return `mudar ${title}: ${joinList(parts)}`;
}

function itemText(i: ProposalItem, today: string) {
  switch (i.kind) {
    case "create":
      return createText(i, today);
    case "move":
      return i.to ? `${i.from ? "passar" : "marcar"} ${i.title} para ${dateLabel(i.to, today)}` : `tirar o dia de ${i.title}`;
    case "edit":
      return editText(i, today);
    case "delete":
      return `apagar ${i.title}`;
  }
}

/** A proposta em voz alta. */
export function describe(items: ProposalItem[], today: string) {
  const texts = items.map((i) => itemText(i, today));
  const rest = texts.length - MAX_NAMED;
  const list = rest > 0 ? `${texts.slice(0, MAX_NAMED).join("; ")}; e mais ${rest}` : texts.length > 1 ? `${texts.slice(0, -1).join("; ")}; e ${texts.at(-1)}` : texts[0];
  const missing = items.filter((i) => i.kind === "create" && !i.fields.area).length;
  return `Preparei: ${list}. ${missing > 0 ? "Falta escolher a área." : "Se estiver bom, diga confirma."}`;
}

/** Depois de gravar. */
export function describeDone({ created, moved, edited, deleted }: { created: string[]; moved: string[]; edited: string[]; deleted: string[] }) {
  const named = (titles: string[]) => (titles.length > MAX_NAMED ? `${titles.length} tarefas` : joinList(titles));
  const parts = [
    created.length > 0 && `criei ${named(created)}`,
    moved.length > 0 && `remarquei ${named(moved)}`,
    edited.length > 0 && `mudei ${named(edited)}`,
    deleted.length > 0 && `apaguei ${named(deleted)}`,
  ].filter((p): p is string => Boolean(p));
  const text = joinList(parts);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
