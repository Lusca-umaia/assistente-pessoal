"use client";

import { useEffect } from "react";
import { XIcon } from "lucide-react";
import { IconButton } from "@/components/button";
import { Empty, Section } from "@/components/section";
import { useDashboard } from "@/context/dashboard-context";
import { Email } from "@/components/info/email";
import { Markets } from "@/components/info/markets";
import { News } from "@/components/info/news";
import { Weather } from "@/components/info/weather";
import { ProposalProvider } from "@/context/proposal-context";
import { ProposalPanel } from "@/components/tasks/proposal-panel";
import { TaskRow } from "@/components/tasks/task-row";
import type { Voice } from "@/hooks/use-voice";
import { useStored } from "@/hooks";
import type { DrawerId } from "@/lib/jarvis/commands";
import { NEWS_TOPICS } from "@/lib/news/topics";
import { ClosingInvite, ClosingPanel } from "./closing-panel";
import { DayRail } from "./day-rail";
import { Focus } from "./focus";
import { Header } from "./header";
import { Note } from "./note";
import type { Desk as DeskState } from "@/hooks/use-desk";
import type { PersonalTask } from "@/@types/dashboard";

function Drawer({ id, summaries }: { id: DrawerId; summaries: Record<string, string> }) {
  const { data } = useDashboard();
  switch (id) {
    case "clima":
      return <Weather />;
    case "mercado":
      return <Markets />;
    case "email":
      return <Email />;
    case "noticias":
      return <News topics={NEWS_TOPICS.filter((t) => data.news.some((n) => n.topic === t))} active={null} summaries={summaries} />;
  }
}

/** Quando a tarefa é: o dia (ou o prazo, se vier antes) e a hora marcada. Sem hora, depois das com hora; sem dia, no fim. */
const momentOf = (t: PersonalTask) => `${[t.date, t.dueDate].filter((d) => d !== null).sort()[0] ?? "9999-12-31"} ${t.time ?? "99:99"}`;

/** As tarefas do dia, da mais próxima à mais distante, menos a que já está no foco. */
function TodayTasks({ focusKey }: { focusKey: string | null }) {
  const { data } = useDashboard();
  const { overdue, today, doing } = data.tasks;
  // No mesmo momento, fica a ordem de importância que já veio.
  const all = [...overdue, ...today, ...doing].sort((a, b) => momentOf(a).localeCompare(momentOf(b)));
  const done = today.filter((t) => t.statusGroup === "done").length;
  const list = all.filter((t) => t.key !== focusKey);
  if (all.length === 0) return null;

  return (
    <Section title={focusKey ? "Também hoje" : "Hoje"} aside={done > 0 && `${done} de ${today.length} feitas`}>
      {list.length > 0 ? (
        <ul className="divide-y">
          {list.map((t) => (
            <TaskRow key={t.key} task={t} />
          ))}
        </ul>
      ) : (
        <Empty>Só isso.</Empty>
      )}
    </Section>
  );
}

interface Props {
  voice: Voice;
  desk: DeskState;
  summaries: Record<string, string>;
  onOpenClosing: () => void;
  onCloseClosing: () => void;
}

/** O que fazer agora, o resto do dia e o que mais interessa hoje. */
export function Desk({ voice, desk, summaries, onOpenClosing, onCloseClosing }: Props) {
  const { data } = useDashboard();
  const { plan, skip, drawer, setDrawer, actions, closing, proposal } = desk;
  const [dismissed, dismiss] = useStored("jarvis:sem-fechamento", "");

  const hasDay = data.tasks.today.length + data.tasks.overdue.length + data.tasks.doneToday.length > 0;
  const invite = plan !== null && plan.now >= data.workEnd && !plan.meeting && !data.closing && hasDay && dismissed !== data.today;
  const busy = closing.open || proposal.proposal !== null;

  useEffect(() => {
    if (!drawer && !busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || closing.saving || proposal.saving) return;
      if (proposal.proposal) proposal.close();
      else if (drawer) setDrawer(null);
      else onCloseClosing();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, closing.saving, drawer, onCloseClosing, proposal, setDrawer]);

  return (
    <ProposalProvider value={proposal}>
      <div className="space-y-12">
        <Header voice={voice} open={drawer} onToggle={(id) => setDrawer(drawer === id ? null : id)} onOpenClosing={onOpenClosing} onNewTask={proposal.openBlank} />

        {drawer && (
          <div id="gaveta" key={drawer} className="appear relative border-y py-8">
            <IconButton label="Fechar" onClick={() => setDrawer(null)} className="absolute top-3 right-0">
              <XIcon />
            </IconButton>
            <Drawer id={drawer} summaries={summaries} />
          </div>
        )}

        {proposal.proposal && <ProposalPanel state={proposal} onClose={proposal.close} />}
        {closing.open && <ClosingPanel closing={closing} actions={actions} onClose={onCloseClosing} />}

        {plan && !busy && (
          <div className="grid gap-x-20 gap-y-14 lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div data-flip="foco" className="min-w-0 space-y-14">
              <Focus plan={plan} onSkip={skip} actions={actions} />
              {invite && <ClosingInvite onOpen={onOpenClosing} onDismiss={() => dismiss(data.today)} />}
              <TodayTasks focusKey={plan.focus && !plan.focus.optional && !data.closing ? plan.focus.task.key : null} />
              <Note />
            </div>
            <div data-flip="agenda" className="min-w-0">
              <DayRail plan={plan} />
            </div>
          </div>
        )}
      </div>
    </ProposalProvider>
  );
}
