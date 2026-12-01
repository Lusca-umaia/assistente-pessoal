"use client";

import { useTransition } from "react";
import Link from "next/link";
import { CheckIcon, Loader2Icon, MoonIcon, XIcon } from "lucide-react";
import { durationLabel } from "@/services/focus/plan";
import { plural } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { useDashboard } from "@/features/dashboard/context";
import { AreaChip, HudButton, HudPanel } from "@/components/hud";
import type { Closing } from "./use-closing";
import type { TaskActions } from "@/features/tasks/use-task-actions";

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

function Done({ closing }: { closing: Closing }) {
  const { done } = closing;
  return (
    <HudPanel label="Feito hoje" code={String(done.length).padStart(2, "0")}>
      {done.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhuma tarefa marcada como concluída hoje.</p>
      ) : (
        <ul className="space-y-2">
          {done.map((t) => (
            <li key={t.key} className="flex items-start gap-2.5 text-sm text-gray-700">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-hud-cyan" aria-hidden />
              <span className="min-w-0 flex-1">{t.title}</span>
              {t.area && <AreaChip name={t.area} color={t.areaColor} />}
            </li>
          ))}
        </ul>
      )}
    </HudPanel>
  );
}

/** O que sobrou: concluir agora ou escolher o dia. */
function Pending({ closing, actions }: { closing: Closing; actions: TaskActions }) {
  const [pending, startTransition] = useTransition();
  const { items, moves, options, choose, saving } = closing;

  return (
    <HudPanel label="Ficou em aberto" code={String(items.length).padStart(2, "0")}>
      {items.length === 0 ? (
        <p className="text-sm text-gray-500">Nada ficou em aberto.</p>
      ) : (
        <ul className="divide-y divide-hud-cyan/[0.07]">
          {items.map(({ task, movable, suggestion, note }) => (
            <li key={task.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0 last:pb-0">
              <button
                type="button"
                disabled={pending || saving}
                onClick={() =>
                  startTransition(async () => {
                    await actions.complete(task);
                  })
                }
                aria-label={`Concluir "${task.title}"`}
                title="Concluir"
                className="size-4.5 shrink-0 rounded-[3px] border border-hud-cyan/40 outline-none hover:border-hud-cyan hover:bg-hud-cyan/10 focus-visible:ring-2 focus-visible:ring-hud-cyan/60 disabled:opacity-40"
              />
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-sm text-gray-800">{task.title}</p>
                {note && <p className={cn("mt-0.5 text-xs", movable ? "text-hud-gold" : "text-gray-500")}>{note}</p>}
              </div>
              {movable ? (
                <select
                  value={moves[task.key] ?? ""}
                  disabled={saving}
                  onChange={(e) => choose(task.key, e.target.value || null)}
                  aria-label={`Dia de "${task.title}"`}
                  className={cn(
                    "h-9 rounded-sm border bg-black px-2 text-sm outline-none focus:border-hud-cyan/60",
                    moves[task.key] ? "border-hud-cyan/40 text-hud-cyan" : "border-hud-cyan/15 text-gray-600",
                  )}
                >
                  <option value="">Deixar como está</option>
                  {options.map((o) => (
                    <option key={o.date} value={o.date}>
                      {capital(o.label)}
                      {o.date === suggestion?.date && " (sugestão)"}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs text-gray-500">Continua em aberto</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </HudPanel>
  );
}

function Next({ closing }: { closing: Closing }) {
  const { next, startWith, setStartWith, withoutAgenda, loading } = closing;
  const summary = [
    next.taskMinutes > 0 && `${durationLabel(next.taskMinutes)} de tarefas`,
    next.eventMinutes > 0 && `${durationLabel(next.eventMinutes)} de compromissos`,
  ].filter(Boolean);

  return (
    <HudPanel label={capital(next.label)} bodyClassName="space-y-4">
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-gray-500" role="status">
          <Loader2Icon className="size-4 animate-spin" /> Consultando a agenda
        </p>
      ) : withoutAgenda ? (
        <p className="text-sm text-gray-500">
          Sem os compromissos: a Google Agenda não respondeu ou está desconectada.{" "}
          <Link href="/integracoes" className="text-gray-700 underline underline-offset-2 hover:text-hud-cyan">
            Ver em Integrações
          </Link>
        </p>
      ) : next.events.length === 0 ? (
        <p className="text-sm text-gray-500">Nenhum compromisso marcado.</p>
      ) : (
        <ol className="space-y-1.5">
          {next.events.map((e, i) => (
            <li key={`${e.time}-${i}`} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 text-sm">
              <span className="text-gray-500 tabular-nums">{e.time ?? "Dia todo"}</span>
              <span className="text-gray-800">{e.title}</span>
            </li>
          ))}
        </ol>
      )}

      {next.tasks.length > 0 ? (
        <fieldset>
          <legend className="mb-1 text-sm text-gray-600">Começar por</legend>
          {next.tasks.map(({ task, minutes }) => (
            <label key={task.key} className="flex cursor-pointer items-center gap-3 py-1.5 text-sm">
              <input
                type="radio"
                name="comecar"
                checked={startWith === task.key}
                onChange={() => setStartWith(task.key)}
                className="size-4 shrink-0 accent-hud-cyan"
              />
              <span className={cn("min-w-0 flex-1", startWith === task.key ? "text-gray-900" : "text-gray-600")}>{task.title}</span>
              <span className="shrink-0 text-xs text-gray-500 tabular-nums">{durationLabel(minutes)}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm text-gray-500">Nenhuma tarefa marcada.</p>
      )}

      {summary.length > 0 && (
        <p className={cn("text-sm", next.heavy ? "text-hud-gold" : "text-gray-500")}>
          Cerca de {summary.join(" e ")}.{next.heavy && " É bastante: talvez valha espalhar mais."}
        </p>
      )}
    </HudPanel>
  );
}

/** Fechamento do dia: confere o que foi feito, remarca o que sobrou e prepara o próximo. */
export function ClosingPanel({ closing, actions, onClose }: { closing: Closing; actions: TaskActions; onClose: () => void }) {
  const [, startTransition] = useTransition();
  const { saving, loading, moves, confirm } = closing;
  const moving = Object.values(moves).filter(Boolean).length;

  return (
    <section aria-label="Fechamento do dia" className="jarvis-enter space-y-5">
      <div className="flex items-center gap-3">
        <h2 className="font-display text-2xl font-semibold text-gray-900 sm:text-3xl">Fechar o dia</h2>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="ml-auto flex size-9 items-center justify-center rounded-sm text-gray-600 outline-none hover:text-hud-cyan focus-visible:ring-2 focus-visible:ring-hud-cyan/60 disabled:opacity-40"
          aria-label="Voltar para a mesa"
          title="Voltar para a mesa (Esc)"
        >
          <XIcon className="size-4.5" />
        </button>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Pending closing={closing} actions={actions} />
          <Done closing={closing} />
        </div>
        <Next closing={closing} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <HudButton
          variant="primary"
          disabled={saving || loading}
          onClick={() =>
            startTransition(async () => {
              await confirm();
            })
          }
        >
          {saving ? <Loader2Icon className="animate-spin" /> : <MoonIcon />}
          {moving > 0 ? `Mudar ${moving} e fechar` : "Fechar o dia"}
        </HudButton>
        <p className="text-sm text-gray-500">
          {moving > 0 ? `${plural(moving, "tarefa muda", "tarefas mudam")} de data no Notion. Dá para desfazer.` : "Nenhuma tarefa muda de data."}
        </p>
      </div>
    </section>
  );
}

/** Convite discreto, depois do fim do expediente. */
export function ClosingInvite({ onOpen, onDismiss }: { onOpen: () => void; onDismiss: () => void }) {
  const { data } = useDashboard();
  const done = data.tasks.doneToday.length;
  const open = data.tasks.overdue.length + data.tasks.today.filter((t) => t.statusGroup !== "done").length;

  return (
    <aside aria-label="Convite para fechar o dia" className="jarvis-fade flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-hud-cyan/15 px-4 py-3">
      <MoonIcon className="size-4 shrink-0 text-hud-cyan" aria-hidden />
      <p className="min-w-0 flex-1 basis-56 text-sm text-gray-700">
        O expediente acabou: {plural(done, "concluída", "concluídas")} e {open} em aberto.
      </p>
      <HudButton variant="primary" onClick={onOpen}>
        Fechar o dia
      </HudButton>
      <HudButton onClick={onDismiss}>Hoje não</HudButton>
    </aside>
  );
}
