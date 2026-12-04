import type { DashboardData, PersonalTask } from "@/@types/dashboard";
import { areaRank } from "@/lib/tasks/areas";
import { day, toDateKey } from "@/utils/date";

/**
 * Filtros da tela Tarefas. Tudo aqui é cálculo puro sobre os dados da página:
 * em que período cada tarefa cai, quais passam pelos filtros e como agrupar.
 */

export type Period = "atrasadas" | "hoje" | "semana" | "depois" | "sem-data" | "recorrentes";
export type Origin = "todas" | "minhas" | "reunioes";
export type GroupBy = "dia" | "area";

/** "concluidas" troca a lista das abertas pela das concluídas. */
export interface Filters {
  period: Period | "todas" | "concluidas";
  area: string | "todas"; // nome da área, "Sem área" ou "todas"
  origin: Origin;
  search: string;
  groupBy: GroupBy;
}

export const DEFAULT_FILTERS: Filters = { period: "todas", area: "todas", origin: "todas", search: "", groupBy: "dia" };

export const PERIOD_LABELS: Record<Period, string> = {
  atrasadas: "Atrasadas",
  hoje: "Hoje",
  semana: "Próximos 7 dias",
  depois: "Depois",
  "sem-data": "Sem data",
  recorrentes: "Recorrentes",
};

export const NO_AREA = "Sem área";

/** Os links antigos (/tarefas?ver=...) viram um filtro. */
export function filtersFromView(view: string | undefined): Filters {
  if (view === "areas") return { ...DEFAULT_FILTERS, groupBy: "area" };
  if (view === "sem-data" || view === "recorrentes" || view === "concluidas") return { ...DEFAULT_FILTERS, period: view };
  return DEFAULT_FILTERS;
}

