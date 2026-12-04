import { z } from "zod";
import { MAX_ITEMS, MAX_MINUTES, MAX_TITLE, MIN_MINUTES, type ProposalItem, type TaskOptions } from "@/lib/tasks/proposal";
import { isDateKey } from "@/utils/date";
import { REPEAT_CODE } from "@/lib/tasks/repeat";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.");
const option = z.string().min(1).max(60).nullable();
/** "HH:MM", de 00:00 a 23:59. */
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato 18:30.");

/** Os campos de uma tarefa, como chegam ao servidor (ao criar ou editar). */
export const taskFieldsSchema = z.object({
  title: z.string().trim().min(1, "A tarefa precisa de um nome.").max(MAX_TITLE),
  area: option,
  when: dateKey.nullable(),
  due: dateKey.nullable(),
  priority: option,
  effort: option,
  repeat: z.string().regex(REPEAT_CODE, "Repetição inválida.").nullable(),
  minutes: z.number().int().min(MIN_MINUTES).max(MAX_MINUTES).nullable(),
  time: clock.nullable(),
});

/** O que chega do navegador para ser gravado de uma proposta. */
export const proposalSchema = z.object({
  origin: z.enum(["pessoa", "regra", "ia"]),
  items: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("create"),
          fields: taskFieldsSchema,
          meetingTaskId: z.number().int().positive().nullable(),
        }),
        z.object({ kind: z.literal("move"), taskId: z.number().int().positive(), to: dateKey.nullable() }),
        z.object({
          kind: z.literal("edit"),
          taskId: z.number().int().positive(),
          changes: taskFieldsSchema.partial().refine((c) => Object.keys(c).length > 0, "Nada para mudar."),
        }),
        z.object({ kind: z.literal("delete"), taskId: z.number().int().positive() }),
      ]),
    )
    .min(1)
    .max(MAX_ITEMS),
});

export type ProposalInput = z.infer<typeof proposalSchema>;

/** Tarefa que veio de reunião: só texto e dia. */
export const meetingTaskSchema = z.object({
  title: z.string().trim().min(1, "A tarefa precisa de um nome.").max(MAX_TITLE),
  date: z.string().nullable().refine((d) => d === null || isDateKey(d), "Data inválida."),
});

/**
 * O formulário de edição de tarefa. Nos campos, "" é "sem valor"; ao enviar,
 * vira null. O prazo não pode ser antes do dia marcado.
 */
const emptyOr = <T extends z.ZodType<string>>(schema: T) =>
  z.union([z.literal(""), schema]).transform((v) => (v === "" ? null : v));

export const taskFormSchema = z
  .object({
    title: z.string().trim().min(1, "Dê um nome à tarefa.").max(MAX_TITLE, `Use até ${MAX_TITLE} caracteres.`),
    area: emptyOr(z.string().max(60)),
    when: emptyOr(dateKey),
    due: emptyOr(dateKey),
    priority: emptyOr(z.string().max(60)),
    // Em minutos; vazio deixa o Jarvis estimar.
    minutes: z
      .string()
      .trim()
      .regex(/^\d*$/, "Use só números, em minutos.")
      .transform((v) => (v === "" ? null : Number(v)))
      .refine((v) => v === null || (v >= MIN_MINUTES && v <= MAX_MINUTES), `De ${MIN_MINUTES} a ${MAX_MINUTES} minutos.`),
    // Vazio: é para fazer no dia, fora da linha de horas.
    time: emptyOr(clock),
    repeat: z.string().regex(REPEAT_CODE, "Repetição inválida.").nullable(),
  })
  .refine((t) => !t.when || !t.due || t.when <= t.due, { path: ["due"], message: "O prazo é antes do dia marcado." });

export type TaskFormValues = z.input<typeof taskFormSchema>;
export type TaskFormData = z.output<typeof taskFormSchema>;

/**
 * Uma tarefa nova da proposta, conferida antes de gravar. Com áreas cadastradas,
 * escolher uma é obrigatório.
 */
export const proposalCreateSchema = (options: TaskOptions | null) =>
  z
    .object({
      title: z.string().trim().min(1, "Dê um nome à tarefa."),
      area: options?.areas.length ? z.string({ error: "Escolha a área." }).min(1, "Escolha a área.") : z.string().nullable(),
      when: z.string().nullable(),
      due: z.string().nullable(),
    })
    .refine((f) => !f.when || !f.due || f.when <= f.due, "O dia marcado é depois do prazo.");

/** O que falta para poder gravar o item; null quando está tudo certo. */
export function problemOf(item: ProposalItem, options: TaskOptions | null): string | null {
  if (item.kind === "move" || item.kind === "delete") return null;
  if (item.kind === "edit") {
    const next = { ...item.current, ...item.changes };
    if (!next.title.trim()) return "Dê um nome à tarefa.";
    return next.when && next.due && next.when > next.due ? "O dia marcado é depois do prazo." : null;
  }
  const parsed = proposalCreateSchema(options).safeParse(item.fields);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "Confira a tarefa.");
}
