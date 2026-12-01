"use client";

import { useTransition } from "react";
import { CalendarPlusIcon, CheckIcon, Loader2Icon, PlusIcon, XIcon } from "lucide-react";
import { plural } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { dateLabel } from "@/services/tasks/dates";
import { type CreateItem, MAX_TITLE, type MoveItem, problemOf, type TaskFields } from "@/services/tasks/proposal";
import { useDashboard } from "@/features/dashboard/context";
import { areaColor, HudButton, HudPanel } from "@/components/hud";
import type { ProposalState } from "./use-proposal";

const fieldClass =
  "h-9 w-full rounded-sm border border-hud-cyan/15 bg-black px-2 text-sm text-gray-800 outline-none [color-scheme:dark] focus:border-hud-cyan/60 disabled:opacity-50";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="min-w-0 space-y-1">
      <span className="block text-xs text-gray-500">{label}</span>
      {children}
    </label>
  );
}

function Choice({ label, value, options, onChange, disabled, empty = "—" }: {
  label: string;
  value: string | null;
  options: string[];
  onChange: (value: string | null) => void;
  disabled: boolean;
  empty?: string;
}) {
  if (options.length === 0) return null;
  return (
    <Field label={label}>
      <select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} disabled={disabled} className={fieldClass}>
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </Field>
  );
}

function DateField({ label, value, min, onChange, disabled }: {
  label: string;
  value: string | null;
  min: string;
  onChange: (value: string | null) => void;
  disabled: boolean;
}) {
  return (
    <Field label={label}>
      <input type="date" value={value ?? ""} min={min} onChange={(e) => onChange(e.target.value || null)} disabled={disabled} className={fieldClass} />
    </Field>
  );
}

const removeClass =
  "flex size-9 shrink-0 items-center justify-center rounded-sm text-gray-500 outline-none hover:text-hud-red focus-visible:ring-2 focus-visible:ring-hud-cyan/60 disabled:opacity-40";

/** Tarefa nova, com os campos que a base usa. */
function CreateRow({ item, state }: { item: CreateItem; state: ProposalState }) {
  const { data } = useDashboard();
  const { saving, patch, remove, showProblems } = state;
  const options = data.taskOptions;
  const { fields } = item;
  const set = (change: Partial<TaskFields>) => patch(item.id, change);
  const problem = showProblems ? problemOf(item, options) : null;
  const color = areaColor(options?.areas.find((a) => a.name === fields.area)?.color);

  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2">
        <span className="size-2 shrink-0 rounded-full" style={{ background: fields.area ? color : "transparent", boxShadow: fields.area ? undefined : "inset 0 0 0 1px #555" }} aria-hidden />
        <input
          value={fields.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="O que precisa ser feito"
          aria-label="Nome da tarefa"
          maxLength={MAX_TITLE}
          disabled={saving}
          autoFocus={fields.title === ""}
          className="h-10 min-w-0 flex-1 rounded-sm border border-hud-cyan/15 bg-black px-3 text-[15px] text-gray-900 outline-none placeholder:text-gray-400 focus:border-hud-cyan/60"
        />
        <button type="button" onClick={() => remove(item.id)} disabled={saving} className={removeClass} aria-label={`Tirar "${fields.title || "tarefa nova"}"`} title="Tirar">
          <XIcon className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Choice label="Área" value={fields.area} options={options?.areas.map((a) => a.name) ?? []} onChange={(area) => set({ area })} disabled={saving} empty="Escolha" />
        <DateField label="Quando" value={fields.when} min={data.today} onChange={(when) => set({ when })} disabled={saving} />
        <DateField label="Prazo" value={fields.due} min={data.today} onChange={(due) => set({ due })} disabled={saving} />
        <Choice label="Prioridade" value={fields.priority} options={options?.priorities ?? []} onChange={(priority) => set({ priority })} disabled={saving} />
        <Choice label="Esforço" value={fields.effort} options={options?.efforts ?? []} onChange={(effort) => set({ effort })} disabled={saving} />
        <Choice label="Recorrência" value={fields.recurrence} options={options?.recurrences ?? []} onChange={(recurrence) => set({ recurrence })} disabled={saving} />
      </div>
      {(problem || item.note) && <p className={cn("text-sm", problem ? "text-hud-red" : "text-hud-gold")}>{problem ?? item.note}</p>}
    </li>
  );
}

