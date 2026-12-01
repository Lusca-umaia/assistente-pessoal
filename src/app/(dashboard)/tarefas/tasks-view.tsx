"use client";

import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { HudButton, HudPanel } from "../_components/jarvis/hud";
import { MissionsPanel } from "../_components/jarvis/panels";
import { TaskRow } from "../_components/jarvis/task-row";
import { NewTaskPanel } from "../_components/new-task-panel";
import { useDashboard } from "../context";

/** Tarefas dos próximos dias (a partir de amanhã), agrupadas por dia. */
function UpcomingPanel() {
  const { data } = useDashboard();
  const days = data.week
    .filter((d) => !d.isToday)
    .map((d, i) => ({ ...d, open: d.tasks.filter((t) => !t.done), label: i === 0 ? "Amanhã" : d.weekdayLong }))
    .filter((d) => d.open.length > 0);

  return (
    <HudPanel label="Próximos dias">
      {days.length === 0 ? (
        <p className="text-sm text-gray-500">Nada planejado para os próximos dias.</p>
      ) : (
        <div className="space-y-4">
          {days.map((d) => (
            <div key={d.date}>
              <h3 className="text-xs font-semibold text-gray-500 first-letter:uppercase">
                {d.label} · {d.dayOfMonth}/{d.date.split("-")[1]}
              </h3>
              <ul className="divide-y divide-hud-cyan/[0.07]">
                {d.open.map((t) => (
                  <TaskRow key={t.key} task={t} today={data.today} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </HudPanel>
  );
}

/** O que ainda não tem dia. */
function NoDatePanel() {
  const { data } = useDashboard();
  const { noDate } = data.tasks;

  return (
    <HudPanel label="Sem data" code={noDate.length > 0 ? String(noDate.length) : undefined}>
      {noDate.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma tarefa sem data.</p>
      ) : (
        <ul className="divide-y divide-hud-cyan/[0.07]">
          {noDate.map((t) => (
            <TaskRow key={t.key} task={t} today={data.today} />
          ))}
        </ul>
      )}
    </HudPanel>
  );
}

/** Todas as tarefas num lugar só: as cadastradas pela pessoa e as que vieram das reuniões. */
export function TasksView() {
  const { data } = useDashboard();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <PageHeader
        title="Tarefas"
        description="As que você cadastra e as que a IA encontrou nas suas reuniões."
        actions={
          <HudButton variant="primary" onClick={() => setCreating(true)} disabled={creating}>
            <PlusIcon /> Nova tarefa
          </HudButton>
        }
      />
      <div className="space-y-5">
        {creating && <NewTaskPanel today={data.today} onClose={() => setCreating(false)} />}
        <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <MissionsPanel />
            <UpcomingPanel />
          </div>
          <NoDatePanel />
        </div>
      </div>
    </>
  );
}
