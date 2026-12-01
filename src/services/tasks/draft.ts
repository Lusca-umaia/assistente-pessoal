import { z } from "zod";
import { day, isDateKey, today as getToday } from "@/lib/date";
import { generateJson } from "@/services/ai/llm";

/**
 * A IA transforma um pedido em texto livre ("preciso mandar o relatório na
 * sexta e marcar dentista") numa lista de tarefas. Ela só propõe: a pessoa
 * confere na tela antes de salvar, e as datas são validadas aqui.
 */

export interface DraftTask {
  description: string;
  date: string | null; // YYYY-MM-DD
}

const MAX_TASKS = 10;
const HORIZON_DAYS = 30;

const draftSchema = z.object({
  tarefas: z
    .array(z.object({ titulo: z.string().trim().min(2).max(200), data: z.string().nullable() }))
    .max(MAX_TASKS),
});

export async function draftTasks(request: string): Promise<DraftTask[]> {
  const today = getToday();
  // A IA erra contas de calendário: recebe os próximos dias prontos e só escolhe.
  const calendar = Array.from({ length: 14 }, (_, i) => {
    const d = day(today).add(i, "day");
    return `${d.format("YYYY-MM-DD")} (${i === 0 ? "hoje" : i === 1 ? "amanhã" : d.format("dddd")})`;
  }).join("\n");

  const { tarefas } = await generateJson(
    draftSchema,
    [
      {
        role: "system",
        content: `Você transforma um pedido em uma lista de tarefas curtas, em português do Brasil.
Cada tarefa tem um título que começa com verbo (ex.: "Enviar o relatório") e, se o pedido disser quando, a data no formato YYYY-MM-DD escolhida da lista de dias abaixo; caso contrário, data null.
Não invente tarefas que não foram pedidas. Responda só com o JSON.

Próximos dias:
${calendar}`,
      },
      { role: "user", content: request },
    ],
    { temperature: 0.1 },
  );

  const last = day(today).add(HORIZON_DAYS, "day").format("YYYY-MM-DD");
  return tarefas.map((t) => ({
    description: t.titulo,
    // Data fora do formato, no passado ou longe demais vira "sem data": a pessoa ajusta na tela.
    date: t.data && isDateKey(t.data) && t.data >= today && t.data <= last ? t.data : null,
  }));
}
