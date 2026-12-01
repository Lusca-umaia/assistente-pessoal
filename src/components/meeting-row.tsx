"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleDashedIcon,
  ClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  Loader2Icon,
  RotateCcwIcon,
  SearchIcon,
  SparklesIcon,
} from "lucide-react";
import { TaskItem } from "@/components/task-item";
import { Button } from "@/components/ui/button";
import type { MeetingStatus, MeetingView } from "@/lib/meetings";
import { cn } from "@/lib/utils";

/** Ícone, cor e explicação de cada estado: o que aconteceu e o que falta. */
const STATUS: Record<MeetingStatus, { icon: typeof ClockIcon; color: string; label: string }> = {
  agendada: { icon: ClockIcon, color: "text-gray-500", label: "Ainda vai acontecer" },
  "sem-transcricao": { icon: CircleDashedIcon, color: "text-gray-500", label: "Transcrição ainda não encontrada no Drive" },
  "sem-resumo": { icon: FileTextIcon, color: "text-hud-gold", label: "Transcrição encontrada, falta o resumo" },
  resumida: { icon: CheckCircle2Icon, color: "text-hud-green", label: "Resumo pronto" },
};

function Section({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="text-xs font-semibold text-gray-500">{title}</h4>
      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-gray-700 marker:text-gray-400">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

interface Props {
  meeting: MeetingView;
  /** Esta reunião está sendo processada. */
  working: boolean;
  /** Outra reunião está sendo processada (uma por vez). */
  busy: boolean;
  onSummarize: (redo?: boolean) => void;
  defaultOpen?: boolean;
}

/**
 * Uma reunião numa linha: o estado dela, o próximo passo num botão e,
 * quando há resumo, o resumo aberto ali mesmo.
 */
export function MeetingRow({ meeting, working, busy, onSummarize, defaultOpen = false }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const { icon: Icon, color, label } = STATUS[meeting.status];
  const myTasks = meeting.tasks.filter((t) => !t.done).length;

  const action = (() => {
    if (working) {
      return (
        <Button size="sm" disabled>
          <Loader2Icon className="animate-spin" />
          {meeting.status === "sem-transcricao" ? "Procurando…" : "Gerando resumo…"}
        </Button>
      );
    }
    switch (meeting.status) {
      case "sem-transcricao":
        return (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onSummarize()}>
            <SearchIcon /> Buscar transcrição
          </Button>
        );
      case "sem-resumo":
        return (
          <Button size="sm" disabled={busy} onClick={() => onSummarize()}>
            <SparklesIcon /> Gerar resumo
          </Button>
        );
      case "resumida":
        return (
          <Button size="sm" variant="ghost" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            {open ? "Fechar" : "Ver resumo"}
            <ChevronDownIcon className={cn("transition-transform", open && "rotate-180")} />
          </Button>
        );
      default:
        return null;
    }
  })();

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      {/* No celular o botão desce para baixo do texto, para não espremer o título. */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <Icon className={cn("mt-0.5 size-5 shrink-0", color)} aria-hidden />
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-sm font-medium text-gray-500 tabular-nums">{meeting.time}</span>
            <span className="font-semibold text-gray-900">{meeting.title}</span>
          </div>
          <p className="mt-0.5 text-sm text-gray-500">
            {meeting.status === "resumida" && !open
              ? meeting.summary
              : working
                ? meeting.status === "sem-transcricao"
                  ? "Procurando a transcrição no Drive e, se achar, gerando o resumo. Pode levar alguns minutos."
                  : "A IA está lendo a transcrição. Pode levar alguns minutos."
                : label}
          </p>
          {meeting.status === "resumida" && !open && myTasks > 0 && (
            <p className="mt-1 text-xs font-medium text-hud-cyan">
              {myTasks === 1 ? "1 tarefa sua" : `${myTasks} tarefas suas`}
            </p>
          )}
        </div>
        {action && <div className="shrink-0 max-sm:basis-full max-sm:pl-8">{action}</div>}
      </div>

      {open && meeting.status === "resumida" && (
        <div className="mt-4 space-y-4 rounded-lg border bg-gray-100/40 p-4 sm:ml-8">
          <p className="text-sm leading-6 text-gray-800">{meeting.summary}</p>

          {meeting.tasks.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-hud-cyan">Suas tarefas</h4>
              <ul>
                {meeting.tasks.map((task) => (
                  <TaskItem key={task.id} task={task} />
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Section title="Decisões" items={meeting.decisions} />
            <Section title="Pendências" items={meeting.pendingItems} />
          </div>
          <Section title="Assuntos" items={meeting.topics} />

          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button asChild size="sm" variant="ghost">
              <Link href={`/reunioes/${meeting.id}`}>
                <FileTextIcon /> Ler a transcrição
              </Link>
            </Button>
            {meeting.transcripts[0]?.webLink && (
              <Button asChild size="sm" variant="ghost">
                <a href={meeting.transcripts[0].webLink} target="_blank" rel="noreferrer">
                  <ExternalLinkIcon /> Abrir no Drive
                </a>
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-gray-500"
              disabled={busy}
              onClick={() => onSummarize(true)}
              title="A IA lê a transcrição de novo. As tarefas desta reunião são recriadas, inclusive as que você excluiu."
            >
              <RotateCcwIcon /> Refazer resumo
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
