"use client";

import { useState, useTransition } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { AreaDot } from "@/components/area";
import { Button, IconButton } from "@/components/button";
import { Field, inputClass, Select } from "@/components/form";
import { useDashboard } from "@/features/dashboard/context";
import { plural } from "@/lib/speech-text";
import { cn } from "@/lib/utils";
import { dateLabel } from "@/services/tasks/dates";
import { type CreateItem, MAX_TITLE, type MoveItem, problemOf, type TaskFields } from "@/services/tasks/proposal";
import { AreaManager } from "./area-manager";
import type { ProposalState } from "./use-proposal";

function Pick({ label, value, options, onChange, disabled, empty = "—" }: {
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
      <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} disabled={disabled}>
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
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
      <input type="date" value={value ?? ""} min={min} onChange={(e) => onChange(e.target.value || null)} disabled={disabled} className={inputClass} />
    </Field>
  );
}

/** Tarefa nova, com os campos que a base usa. */
function CreateRow({ item, state, alone }: { item: CreateItem; state: ProposalState; alone: boolean }) {
  const { data } = useDashboard();
  const { saving, patch, remove, showProblems } = state;
  const options = data.taskOptions;
  const { fields } = item;
  const set = (change: Partial<TaskFields>) => patch(item.id, change);
  const problem = showProblems ? problemOf(item, options) : null;
  const [editingAreas, setEditingAreas] = useState(false);

  return (
    <li className="space-y-4 py-5 first:pt-0">
      <div className="flex items-center gap-3">
        {fields.area && <AreaDot color={options?.areas.find((a) => a.name === fields.area)?.color} />}
        <input
          value={fields.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="O que precisa ser feito"
          aria-label="Nome da tarefa"
          maxLength={MAX_TITLE}
          disabled={saving}
          autoFocus={fields.title === ""}
          className="wide min-w-0 flex-1 border-b bg-transparent pb-2 text-2xl placeholder:text-ink-3 focus:border-arc focus:outline-none"
        />
        {!alone && (
          <IconButton label={`Tirar "${fields.title || "tarefa nova"}"`} onClick={() => remove(item.id)} disabled={saving}>
            <XIcon />
          </IconButton>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        <Pick label="Área" value={fields.area} options={options?.areas.map((a) => a.name) ?? []} onChange={(area) => set({ area })} disabled={saving} empty="Escolha" />
        <DateField label="Quando" value={fields.when} min={data.today} onChange={(when) => set({ when })} disabled={saving} />
        <DateField label="Prazo" value={fields.due} min={data.today} onChange={(due) => set({ due })} disabled={saving} />
        <Pick label="Prioridade" value={fields.priority} options={options?.priorities ?? []} onChange={(priority) => set({ priority })} disabled={saving} />
        <Pick label="Esforço" value={fields.effort} options={options?.efforts ?? []} onChange={(effort) => set({ effort })} disabled={saving} />
        <Pick label="Recorrência" value={fields.recurrence} options={options?.recurrences ?? []} onChange={(recurrence) => set({ recurrence })} disabled={saving} />
      </div>
      {editingAreas ? (
        <AreaManager
          onCreated={(area) => {
            set({ area });
            setEditingAreas(false);
          }}
          onRemoved={state.dropArea}
          onClose={() => setEditingAreas(false)}
        />
      ) : (
        <button type="button" onClick={() => setEditingAreas(true)} disabled={saving} className="text-sm text-ink-3 underline underline-offset-4 hover:text-ink">
          Criar ou apagar áreas
        </button>
      )}
      {(problem || item.note) && <p className={cn("text-sm", problem ? "text-late" : "text-due")}>{problem ?? item.note}</p>}
    </li>
  );
}

/** Mudança de dia de uma tarefa que já existe. */
function MoveRow({ item, state }: { item: MoveItem; state: ProposalState }) {
  const { data } = useDashboard();
  const { saving, setDay, remove } = state;
  const late = item.to !== null && item.due !== null && item.due >= data.today && item.to > item.due;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-[15px] text-ink">{item.title}</p>
        <p className={cn("text-sm", late ? "text-late" : "text-ink-3")}>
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
        className={cn(inputClass, "w-40")}
      />
      <IconButton label={`Não mudar "${item.title}"`} onClick={() => remove(item.id)} disabled={saving}>
        <XIcon />
      </IconButton>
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
  const label =
    moving.length === 0
      ? `Criar ${plural(creating.length, "tarefa", "tarefas")}`
      : creating.length === 0
        ? `Remarcar ${plural(moving.length, "tarefa", "tarefas")}`
        : `Criar ${creating.length} e remarcar ${moving.length}`;
  const title = moving.length === 0 ? "Nova tarefa" : creating.length === 0 ? "Remarcar" : "Mudanças";

  return (
    <section aria-label="Proposta de tarefas" className="appear">
      <div className="mb-6 flex items-center">
        <h2 className="wide text-2xl">{title}</h2>
        <IconButton label="Cancelar proposta" onClick={onClose} disabled={saving} className="ml-auto">
          <XIcon />
        </IconButton>
      </div>

      <div className="space-y-10">
        {creating.length > 0 && (
          <ul className="divide-y">
            {creating.map((item) => (
              <CreateRow key={item.id} item={item} state={state} alone={proposal.items.length === 1} />
            ))}
          </ul>
        )}
        {moving.length > 0 && (
          <ul aria-label="Remarcar" className="divide-y">
            {moving.map((item) => (
              <MoveRow key={item.id} item={item} state={state} />
            ))}
          </ul>
        )}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button variant="primary" busy={saving} onClick={() => startTransition(async () => void (await confirm()))}>
          {label}
        </Button>
        <Button onClick={addBlank} disabled={saving} icon={<PlusIcon />}>
          Outra tarefa
        </Button>
        <p className="text-sm text-ink-3">Grava na sua base do Notion. Dá para desfazer.</p>
      </div>
    </section>
  );
}