/** Mudança de dia de uma tarefa que já existe. */
function MoveRow({ item, state }: { item: MoveItem; state: ProposalState }) {
  const { data } = useDashboard();
  const { saving, setDay, remove } = state;
  const late = item.to !== null && item.due !== null && item.due >= data.today && item.to > item.due;

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-[15px] text-gray-900">{item.title}</p>
        <p className={cn("mt-0.5 text-xs", late ? "text-hud-red" : "text-gray-500")}>
          {item.from ? `Estava para ${dateLabel(item.from, data.today)}.` : "Sem dia marcado."}{" "}
          {late ? `O prazo vence antes, em ${dateLabel(item.due!, data.today)}.` : item.note}
        </p>
      </div>
      <input
        type="date"
        value={item.to ?? ""}
        min={data.today}
        onChange={(e) => setDay(item.id, e.target.value || null)}
        disabled={saving}
        aria-label={`Novo dia de "${item.title}"`}
        className={cn(fieldClass, "w-40")}
      />
      <button type="button" onClick={() => remove(item.id)} disabled={saving} className={removeClass} aria-label={`Não mudar "${item.title}"`} title="Não mudar">
        <XIcon className="size-4" />
      </button>
    </li>
  );
}

/** O que o Jarvis propõe gravar no Notion: dá para corrigir antes de confirmar. */
export function ProposalPanel({ state, onClose }: { state: ProposalState; onClose: () => void }) {
  const [, startTransition] = useTransition();
  const { proposal, saving, confirm, addBlank } = state;
  if (!proposal) return null;

  const creating = proposal.items.filter((i): i is CreateItem => i.kind === "create");
  const moving = proposal.items.filter((i): i is MoveItem => i.kind === "move");
  const label = [creating.length > 0 && `Criar ${creating.length}`, moving.length > 0 && `${creating.length > 0 ? "remarcar" : "Remarcar"} ${moving.length}`].filter(Boolean).join(" e ");

  return (
    <section aria-label="Proposta de tarefas" className="jarvis-enter space-y-5">
      <div className="flex items-center gap-3">
        <h2 className="font-display text-2xl font-semibold text-gray-900">{moving.length > 0 && creating.length === 0 ? "Remarcar tarefas" : "Nova tarefa"}</h2>
        <button type="button" onClick={onClose} disabled={saving} className={cn(removeClass, "ml-auto")} aria-label="Cancelar proposta" title="Cancelar (Esc)">
          <XIcon className="size-4.5" />
        </button>
      </div>

      {creating.length > 0 && (
        <HudPanel label="Criar" code={String(creating.length).padStart(2, "0")}>
          <ul className="divide-y divide-hud-cyan/[0.07]">
            {creating.map((item) => (
              <CreateRow key={item.id} item={item} state={state} />
            ))}
          </ul>
        </HudPanel>
      )}
      {moving.length > 0 && (
        <HudPanel label="Remarcar" code={String(moving.length).padStart(2, "0")}>
          <ul className="divide-y divide-hud-cyan/[0.07]">
            {moving.map((item) => (
              <MoveRow key={item.id} item={item} state={state} />
            ))}
          </ul>
        </HudPanel>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <HudButton
          variant="primary"
          disabled={saving || proposal.items.length === 0}
          onClick={() =>
            startTransition(async () => {
              await confirm();
            })
          }
        >
          {saving ? <Loader2Icon className="animate-spin" /> : <CheckIcon />} {label}
        </HudButton>
        <HudButton onClick={addBlank} disabled={saving}>
          <PlusIcon /> Outra
        </HudButton>
        <p className="text-sm text-gray-500">
          Vai para a Central de Tarefas. {creating.length + moving.length > 0 && `${plural(creating.length + moving.length, "mudança", "mudanças")}, e dá para desfazer.`}
        </p>
      </div>
    </section>
  );
}

/** Botões para começar: tarefa nova e organização da semana. */
export function TaskTools({ state }: { state: ProposalState }) {
  const { data } = useDashboard();
  if (!data.taskOptions) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <HudButton variant="primary" onClick={state.openBlank}>
        <PlusIcon /> Nova tarefa
      </HudButton>
      <HudButton onClick={() => void state.openArrange("week")} disabled={state.arranging}>
        {state.arranging ? <Loader2Icon className="animate-spin" /> : <CalendarPlusIcon />} Organizar a semana
      </HudButton>
    </div>
  );
}