/** Em qual período cada tarefa em aberto cai (uma só). */
export function periodsOf(data: DashboardData): Map<string, Period> {
  const lastDay = data.week[data.week.length - 1].date;
  const periods = new Map<string, Period>();
  const mark = (tasks: PersonalTask[], period: Period) => tasks.forEach((t) => periods.has(t.key) || periods.set(t.key, period));

  mark(data.tasks.overdue, "atrasadas");
  mark(data.tasks.today, "hoje");
  mark(data.tasks.recurring, "recorrentes");
  mark(data.tasks.backlog, "sem-data");
  for (const t of data.tasks.open) {
    if (periods.has(t.key)) continue;
    if (t.date === null) periods.set(t.key, "sem-data");
    else periods.set(t.key, t.date <= lastDay ? "semana" : "depois");
  }
  return periods;
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** As tarefas que passam pelos filtros (sem olhar o período, que é tratado à parte). */
export function matches(task: PersonalTask, filters: Filters) {
  if (filters.area !== "todas" && (task.area ?? NO_AREA) !== filters.area) return false;
  if (filters.origin === "minhas" && task.source !== "local") return false;
  if (filters.origin === "reunioes" && task.source !== "meeting") return false;
  const search = plain(filters.search.trim());
  return !search || plain(`${task.title} ${task.area ?? ""}`).includes(search);
}

export interface Group {
  id: string;
  title: string;
  tasks: PersonalTask[];
  /** Em grupos sem um dia no título, cada tarefa mostra o seu. */
  showDay: boolean;
  tone?: "late";
}

const byDate = (a: PersonalTask, b: PersonalTask) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.title.localeCompare(b.title, "pt-BR");

/** Grupos na ordem do tempo: atrasadas, hoje, cada dia da semana, depois, sem data e recorrentes. */
function byDay(tasks: PersonalTask[], periods: Map<string, Period>, data: DashboardData): Group[] {
  const of = (period: Period) => tasks.filter((t) => periods.get(t.key) === period);
  const week = of("semana");
  return [
    { id: "atrasadas", title: "Atrasadas", tasks: of("atrasadas"), showDay: true, tone: "late" as const },
    { id: "hoje", title: "Hoje", tasks: of("hoje"), showDay: false },
    ...data.week.slice(1).map((d, i) => ({
      id: d.date,
      title: `${i === 0 ? "Amanhã" : d.weekdayLong.charAt(0).toUpperCase() + d.weekdayLong.slice(1)} · ${d.dayOfMonth}/${d.date.slice(5, 7)}`,
      tasks: week.filter((t) => t.date === d.date),
      showDay: false,
    })),
    { id: "depois", title: "Depois", tasks: of("depois").sort(byDate), showDay: true },
    { id: "sem-data", title: "Sem data", tasks: of("sem-data"), showDay: false },
    { id: "recorrentes", title: "Recorrentes", tasks: of("recorrentes"), showDay: false },
  ];
}

/** Um grupo por área, na ordem que a pessoa definiu; dentro dele, por data. */
function byArea(tasks: PersonalTask[], data: DashboardData): Group[] {
  const groups = new Map<string, PersonalTask[]>();
  for (const t of tasks) groups.set(t.area ?? NO_AREA, [...(groups.get(t.area ?? NO_AREA) ?? []), t]);
  return [...groups.entries()]
    .sort(([x, a], [y, b]) => areaRank(data.areaOrder, x) - areaRank(data.areaOrder, y) || b.length - a.length)
    .map(([name, list]) => ({ id: `area-${name}`, title: name, tasks: list.sort(byDate), showDay: true }));
}

/** Concluídas pela data em que foram concluídas: hoje, ontem, últimos 7 dias e antes. */
function byCompletion(tasks: PersonalTask[], today: string): Group[] {
  const yesterday = day(today).subtract(1, "day").format("YYYY-MM-DD");
  const weekAgo = day(today).subtract(7, "day").format("YYYY-MM-DD");
  const when = (t: PersonalTask) => (t.completedAt ? toDateKey(t.completedAt) : "");
  return [
    { id: "feitas-hoje", title: "Concluídas hoje", tasks: tasks.filter((t) => when(t) >= today), showDay: false },
    { id: "feitas-ontem", title: "Ontem", tasks: tasks.filter((t) => when(t) === yesterday), showDay: false },
    { id: "feitas-semana", title: "Últimos 7 dias", tasks: tasks.filter((t) => when(t) < yesterday && when(t) >= weekAgo), showDay: false },
    { id: "feitas-antes", title: "Antes", tasks: tasks.filter((t) => when(t) < weekAgo), showDay: false },
  ];
}

/** As que repetem, todas, de qualquer dia: o lugar de ver e mudar as regras. */
const isRepeating = (t: PersonalTask, periods: Map<string, Period>) => t.repeat !== null || periods.get(t.key) === "recorrentes";

/** Aplica os filtros e agrupa. Grupos vazios saem. */
export function groupTasks(data: DashboardData, done: PersonalTask[], filters: Filters, periods: Map<string, Period>): Group[] {
  if (filters.period === "recorrentes") {
    const visible = data.tasks.open.filter((t) => matches(t, filters) && isRepeating(t, periods)).sort(byDate);
    const groups = filters.groupBy === "area" ? byArea(visible, data) : [{ id: "recorrentes", title: "Recorrentes", tasks: visible, showDay: true }];
    return groups.filter((g) => g.tasks.length > 0);
  }
  if (filters.period === "concluidas") {
    const visible = done.filter((t) => matches(t, filters));
    const groups = filters.groupBy === "area" ? byArea(visible, data) : byCompletion(visible, data.today);
    return groups.filter((g) => g.tasks.length > 0);
  }
  const visible = data.tasks.open.filter(
    (t) => matches(t, filters) && (filters.period === "todas" || periods.get(t.key) === filters.period),
  );
  const groups = filters.groupBy === "area" ? byArea(visible, data) : byDay(visible, periods, data);
  return groups.filter((g) => g.tasks.length > 0);
}

/** Quantas tarefas cada período tem, já com os outros filtros aplicados. */
export function countByPeriod(data: DashboardData, filters: Filters, periods: Map<string, Period>) {
  const counts: Record<Period, number> = { atrasadas: 0, hoje: 0, semana: 0, depois: 0, "sem-data": 0, recorrentes: 0 };
  for (const t of data.tasks.open) if (matches(t, filters)) counts[periods.get(t.key)!]++;
  counts.recorrentes = data.tasks.open.filter((t) => matches(t, filters) && isRepeating(t, periods)).length;
  return counts;
}

/** Áreas que aparecem nas tarefas (abertas e concluídas), para o filtro. */
export function areasIn(data: DashboardData, done: PersonalTask[]) {
  const names = new Set([...data.tasks.open, ...done].map((t) => t.area ?? NO_AREA));
  return [...names].sort((a, b) => areaRank(data.areaOrder, a) - areaRank(data.areaOrder, b));
}
