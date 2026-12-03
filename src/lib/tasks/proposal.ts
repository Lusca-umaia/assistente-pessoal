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
  recurrence: string | null; // Recorrência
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

export type ProposalItem = CreateItem | MoveItem;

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
/** Datas muito distantes costumam ser engano. */
export const MAX_DAYS_AHEAD = 400;

const EMPTY_FIELDS: TaskFields = { title: "", area: null, when: null, due: null, priority: null, effort: null, recurrence: null };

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
