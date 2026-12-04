"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { AreaDot } from "@/components/area";
import { Button, IconButton } from "@/components/button";
import { inputClass } from "@/components/form";
import { Select } from "@/components/select";
import { useDashboard } from "@/context/dashboard-context";
import { plural } from "@/utils/speech-text";
import { cn } from "@/utils/cn";
import { dateLabel } from "@/lib/tasks/dates";
import { FIELD_LABELS, fieldValue } from "@/lib/tasks/arrange";
import { durationLabel, estimate } from "@/lib/focus/plan";
import { type CreateItem, type DeleteItem, type EditItem, MAX_MINUTES, MAX_TITLE, MIN_MINUTES, type MoveItem, type ProposalItem, type TaskFields } from "@/lib/tasks/proposal";
import { problemOf } from "@/utils/validations/task-schema";
import { AreaManager } from "./area-manager";
import { RepeatPicker } from "./repeat-picker";
import type { ProposalState } from "@/hooks/use-proposal";

/** Campo da ficha: rótulo, valor editável no lugar e, se veio deduzido, a marca. */
function Fact({ label, guessed, before, className, children }: { label: string; guessed: boolean; before?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0 border-l border-line pl-3", className)}>
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className="mt-0.5">
        {children}
        {guessed && <span className="block text-xs text-arc">deduzido</span>}
        {before !== undefined && <span className="block text-xs text-ink-3">antes: {before}</span>}
      </dd>
    </div>
  );
}

const factInput =
  "h-8 w-full min-w-0 cursor-pointer appearance-none rounded-sm bg-transparent text-[15px] text-ink [color-scheme:dark] hover:text-arc focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-arc disabled:opacity-50";

