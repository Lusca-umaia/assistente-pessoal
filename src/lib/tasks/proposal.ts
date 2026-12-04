import type { GuessedField } from "./infer";

/**
 * O que o Jarvis propõe mudar nas tarefas. Nada é gravado antes de a
 * pessoa confirmar, e o servidor confere tudo de novo na hora de gravar.
 */

/** Os campos de uma tarefa, os mesmos da Central de Tarefas do Notion. "Notas" e "Avaliação" ficam de fora de propósito. */
export interface TaskFields {
  title: string; // Tarefa
  area: string | null; // Área
  when: string | null; // Quando (dia em que vai fazer: é o que põe no calendário)
  due: string | null; // Prazo
  priority: string | null; // Prioridade
  effort: string | null; // Esforço
  /** Repetição (src/lib/tasks/repeat.ts). No Notion vira a Recorrência: "Diária", "Semanal" ou "Mensal". */
  repeat: string | null;
  /** Duração, em minutos. Fica só aqui: o Notion não tem esse campo. */
  minutes: number | null;
  /** Hora marcada, "HH:MM". Também fica só aqui. */
  time: string | null;
}

/** Opções de cada campo. Fora delas, a tarefa não é gravada. */
export interface TaskOptions {
  areas: { name: string; color: string | null }[];
  priorities: string[];
  efforts: string[];
  recurrences: string[];
}

export interface CreateItem {
  kind: "create";
  id: string;
  fields: TaskFields;
  note: string | null;
  /** Tarefa de reunião que está sendo levada para as tarefas. */
  meetingTaskId: number | null;
  /** O que o Jarvis deduziu, e não foi dito. Sai da lista quando a pessoa muda o campo. */
  guessed: GuessedField[];
  /** Por que deduziu ("entrega de trabalho"). */
  reason: string | null;
}

export interface MoveItem {
  kind: "move";
  id: string;
  taskId: number;
  title: string;
  from: string | null;
  to: string | null;
  due: string | null;
  note: string | null;
}

/** Mudança de campos de uma tarefa que já existe. Só o que está em `changes` muda. */
export interface EditItem {
  kind: "edit";
  id: string;
  taskId: number;
  /** Nome atual. */
  title: string;
  /** Como a tarefa está agora, para mostrar o antes e conferir datas. */
  current: TaskFields;
  changes: Partial<TaskFields>;
  note: string | null;
}

/** Apagar uma tarefa que já existe. */
export interface DeleteItem {
  kind: "delete";
  id: string;
  taskId: number;
  title: string;
  note: string | null;
}

export type ProposalItem = CreateItem | MoveItem | EditItem | DeleteItem;

/** Os campos de uma tarefa da lista, no formato da proposta. */
export const fieldsOf = (t: { title: string; area: string | null; when: string | null; dueDate: string | null; priority: string | null; effort: string | null; repeat: string | null; minutes: number | null; time: string | null }): TaskFields => ({
  title: t.title,
  area: t.area,
  when: t.when,
  due: t.dueDate,
  priority: t.priority,
  effort: t.effort,
  repeat: t.repeat,
  minutes: t.minutes,
  time: t.time,
});

/** Só o que muda de verdade. Null se nada muda. */
export function editItem(task: { id: number } & Parameters<typeof fieldsOf>[0], changes: Partial<TaskFields>, note: string | null = null): EditItem | null {
  const current = fieldsOf(task);
  const real = Object.fromEntries(
    Object.entries(changes).filter(([key, value]) => value !== undefined && value !== current[key as keyof TaskFields]),
  ) as Partial<TaskFields>;
  if (Object.keys(real).length === 0) return null;
  return { kind: "edit", id: newItemId(), taskId: task.id, title: task.title, current, changes: real, note };
}

export const deleteItem = (task: { id: number; title: string }, note: string | null = null): DeleteItem => ({
  kind: "delete",
  id: newItemId(),
  taskId: task.id,
  title: task.title,
  note,
});

/** - pessoa: formulário ou comando; regra: organização automática; ia: pedido livre */
type ProposalOrigin = "pessoa" | "regra" | "ia";

export interface Proposal {
  origin: ProposalOrigin;
  /** O que o Jarvis diz ao mostrar. */
  message: string;
  items: ProposalItem[];
  /** Rascunho por regra: a IA ainda está completando. */
  pending?: boolean;
}

export const MAX_ITEMS = 12;
export const MAX_TITLE = 120;
/** Duração: de 5 minutos a 12 horas. */
export const MIN_MINUTES = 5;
export const MAX_MINUTES = 12 * 60;
/** Datas muito distantes costumam ser engano. */
export const MAX_DAYS_AHEAD = 400;

const EMPTY_FIELDS: TaskFields = { title: "", area: null, when: null, due: null, priority: null, effort: null, repeat: null, minutes: null, time: null };

let counter = 0;
export const newItemId = () => `item-${Date.now().toString(36)}-${counter++}`;

export const createItem = (fields: Partial<TaskFields>, extra: Partial<Pick<CreateItem, "note" | "meetingTaskId" | "guessed" | "reason">> = {}): CreateItem => ({
  kind: "create",
  id: newItemId(),
  fields: { ...EMPTY_FIELDS, ...fields },
  note: null,
  meetingTaskId: null,
  guessed: [],
  reason: null,
  ...extra,
});
