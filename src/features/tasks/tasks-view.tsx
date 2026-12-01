"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarPlusIcon, PlusIcon } from "lucide-react";
import { AreaDot } from "@/components/area";
import { Button, buttonClass } from "@/components/button";
import { Empty, PageTitle, Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { cn } from "@/lib/utils";
import type { PersonalTask } from "@/services/dashboard/types";
import { areaRank } from "@/services/tasks/areas";
import { AreaManager } from "./area-manager";
import { ProposalProvider } from "./proposal-context";
import { ProposalPanel } from "./proposal-panel";
import { TaskRow } from "./task-row";
import { useProposal } from "./use-proposal";
import { useTaskActions } from "./use-task-actions";
import type { TasksViewId } from "./views";
import { WeekBoard } from "./week-board";

function List({ tasks, ...props }: { tasks: PersonalTask[]; showDay?: boolean; hideArea?: boolean; placeable?: boolean }) {
  return (
    <ul className="divide-y">
      {tasks.map((t) => (
        <TaskRow key={t.key} task={t} {...props} />
      ))}
    </ul>
  );
}

function Week() {
  const { data } = useDashboard();
  const lastDay = data.week[data.week.length - 1].date;
  const later = data.tasks.open
    .filter((t) => t.date !== null && t.date > lastDay)
    .sort((a, b) => a.date!.localeCompare(b.date!));
  return (
    <div className="space-y-10">
      {data.tasks.overdue.length > 0 && (
        <Section title="Atrasadas">
          <List tasks={data.tasks.overdue} />
        </Section>
      )}
      <WeekBoard />
      {later.length > 0 && (
        <Section title="Depois">
          <List tasks={later} showDay />
        </Section>
      )}
    </div>
  );
}

function Areas({ editing, newName }: { editing: boolean; newName: string }) {
  const { data } = useDashboard();
  const [managing, setManaging] = useState(editing);
  const groups = new Map<string, PersonalTask[]>();
  for (const t of data.tasks.open) groups.set(t.area ?? "Sem área", [...(groups.get(t.area ?? "Sem área") ?? []), t]);
  const rank = (name: string) => areaRank(data.areaOrder, name);
  const sorted = [...groups.entries()].sort(([x, a], [y, b]) => rank(x) - rank(y) || b.length - a.length);

  return (
    <>
      {data.taskOptions &&
        (managing ? (
          <div className="mb-12">
            <AreaManager initialName={newName} onClose={() => setManaging(false)} />
          </div>
        ) : (
          <Button onClick={() => setManaging(true)} className="mb-8">
            Editar áreas
          </Button>
        ))}
      <div className="gap-x-12 lg:columns-2">
        {sorted.map(([name, tasks]) => (
          <section key={name} className="mb-10 break-inside-avoid">
            <h2 className="mb-1 flex items-center gap-2.5 text-[15px] font-semibold text-ink">
              <AreaDot color={tasks[0].areaColor} />
              {name}
              <span className="narrow font-normal text-ink-3">{tasks.length}</span>
            </h2>
            <List tasks={tasks} showDay hideArea />
          </section>
        ))}
      </div>
    </>
  );
}

/** Tudo o que há para fazer, por dia, por área ou à espera de um dia. */
export function TasksView({ view, editAreas, newArea }: { view: TasksViewId; editAreas: boolean; newArea: string }) {
  const { data } = useDashboard();
  const proposal = useProposal(useTaskActions());
  const { backlog, recurring } = data.tasks;

  const tabs: { id: TasksViewId; label: string; count?: number }[] = [
    { id: "semana", label: "Semana" },
    { id: "areas", label: "Por área" },
    { id: "sem-data", label: "Sem data", count: backlog.length },
    { id: "recorrentes", label: "Recorrentes", count: recurring.length },
  ];

  if (!data.notion.configured && data.tasks.open.length === 0) {
    return (
      <>
        <PageTitle title="Tarefas" />
        <Empty>Conecte a sua base de tarefas do Notion para vê-las aqui e criar novas.</Empty>
        <Link href="/ajustes" className={buttonClass("primary", "mt-4 w-fit")}>
          Conectar o Notion
        </Link>
      </>
    );
  }

  return (
    <ProposalProvider value={proposal}>
      <PageTitle title="Tarefas">
        {data.taskOptions && (
          <>
            <Button onClick={() => void proposal.openArrange("week")} busy={proposal.arranging} icon={<CalendarPlusIcon />}>
              Organizar a semana
            </Button>
            <Button variant="primary" onClick={proposal.openBlank} icon={<PlusIcon />}>
              Nova tarefa
            </Button>
          </>
        )}
      </PageTitle>

      {proposal.proposal && (
        <div className="mb-12">
          <ProposalPanel state={proposal} onClose={proposal.close} />
        </div>
      )}

      <nav aria-label="Visões" className="mb-8 flex gap-x-4 overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] sm:gap-x-6">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={t.id === "semana" ? "/tarefas" : `/tarefas?ver=${t.id}`}
            scroll={false}
            aria-current={t.id === view ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 pb-3 text-[15px] whitespace-nowrap transition-colors",
              t.id === view ? "border-ink text-ink" : "border-transparent text-ink-3 hover:text-ink",
            )}
          >
            {t.label}
            {t.count !== undefined && <span className="narrow ml-1.5 text-ink-3">{t.count}</span>}
          </Link>
        ))}
      </nav>

      {view === "semana" && <Week />}
      {view === "areas" && <Areas key={newArea} editing={editAreas} newName={newArea} />}
      {view === "sem-data" &&
        (backlog.length > 0 ? <List tasks={backlog} placeable /> : <Empty>Nenhuma tarefa sem data. Tudo tem um dia marcado.</Empty>)}
      {view === "recorrentes" &&
        (recurring.length > 0 ? <List tasks={recurring} /> : <Empty>Nenhuma recorrente à espera. As diárias aparecem em Hoje.</Empty>)}
    </ProposalProvider>
  );
}
