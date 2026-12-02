"use client";

import { useTransition } from "react";
import Link from "next/link";
import { CheckIcon, VideoIcon } from "lucide-react";
import { toast } from "sonner";
import { reopenDayAction } from "@/actions/day";
import { Area } from "@/components/area";
import { Button, buttonClass } from "@/components/button";
import { useDashboard } from "@/features/dashboard/context";
import type { TaskActions } from "@/features/tasks/use-task-actions";
import { plural } from "@/lib/speech-text";
import type { PersonalTask } from "@/services/dashboard/types";
import { clockLabel, type DayPlan, durationLabel, reasonSentence } from "@/services/focus/plan";

interface Props {
  plan: DayPlan;
  /** Passa para a próxima da fila, sem mexer na tarefa. */
  onSkip: (key: string) => void;
  actions: TaskActions;
}

function Frame({ eyebrow, title, children }: { eyebrow: React.ReactNode; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section aria-label="Foco agora">
      <p className="text-[15px] text-ink-3">{eyebrow}</p>
      <h2 className="wide mt-1.5 max-w-3xl text-4xl leading-[1.08] text-balance sm:text-5xl">{title}</h2>
      {children}
    </section>
  );
}

const Text = ({ children }: { children: React.ReactNode }) => <p className="mt-4 max-w-prose text-[17px] leading-7">{children}</p>;

function Closed() {
  const { data } = useDashboard();
  const [pending, startTransition] = useTransition();
  const { done, moved, startWith } = data.closing!;
  const first = data.tasks.open.find((t) => t.key === startWith);
  const summary = [done > 0 && plural(done, "concluída", "concluídas"), moved > 0 && plural(moved, "remarcada", "remarcadas")].filter(Boolean).join(" e ");

  const reopen = () =>
    startTransition(async () => {
      try {
        await reopenDayAction();
      } catch {
        toast.error("Não foi possível reabrir o dia.");
      }
    });

  return (
    <Frame eyebrow={summary || "Até amanhã"} title="Dia fechado">
      <Text>{first ? `Para recomeçar: ${first.title}.` : "Bom descanso."}</Text>
      <Button className="mt-6" onClick={reopen} busy={pending} title="As datas continuam como estão">
        Reabrir o dia
      </Button>
    </Frame>
  );
}

function Nothing({ plan }: { plan: DayPlan }) {
  const { data } = useDashboard();
  const { next, now, late } = plan;
  if (next && next.start - now < 20) {
    return (
      <Frame eyebrow={`Em ${durationLabel(next.start - now)}`} title={next.title}>
        <Text>Pouco tempo para começar outra coisa.</Text>
      </Frame>
    );
  }
  if (late) return <Frame eyebrow="Por hoje" title="Chega"><Text>Nada do que sobrou vence hoje.</Text></Frame>;
  if (data.tasks.open.length === 0 && data.tasks.doneToday.length === 0) {
    return (
      <Frame eyebrow="Para começar" title="Crie a primeira tarefa">
        <Text>Pelo botão de mais, no alto, ou falando: “cria uma tarefa revisar o relatório para sexta”. O Jarvis diz por onde começar e encaixa as tarefas no dia.</Text>
        <Link href="/tarefas" className={buttonClass("primary", "mt-6")}>
          Abrir as tarefas
        </Link>
      </Frame>
    );
  }
  return (
    <Frame eyebrow="Agora" title={data.week[0].rest ? "Dia de descanso" : "Dia em dia"}>
      <Text>Nada pendente para hoje.</Text>
      <Link href="/tarefas" className={buttonClass("quiet", "mt-6")}>
        Ver a semana
      </Link>
    </Frame>
  );
}

/** Uma coisa de cada vez: o que fazer agora e por quê. */
export function Focus({ plan, onSkip, actions }: Props) {
  const { data } = useDashboard();
  const [pending, startTransition] = useTransition();
  const { focus, meeting, next, windowEnd } = plan;
  const task = focus?.task;

  const complete = (t: PersonalTask) => startTransition(async () => void (await actions.complete(t)));
  const postpone = (t: PersonalTask) => startTransition(async () => void (await actions.postpone(t, data.week[1].date, "amanhã")));

  if (meeting) {
    return (
      <Frame eyebrow={`Acontecendo até ${clockLabel(meeting.end)}`} title={meeting.title}>
        {task && <Text>Depois: {task.title}.</Text>}
        {meeting.meetLink && (
          <a href={meeting.meetLink} target="_blank" rel="noreferrer" className={buttonClass("primary", "mt-6")}>
            <VideoIcon /> Entrar no Meet
          </a>
        )}
      </Frame>
    );
  }
  if (data.closing) return <Closed />;
  if (!focus || !task) return <Nothing plan={plan} />;

  const queue = plan.candidates.filter((c) => c.task.key !== task.key);
  return (
    <Frame
      eyebrow={focus.optional ? "Para adiantar" : next ? `Agora, até ${clockLabel(windowEnd)}` : "Agora"}
      title={
        task.url ? (
          <a href={task.url} target="_blank" rel="noreferrer" title="Abrir no Notion" className="hover:underline hover:decoration-2 hover:underline-offset-8">
            {task.title}
          </a>
        ) : (
          task.title
        )
      }
    >
      <Text>{reasonSentence(focus.reasons)}</Text>
      <p className="mt-2 flex flex-wrap gap-x-5 text-[15px] text-ink-3">
        {task.area && <Area name={task.area} color={task.areaColor} />}
        <span>cerca de {durationLabel(focus.minutes)}</span>
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => complete(task)} busy={pending} icon={<CheckIcon />}>
          Concluir
        </Button>
        {queue.length > 0 && (
          <Button onClick={() => onSkip(task.key)} disabled={pending} title="Mostra outra tarefa, sem mexer nesta">
            Trocar
          </Button>
        )}
        {task.source === "local" && !focus.optional && (
          <Button onClick={() => postpone(task)} disabled={pending} title="Passa para amanhã">
            Adiar
          </Button>
        )}
        {queue[0] && <p className="ml-2 min-w-0 truncate text-sm text-ink-3">Depois, {queue[0].task.title}</p>}
      </div>
    </Frame>
  );
}
