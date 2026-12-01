"use client";

import { useTransition } from "react";
import Link from "next/link";
import { XIcon } from "lucide-react";
import { Area } from "@/components/area";
import { Button, IconButton } from "@/components/button";
import { CheckButton } from "@/components/check-button";
import { Select } from "@/components/form";
import { Empty, Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import type { TaskActions } from "@/features/tasks/use-task-actions";
import { plural } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { durationLabel } from "@/services/focus/plan";
import type { Closing } from "./use-closing";

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** O que sobrou: concluir agora ou escolher o dia. */
function Pending({ closing, actions }: { closing: Closing; actions: TaskActions }) {
  const [pending, startTransition] = useTransition();
  const { items, moves, options, choose, saving } = closing;

  return (
    <Section title="Ficou em aberto">
      {items.length === 0 ? (
        <Empty>Nada.</Empty>
      ) : (
        <ul className="divide-y">
          {items.map(({ task, movable, suggestion, note }) => (
            <li key={task.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <CheckButton
                done={false}
                title={task.title}
                disabled={pending || saving}
                onClick={() => startTransition(async () => void (await actions.complete(task)))}
              />
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-[15px] text-ink">{task.title}</p>
                {note && <p className={cn("text-sm", movable ? "text-due" : "text-ink-3")}>{note}</p>}
              </div>
              {movable && (
                <Select
                  value={moves[task.key] ?? ""}
                  disabled={saving}
                  onChange={(e) => choose(task.key, e.target.value || null)}
                  aria-label={`Dia de "${task.title}"`}
                  className="w-auto"
                >
                  <option value="">Deixar como está</option>
                  {options.map((o) => (
                    <option key={o.date} value={o.date}>
                      {capital(o.label)}
                      {o.date === suggestion?.date && " (sugestão)"}
                    </option>
                  ))}
                </Select>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Done({ closing }: { closing: Closing }) {
  return (
    <Section title="Feito hoje">
      {closing.done.length === 0 ? (
        <Empty>Nenhuma tarefa marcada como concluída.</Empty>
      ) : (
        <ul className="divide-y">
          {closing.done.map((t) => (
            <li key={t.key} className="flex flex-wrap justify-between gap-x-6 py-2.5 text-[15px]">
              <span className="text-ink">{t.title}</span>
              {t.area && (
                <span className="text-sm text-ink-3">
                  <Area name={t.area} color={t.areaColor} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Next({ closing }: { closing: Closing }) {
  const { next, startWith, setStartWith, withoutAgenda, loading } = closing;
  const load = [
    next.taskMinutes > 0 && `${durationLabel(next.taskMinutes)} de tarefas`,
    next.eventMinutes > 0 && `${durationLabel(next.eventMinutes)} de compromissos`,
  ].filter(Boolean);

  return (
    <Section title={capital(next.label)}>
      {loading ? (
        <p role="status" className="py-2 text-[15px] text-ink-3">Consultando a agenda…</p>
      ) : withoutAgenda ? (
        <Empty>
          A Google Agenda não respondeu ou está desconectada.{" "}
          <Link href="/ajustes" className="underline underline-offset-4 hover:text-ink">
            Ver em Ajustes
          </Link>
        </Empty>
      ) : next.events.length === 0 ? (
        <Empty>Nenhum compromisso marcado.</Empty>
      ) : (
        <ol className="mb-8 divide-y">
          {next.events.map((e, i) => (
            <li key={`${e.time}-${i}`} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3 py-2.5 text-[15px]">
              <span className="narrow text-ink-3">{e.time ?? "o dia todo"}</span>
              <span className="text-ink">{e.title}</span>
            </li>
          ))}
        </ol>
      )}

      {next.tasks.length > 0 ? (
        <fieldset>
          <legend className="mb-1 text-sm text-ink-3">Começar por</legend>
          {next.tasks.map(({ task, minutes }) => (
            <label key={task.key} className="flex items-center gap-3 py-2 text-[15px]">
              <input type="radio" name="comecar" checked={startWith === task.key} onChange={() => setStartWith(task.key)} className="size-4 shrink-0 accent-arc" />
              <span className={cn("min-w-0 flex-1", startWith === task.key ? "text-ink" : "text-ink-2")}>{task.title}</span>
              <span className="narrow text-sm text-ink-3">{durationLabel(minutes)}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <Empty>Nenhuma tarefa marcada.</Empty>
      )}
      {load.length > 0 && (
        <p className={cn("mt-3 text-sm", next.heavy ? "text-due" : "text-ink-3")}>
          Cerca de {load.join(" e ")}.{next.heavy && " É bastante: talvez valha espalhar mais."}
        </p>
      )}
    </Section>
  );
}

/** Fechamento do dia: confere o que foi feito, remarca o que sobrou e prepara o próximo. */
export function ClosingPanel({ closing, actions, onClose }: { closing: Closing; actions: TaskActions; onClose: () => void }) {
  const [, startTransition] = useTransition();
  const { saving, loading, moves, confirm } = closing;
  const moving = Object.values(moves).filter(Boolean).length;

  return (
    <section aria-label="Fechamento do dia" className="appear">
      <div className="mb-8 flex items-center">
        <h2 className="wide text-4xl">Fechar o dia</h2>
        <IconButton label="Voltar" onClick={onClose} disabled={saving} className="ml-auto">
          <XIcon />
        </IconButton>
      </div>
      <div className="grid gap-x-20 gap-y-12 lg:grid-cols-2">
        <div className="min-w-0 space-y-12">
          <Pending closing={closing} actions={actions} />
          <Done closing={closing} />
        </div>
        <Next closing={closing} />
      </div>
      <div className="mt-10 flex flex-wrap items-center gap-4">
        <Button variant="primary" busy={saving} disabled={loading} onClick={() => startTransition(async () => void (await confirm()))}>
          {moving > 0 ? `Mudar ${moving} e fechar` : "Fechar o dia"}
        </Button>
        <p className="text-sm text-ink-3">
          {moving > 0 ? `${plural(moving, "tarefa muda", "tarefas mudam")} de data no Notion. Dá para desfazer.` : "Nenhuma tarefa muda de data."}
        </p>
      </div>
    </section>
  );
}

/** Convite depois do fim do expediente. */
export function ClosingInvite({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  const { data } = useDashboard();
  const done = data.tasks.doneToday.length;
  const open = data.tasks.overdue.length + data.tasks.today.filter((t) => t.statusGroup !== "done").length;

  return (
    <aside aria-label="Convite para fechar o dia" className="flex flex-wrap items-center gap-x-5 gap-y-3 border-y py-4">
      <p className="min-w-0 flex-1 basis-60 text-[15px]">
        O expediente acabou, com {plural(done, "tarefa feita", "tarefas feitas")} e {open} em aberto.
      </p>
      <Button onClick={onOpen}>Fechar o dia</Button>
      <button type="button" onClick={onDismiss} className="text-sm text-ink-3 underline underline-offset-4 hover:text-ink">
        Hoje não
      </button>
    </aside>
  );
}
