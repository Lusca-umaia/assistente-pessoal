import { z } from "zod";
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

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const option = z.string().min(1).max(60).nullable();

/** O que chega do navegador para ser gravado. */
export const proposalSchema = z.object({
  origin: z.enum(["pessoa", "regra", "ia"]),
  items: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("create"),
          fields: z.object({
            title: z.string().trim().min(1).max(MAX_TITLE),
            area: option,
            when: dateKey.nullable(),
            due: dateKey.nullable(),
            priority: option,
            effort: option,
            recurrence: option,
          }),
          meetingTaskId: z.number().int().positive().nullable(),
        }),
        z.object({ kind: z.literal("move"), taskId: z.number().int().positive(), to: dateKey.nullable() }),
      ]),
    )
    .min(1)
    .max(MAX_ITEMS),
});

export type ProposalInput = z.infer<typeof proposalSchema>;

/** O que falta para poder gravar; null quando está tudo certo. */
export function problemOf(item: ProposalItem, options: TaskOptions | null): string | null {
  if (item.kind === "move") return null;
  const { title, area, when, due } = item.fields;
  if (!title.trim()) return "Dê um nome à tarefa.";
  if (options?.areas.length && !area) return "Escolha a área.";
  if (when && due && when > due) return "O dia marcado é depois do prazo.";
  return null;
}
