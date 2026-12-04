"use client";

import { useMemo, useState } from "react";
import { CalendarPlusIcon, PlusIcon, SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { Button } from "@/components/button";
import { inputClass } from "@/components/form";
import { Select } from "@/components/select";
import { Empty, PageTitle, Section } from "@/components/section";
import { useDashboard } from "@/context/dashboard-context";
import { cn } from "@/utils/cn";
import { AreaManager } from "@/components/tasks/area-manager";
import {
  areasIn,
  countByPeriod,
  DEFAULT_FILTERS,
  type Filters,
  filtersFromView,
  groupTasks,
  type GroupBy,
  type Origin,
  type Period,
  PERIOD_LABELS,
  matches,
  periodsOf,
} from "@/app/(dashboard)/tarefas/utils/filters";
import { ProposalProvider } from "@/context/proposal-context";
import { ProposalPanel } from "@/components/tasks/proposal-panel";
import { TaskRow } from "@/components/tasks/task-row";
import { useDesk } from "@/hooks/use-desk";
import { Assistant } from "@/components/chat/assistant";
import type { TasksViewId } from "@/app/(dashboard)/tarefas/utils/views";
import type { PersonalTask } from "@/@types/dashboard";

/** Chip de período, com a quantidade de tarefas nele. */
function PeriodChip({ label, count, active, tone, onClick }: { label: string; count: number; active: boolean; tone?: "late"; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors",
        active ? "border-ink bg-ink text-black" : "border-line text-ink-2 hover:border-ink-3 hover:text-ink",
      )}
    >
      {label}
      <span className={cn("narrow", active ? "text-black/60" : tone === "late" && count > 0 ? "text-late" : "text-ink-3")}>{count}</span>
    </button>
  );
}

/** Todas as tarefas numa lista só, com filtros no lugar das abas. */
export function TasksView({ view, done, editAreas, newArea }: { view: TasksViewId; done: PersonalTask[]; editAreas: boolean; newArea: string }) {
  const { data } = useDashboard();
  const desk = useDesk();
  const { proposal } = desk;
  const [filters, setFilters] = useState<Filters>(() => filtersFromView(view));
  const [managingAreas, setManagingAreas] = useState(editAreas);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters((f) => ({ ...f, [key]: value }));

  const periods = useMemo(() => periodsOf(data), [data]);
  const groups = useMemo(() => groupTasks(data, done, filters, periods), [data, done, filters, periods]);
  const counts = useMemo(() => countByPeriod(data, filters, periods), [data, filters, periods]);
  const areas = useMemo(() => areasIn(data, done), [data, done]);
  const doneCount = useMemo(() => done.filter((t) => matches(t, filters)).length, [done, filters]);
  const showingDone = filters.period === "concluidas";
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const filtered = JSON.stringify({ ...filters, groupBy: DEFAULT_FILTERS.groupBy }) !== JSON.stringify(DEFAULT_FILTERS);

  return (
    <ProposalProvider value={proposal}>
      <PageTitle title="Tarefas">
        <Button onClick={() => setManagingAreas((v) => !v)} icon={<SlidersHorizontalIcon />}>
          Áreas
        </Button>
        <Button onClick={() => void proposal.openArrange("week")} busy={proposal.arranging} icon={<CalendarPlusIcon />}>
          Organizar a semana
        </Button>
        <Button variant="primary" onClick={proposal.openBlank} icon={<PlusIcon />}>
          Nova tarefa
        </Button>
      </PageTitle>

      {managingAreas && (
        <div className="mb-12">
          <AreaManager key={newArea} initialName={newArea} onClose={() => setManagingAreas(false)} />
        </div>
      )}

      {proposal.proposal && (
        <div className="mb-12">
          <ProposalPanel state={proposal} onClose={proposal.close} />
        </div>
      )}

      {/* --- Filtros ------------------------------------------------------------ */}
      <div className="mb-8 space-y-3 border-b pb-6">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-0 flex-1 basis-60">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input
              type="search"
              value={filters.search}
              onChange={(e) => set("search", e.target.value)}
              placeholder="Buscar tarefa"
              aria-label="Buscar tarefa"
              className={cn(inputClass, "pl-9")}
            />
          </label>
          <Select
            value={filters.area}
            onChange={(v) => set("area", v)}
            aria-label="Filtrar por área"
            className="w-auto"
            options={[{ value: "todas", label: "Todas as áreas" }, ...areas.map((a) => ({ value: a, label: a }))]}
          />
          <Select
            value={filters.origin}
            onChange={(v) => set("origin", v as Origin)}
            aria-label="Filtrar por origem"
            className="w-auto"
            options={[
              { value: "todas", label: "Todas as origens" },
              { value: "minhas", label: "Criadas por mim" },
              { value: "reunioes", label: "De reuniões" },
            ]}
          />
          <Select
            value={filters.groupBy}
            onChange={(v) => set("groupBy", v as GroupBy)}
            aria-label="Agrupar tarefas"
            className="w-auto"
            options={[
              { value: "dia", label: "Agrupar por dia" },
              { value: "area", label: "Agrupar por área" },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div role="group" aria-label="Período" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] max-sm:w-full">
            <PeriodChip label="Todas" count={total} active={filters.period === "todas"} onClick={() => set("period", "todas")} />
            {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
              <PeriodChip
                key={p}
                label={PERIOD_LABELS[p]}
                count={counts[p]}
                tone={p === "atrasadas" ? "late" : undefined}
                active={filters.period === p}
                onClick={() => set("period", filters.period === p ? "todas" : p)}
              />
            ))}
            <span aria-hidden className="mx-1 w-px shrink-0 self-stretch bg-line" />
            <PeriodChip label="Concluídas" count={doneCount} active={showingDone} onClick={() => set("period", showingDone ? "todas" : "concluidas")} />
          </div>
          <div className="flex items-center gap-4 sm:ml-auto">
            {filtered && (
              <button type="button" onClick={() => setFilters((f) => ({ ...DEFAULT_FILTERS, groupBy: f.groupBy }))} className="text-sm text-ink-3 underline underline-offset-4 hover:text-ink">
                Limpar filtros
              </button>
            )}
          </div>
        </div>
      </div>

      {/* --- Lista ---------------------------------------------------------------- */}
      {groups.length === 0 ? (
        <Empty>
          {showingDone
            ? done.length === 0
              ? "Nenhuma tarefa concluída ainda."
              : "Nenhuma concluída com esses filtros."
            : filtered
              ? "Nenhuma tarefa com esses filtros."
              : "Nenhuma tarefa em aberto. Use “Nova tarefa” para cadastrar uma."}
        </Empty>
      ) : (
        <div className="max-w-4xl space-y-10">
          {groups.map((g) => (
            <Section key={g.id} title={g.title} aside={String(g.tasks.length)} className={cn(g.tone === "late" && "[&_h2]:text-late")}>
              <ul className="divide-y">
                {g.tasks.map((t) => (
                  <TaskRow key={t.key} task={t} showDay={g.showDay} hideArea={filters.groupBy === "area"} placeable={g.id === "sem-data"} />
                ))}
              </ul>
            </Section>
          ))}
        </div>
      )}
      <Assistant desk={desk} />
    </ProposalProvider>
  );
}