function PickFact({ label, value, options, onChange, disabled, guessed, empty = "—", missing = false, before }: {
  label: string;
  value: string | null;
  options: string[];
  onChange: (value: string | null) => void;
  disabled: boolean;
  guessed: boolean;
  empty?: string;
  missing?: boolean;
  before?: string;
}) {
  if (options.length === 0) return null;
  return (
    <Fact label={label} guessed={guessed} before={before}>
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

function DateFact({ label, value, min, onChange, disabled, guessed, before }: {
  label: string;
  value: string | null;
  min: string;
  onChange: (value: string | null) => void;
  disabled: boolean;
  guessed: boolean;
  before?: string;
}) {
  return (
    <Fact label={label} guessed={guessed} before={before}>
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

/** Duração em minutos. Vazia: o Jarvis estima, e o valor estimado aparece apagado. */
function MinutesFact({ value, estimated, onChange, disabled, guessed, before }: {
  value: number | null;
  estimated: number;
  onChange: (value: number | null) => void;
  disabled: boolean;
  guessed: boolean;
  before?: string;
}) {
  return (
    <Fact label="Duração (min)" guessed={guessed} before={before}>
      <input
        type="number"
        inputMode="numeric"
        min={MIN_MINUTES}
        max={MAX_MINUTES}
        step={5}
        value={value ?? ""}
        placeholder={String(estimated)}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value, 10);
          onChange(Number.isFinite(n) ? Math.min(Math.max(n, MIN_MINUTES), MAX_MINUTES) : null);
        }}
        disabled={disabled}
        aria-label="Duração em minutos"
        className={cn(factInput, "cursor-text placeholder:text-ink-3")}
      />
    </Fact>
  );
}

/** Como a tarefa se repete. */
function RepeatFact({ value, date, onChange, disabled, before }: {
  value: string | null;
  date: string;
  onChange: (value: string | null) => void;
  disabled: boolean;
  before?: string;
}) {
  return (
    // Os dias da semana pedem espaço: ocupa duas colunas.
    <Fact label="Repetição" guessed={false} before={before} className="col-span-2">
      <RepeatPicker value={value} onChange={onChange} date={date} variant="bare" disabled={disabled} />
    </Fact>
  );
}

/** Hora marcada. Vazia: é para fazer no dia, fora da linha de horas. */
function TimeFact({ value, onChange, disabled, guessed, before }: {
  value: string | null;
  onChange: (value: string | null) => void;
  disabled: boolean;
  guessed: boolean;
  before?: string;
}) {
  return (
    <Fact label="Horário" guessed={guessed} before={before}>
      <input
        type="time"
        step={300}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={disabled}
        aria-label="Horário marcado"
        className={cn(factInput, "cursor-text", !value && "text-ink-3")}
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

      <dl className={cn("grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 lg:grid-cols-5", pending && "motion-safe:animate-pulse")}>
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
        <RepeatFact value={fields.repeat} date={fields.when ?? data.today} onChange={(repeat) => set({ repeat })} disabled={saving} />
        <MinutesFact value={fields.minutes} estimated={estimate(fields, data.rhythm)} onChange={(minutes) => set({ minutes })} disabled={saving} guessed={guessed("minutes")} />
        <TimeFact value={fields.time} onChange={(time) => set({ time })} disabled={saving} guessed={false} />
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

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Mudança de campos de uma tarefa que já existe: só o que muda, com o valor de antes. */
function EditRow({ item, state }: { item: EditItem; state: ProposalState }) {
  const { data } = useDashboard();
  const { saving, patchEdit, remove, showProblems } = state;
  const options = data.taskOptions;
  const problem = showProblems ? problemOf(item, options) : null;
  const fields = Object.keys(item.changes) as (keyof TaskFields)[];
  const set = (change: Partial<TaskFields>) => patchEdit(item.id, change);
  const before = (field: keyof TaskFields) => fieldValue(field, item.current[field], data.today);

  const control = (field: keyof TaskFields) => {
    const value = item.changes[field] ?? null;
    const label = capitalized(FIELD_LABELS[field]);
    switch (field) {
      case "title":
        return (
          <Fact key={field} label={label} guessed={false} before={before(field)}>
            <input
              value={value ?? ""}
              onChange={(e) => set({ title: e.target.value })}
              aria-label={`Novo nome de "${item.title}"`}
              maxLength={MAX_TITLE}
              disabled={saving}
              className={cn(factInput, "cursor-text")}
            />
          </Fact>
        );
      case "when":
      case "due":
        return <DateFact key={field} label={label} value={item.changes[field] ?? null} min={data.today} onChange={(v) => set({ [field]: v })} disabled={saving} guessed={false} before={before(field)} />;
      case "minutes":
        return (
          <MinutesFact
            key={field}
            value={item.changes.minutes ?? null}
            estimated={estimate({ ...item.current, ...item.changes, minutes: null }, data.rhythm)}
            onChange={(minutes) => set({ minutes })}
            disabled={saving}
            guessed={false}
            before={item.current.minutes === null ? `estimada, ${durationLabel(estimate({ ...item.current }, data.rhythm))}` : before(field)}
          />
        );
      case "repeat":
        return (
          <RepeatFact
            key={field}
            value={item.changes.repeat ?? null}
            date={item.changes.when ?? item.current.when ?? data.today}
            onChange={(repeat) => set({ repeat })}
            disabled={saving}
            before={before(field)}
          />
        );
      case "time":
        return <TimeFact key={field} value={item.changes.time ?? null} onChange={(time) => set({ time })} disabled={saving} guessed={false} before={before(field)} />;
      default: {
        const list = { area: options.areas.map((a) => a.name), priority: options.priorities, effort: options.efforts }[field];
        return <PickFact key={field} label={label} value={item.changes[field] ?? null} options={list} onChange={(v) => set({ [field]: v })} disabled={saving} guessed={false} before={before(field)} />;
      }
    }
  };

  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4">
      <div className="min-w-0 flex-1 basis-56 space-y-3">
        <p className="text-[15px] text-ink">{item.title}</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">{fields.map(control)}</dl>
        {(problem || item.note) && <p className={cn("text-sm", problem ? "text-late" : "text-ink-3")}>{problem ?? item.note}</p>}
      </div>
      <IconButton label={`Não mudar "${item.title}"`} onClick={() => remove(item.id)} disabled={saving}>
        <XIcon />
      </IconButton>
    </li>
  );
}

/** Tarefa que vai ser apagada. */
function DeleteRow({ item, state }: { item: DeleteItem; state: ProposalState }) {
  const { data } = useDashboard();
  const { saving, remove } = state;
  return (
    <li className="flex items-center gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] text-ink line-through decoration-late">{item.title}</p>
        <p className="text-sm text-ink-3">{item.note ?? (data.notion.configured ? "Sai daqui e vai para a lixeira do Notion." : "Sai das suas tarefas.")}</p>
      </div>
      <IconButton label={`Não apagar "${item.title}"`} onClick={() => remove(item.id)} disabled={saving}>
        <XIcon />
      </IconButton>
    </li>
  );
}

const VERBS: Record<ProposalItem["kind"], string> = { create: "Criar", move: "Remarcar", edit: "Mudar", delete: "Apagar" };

/** O texto do botão e o título: o verbo, se é um tipo de mudança só. */
function headings(items: ProposalItem[], understood: boolean) {
  const kinds = [...new Set(items.map((i) => i.kind))];
  if (kinds.length !== 1) return { label: `Gravar ${plural(items.length, "mudança", "mudanças")}`, title: "Mudanças" };
  const kind = kinds[0];
  const label = `${VERBS[kind]} ${plural(items.length, "tarefa", "tarefas")}`;
  if (kind === "create") return { label, title: understood ? "Entendi assim" : "Nova tarefa" };
  return { label, title: kind === "edit" ? `Mudar ${items.length > 1 ? "tarefas" : "tarefa"}` : VERBS[kind] };
}

/** O que o Jarvis propõe gravar nas tarefas: dá para corrigir antes de confirmar. */
export function ProposalPanel({ state, onClose }: { state: ProposalState; onClose: () => void }) {
  const { data } = useDashboard();
  const [, startTransition] = useTransition();
  const { proposal, saving, confirm, addBlank } = state;
  // Pedida pela barra do Jarvis com a página rolada, a ficha aparece no alto: rola até ela.
  const section = useRef<HTMLElement>(null);
  const open = proposal !== null;
  useEffect(() => {
    if (!open) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [open]);
  if (!proposal) return null;

  const creating = proposal.items.filter((i): i is CreateItem => i.kind === "create");
  const moving = proposal.items.filter((i): i is MoveItem => i.kind === "move");
  const editing = proposal.items.filter((i): i is EditItem => i.kind === "edit");
  const deleting = proposal.items.filter((i): i is DeleteItem => i.kind === "delete");
  // Preenchida pelo Jarvis a partir do que a pessoa disse: ele mostra o que entendeu.
  const understood = proposal.pending === true || creating.some((i) => i.guessed.length > 0 || i.reason);
  const { label, title } = headings(proposal.items, understood);

  return (
    <section ref={section} aria-label="Proposta de tarefas" className="appear scroll-mt-6">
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
        {editing.length > 0 && (
          <ul aria-label="Mudar" className="divide-y">
            {editing.map((item) => (
              <EditRow key={item.id} item={item} state={state} />
            ))}
          </ul>
        )}
        {deleting.length > 0 && (
          <ul aria-label="Apagar" className="divide-y">
            {deleting.map((item) => (
              <DeleteRow key={item.id} item={item} state={state} />
            ))}
          </ul>
        )}
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button variant="primary" busy={saving} onClick={() => startTransition(async () => void (await confirm()))}>
          {label}
        </Button>
        {creating.length > 0 && (
          <Button onClick={addBlank} disabled={saving} icon={<PlusIcon />}>
            Outra tarefa
          </Button>
        )}
        <p className="text-sm text-ink-3">{data.notion.configured ? "Grava aqui e na sua base do Notion." : "Grava nas suas tarefas."} Dá para desfazer.</p>
      </div>
    </section>
  );
}
