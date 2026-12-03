import type { DashboardData, PersonalTask } from "@/@types/dashboard";
import { areaRank } from "@/lib/tasks/areas";

/**
 * Filtros da tela Tarefas. Tudo aqui é cálculo puro sobre os dados da página:
 * em que período cada tarefa cai, quais passam pelos filtros e como agrupar.
 */

export type Period = "atrasadas" | "hoje" | "semana" | "depois" | "sem-data" | "recorrentes";
export type Origin = "todas" | "minhas" | "reunioes";
export type GroupBy = "dia" | "area";

export interface Filters {
  period: Period | "todas";
  area: string | "todas"; // nome da área, "Sem área" ou "todas"
  origin: Origin;
  search: string;
  groupBy: GroupBy;
  showDone: boolean;
}

export const DEFAULT_FILTERS: Filters = { period: "todas", area: "todas", origin: "todas", search: "", groupBy: "dia", showDone: false };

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
  if (view === "sem-data" || view === "recorrentes") return { ...DEFAULT_FILTERS, period: view };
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

/** Aplica os filtros e agrupa. Grupos vazios saem. */
export function groupTasks(data: DashboardData, filters: Filters, periods: Map<string, Period>): Group[] {
  const visible = data.tasks.open.filter(
    (t) => matches(t, filters) && (filters.period === "todas" || periods.get(t.key) === filters.period),
  );
  const groups = filters.groupBy === "area" ? byArea(visible, data) : byDay(visible, periods, data);

  if (filters.showDone) {
    const done = data.tasks.doneToday.filter((t) => matches(t, filters));
    groups.push({ id: "concluidas", title: "Concluídas hoje", tasks: done, showDay: false });
  }
  return groups.filter((g) => g.tasks.length > 0);
}

/** Quantas tarefas cada período tem, já com os outros filtros aplicados. */
export function countByPeriod(data: DashboardData, filters: Filters, periods: Map<string, Period>) {
  const counts: Record<Period, number> = { atrasadas: 0, hoje: 0, semana: 0, depois: 0, "sem-data": 0, recorrentes: 0 };
  for (const t of data.tasks.open) if (matches(t, filters)) counts[periods.get(t.key)!]++;
  return counts;
}

/** Áreas que aparecem nas tarefas em aberto, para o filtro. */
export function areasIn(data: DashboardData) {
  const names = new Set(data.tasks.open.map((t) => t.area ?? NO_AREA));
  return [...names].sort((a, b) => areaRank(data.areaOrder, a) - areaRank(data.areaOrder, b));
}
