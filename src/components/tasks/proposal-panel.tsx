"use client";

import { useState, useTransition } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { AreaDot } from "@/components/area";
import { Button, IconButton } from "@/components/button";
import { inputClass } from "@/components/form";
import { Select } from "@/components/select";
import { useDashboard } from "@/context/dashboard-context";
import { plural } from "@/utils/speech-text";
import { cn } from "@/utils/cn";
import { dateLabel } from "@/lib/tasks/dates";
import { type CreateItem, MAX_TITLE, type MoveItem, type TaskFields } from "@/lib/tasks/proposal";
import { problemOf } from "@/utils/validations/task-schema";
import { AreaManager } from "./area-manager";
import type { ProposalState } from "@/hooks/use-proposal";

/** Campo da ficha: rótulo, valor editável no lugar e, se veio deduzido, a marca. */
function Fact({ label, guessed, children }: { label: string; guessed: boolean; children: React.ReactNode }) {
  return (
    <div className="min-w-0 border-l border-line pl-3">
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className="mt-0.5">
        {children}
        {guessed && <span className="block text-xs text-arc">deduzido</span>}
      </dd>
    </div>
  );
}

const factInput =
  "h-8 w-full min-w-0 cursor-pointer appearance-none rounded-sm bg-transparent text-[15px] text-ink [color-scheme:dark] hover:text-arc focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-arc disabled:opacity-50";

function PickFact({ label, value, options, onChange, disabled, guessed, empty = "—", missing = false }: {
  label: string;
  value: string | null;
  options: string[];
  onChange: (value: string | null) => void;
  disabled: boolean;
  guessed: boolean;
  empty?: string;
  missing?: boolean;
}) {
  if (options.length === 0) return null;
  return (
    <Fact label={label} guessed={guessed}>
      <Select
        variant="bare"
        value={value ?? ""}
        onChange={(v) => onChange(v || null)}
        disabled={disabled}
        aria-label={label}
        aria-invalid={missing}
        className={cn("text-[15px]", !value && "text-ink-3", missing && "text-late")}
        options={[{ value: "", label: empty }, ...options.map((o) => ({ value: o, label: o }))]}
      />
    </Fact>
  );
}

function DateFact({ label, value, min, onChange, disabled, guessed }: {
  label: string;
  value: string | null;
  min: string;
  onChange: (value: string | null) => void;
  disabled: boolean;
  guessed: boolean;
}) {
  return (
    <Fact label={label} guessed={guessed}>
      <input
        type="date"
        value={value ?? ""}
        min={min}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={disabled}
        aria-label={label}
        className={cn(factInput, !value && "text-ink-3")}
      />
    </Fact>
  );
}

/** Tarefa nova como uma ficha: o que o Jarvis entendeu, com o que ele deduziu marcado. */
function CreateRow({ item, state, alone, pending }: { item: CreateItem; state: ProposalState; alone: boolean; pending: boolean }) {
  const { data } = useDashboard();
  const { saving, patch, remove, showProblems } = state;
  const options = data.taskOptions;
  const { fields } = item;
  const set = (change: Partial<TaskFields>) => patch(item.id, change);
  const problem = showProblems ? problemOf(item, options) : null;
  const [editingAreas, setEditingAreas] = useState(false);
  const guessed = (field: CreateItem["guessed"][number]) => item.guessed.includes(field);

  return (
    <li className="space-y-5 py-6 first:pt-0">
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
          className="wide min-w-0 flex-1 border-b border-transparent bg-transparent pb-2 text-2xl placeholder:text-ink-3 hover:border-line focus:border-arc focus:outline-none"
        />
        {!alone && (
          <IconButton label={`Tirar "${fields.title || "tarefa nova"}"`} onClick={() => remove(item.id)} disabled={saving}>
            <XIcon />
          </IconButton>
        )}
      </div>

      <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-6", pending && "motion-safe:animate-pulse")}>
        <PickFact
          label="Área"
          value={fields.area}
          options={options?.areas.map((a) => a.name) ?? []}
          onChange={(area) => set({ area })}
          disabled={saving}
          guessed={guessed("area")}
          empty="Escolha"
          missing={showProblems && !fields.area}
        />
        <DateFact label="Quando" value={fields.when} min={data.today} onChange={(when) => set({ when })} disabled={saving} guessed={guessed("when")} />
        <DateFact label="Prazo" value={fields.due} min={data.today} onChange={(due) => set({ due })} disabled={saving} guessed={false} />
        <PickFact label="Prioridade" value={fields.priority} options={options?.priorities ?? []} onChange={(priority) => set({ priority })} disabled={saving} guessed={guessed("priority")} />
        <PickFact label="Esforço" value={fields.effort} options={options?.efforts ?? []} onChange={(effort) => set({ effort })} disabled={saving} guessed={guessed("effort")} />
        <PickFact label="Recorrência" value={fields.recurrence} options={options?.recurrences ?? []} onChange={(recurrence) => set({ recurrence })} disabled={saving} guessed={false} />
      </dl>

      {pending ? (
        <p className="text-sm text-ink-3">Completando com a IA. Pode corrigir o que quiser enquanto isso.</p>
      ) : (
        item.reason && item.guessed.some((f) => f !== "when") && <p className="max-w-prose text-sm text-ink-2">{item.reason}</p>
      )}
      {(problem || item.note) && <p className={cn("text-sm", problem ? "text-late" : "text-due")}>{problem ?? item.note}</p>}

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
          Editar áreas
        </button>
      )}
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

/** O que o Jarvis propõe gravar nas tarefas: dá para corrigir antes de confirmar. */
export function ProposalPanel({ state, onClose }: { state: ProposalState; onClose: () => void }) {
  const { data } = useDashboard();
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
  // Preenchida pelo Jarvis a partir do que a pessoa disse: ele mostra o que entendeu.
  const understood = proposal.pending || creating.some((i) => i.guessed.length > 0 || i.reason);
  const title = moving.length === 0 ? (understood ? "Entendi assim" : "Nova tarefa") : creating.length === 0 ? "Remarcar" : "Mudanças";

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
              <CreateRow key={item.id} item={item} state={state} alone={proposal.items.length === 1} pending={proposal.pending === true} />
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
        <p className="text-sm text-ink-3">{data.notion.configured ? "Grava aqui e na sua base do Notion." : "Grava nas suas tarefas."} Dá para desfazer.</p>
      </div>
    </section>
  );
}
