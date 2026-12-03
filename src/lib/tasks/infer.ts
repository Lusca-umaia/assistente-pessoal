import type { TaskFields, TaskOptions } from "./proposal";

/**
 * Prioridade e esforço deduzidos pelo tipo da tarefa: entrega de trabalho é urgente,
 * estudo é profundo, ligar é rápido. A IA segue estas regras pelo nome das opções da
 * base; sem IA, as mesmas regras valem por palavras-chave.
 */

type Level = "high" | "medium" | "low";

const PRIORITY: Record<Level, RegExp> = { high: /alt|high|urg/i, medium: /m[ée]d|medium|normal/i, low: /baix|low/i };
const EFFORT: Record<Level, RegExp> = { high: /profund|deep|alt|high/i, medium: /m[ée]d|medium/i, low: /ras|shallow|baix|low|leve/i };

/** A opção da base que corresponde ao nível, se houver. */
const optionOf = (options: string[], table: Record<Level, RegExp>, level: Level) => options.find((o) => table[level].test(o)) ?? null;

const URGENT = /\b(?:entreg\w*|prova|exame|trabalho final|apresenta[çc][ãa]o|semin[áa]rio|prazo|boleto|fatura|imposto|declara[çc][ãa]o)\b/i;
const WHENEVER = /\b(?:quando der|algum dia|ideia|talvez|opcional|sem pressa)\b/i;
const DEEP = /\b(?:estud\w*|escrev\w*|redig\w*|reda[çc][ãa]o|program\w*|implement\w*|projeto|relat[óo]rio|artigo|tcc|monografia|pesquis\w*|trabalho)\b/i;
const MEDIUM = /\b(?:exerc[íi]cios?|lista|corrig\w*|corre[çc][õo]es|corre[çc][ãa]o|revis\w*|reuni[ãa]o|resumo|leitura|ler)\b/i;
const LIGHT = /\b(?:lig\w*|telefon\w*|pag\w*|compr\w*|mand\w*|envi\w*|respond\w*|marc\w*|agend\w*|lev\w*|busc\w*|imprim\w*|confirm\w*|avis\w*|renov\w*)\b/i;

/** Coisas grandes, de sentar e fazer de uma vez. */
const LONG = /\b(?:prova|exame|trabalho final|tcc|monografia|apresenta[çc][ãa]o|semin[áa]rio|artigo)\b/i;
const EXERCISE = /\b(?:academia|treino|muscula[çc][ãa]o|corrida|caminhada|nata[çc][ãa]o|yoga|pilates)\b/i;
/** Começa com um verbo rápido: "Enviar o trabalho final" é rápido, mesmo sendo de um trabalho. */
const QUICK_START = /^(?:lig|telefon|pag|compr|mand|envi|respond|marc|agend|busc|imprim|confirm|avis|renov)\w*\b/i;

/**
 * Quanto tempo a tarefa costuma levar, pelo nome. Null se o nome não diz nada.
 * `session`: a sessão de foco da pessoa, que é o tamanho de um trabalho profundo.
 */
export function minutesByTitle(title: string, session: number): number | null {
  // "CG - Lista 3": o que importa vem depois da matéria.
  const body = title.replace(/^[^-]{1,30}\s-\s/, "");
  if (QUICK_START.test(body)) return 15;
  if (LONG.test(title)) return Math.max(session, 90);
  if (EXERCISE.test(title)) return 60;
  if (DEEP.test(title)) return session;
  if (MEDIUM.test(title)) return 45;
  if (LIGHT.test(title)) return 15;
  return null;
}

/** A opção da lista com o mesmo nível do valor ("Alta" e "High"), para levar de uma base a outra. */
export function sameLevel(value: string, options: string[], field: "priority" | "effort") {
  const table = field === "priority" ? PRIORITY : EFFORT;
  const level = (Object.keys(table) as Level[]).find((l) => table[l].test(value));
  return level ? optionOf(options, table, level) : null;
}

const quote = (name: string | null, text: string) => (name ? [`  - "${name}": ${text}`] : []);

/** As regras de dedução, com os nomes das opções desta base. */
export function inferenceGuide(options: TaskOptions) {
  const p = (level: Level) => optionOf(options.priorities, PRIORITY, level);
  const e = (level: Level) => optionOf(options.efforts, EFFORT, level);
  const priority = [
    ...quote(p("high"), "entregas de trabalho, provas, apresentações, contas e boletos, e o que a pessoa chamar de urgente"),
    ...quote(p("medium"), "o resto do que tem prazo ou faz parte das obrigações"),
    ...quote(p("low"), "ideias, leituras opcionais e o que for \"quando der\""),
  ];
  const effort = [
    ...quote(e("high"), "estudar, escrever, programar, projetos e trabalhos"),
    ...quote(e("medium"), "listas de exercícios, correções, revisões curtas, leituras e reuniões"),
    ...quote(e("low"), "tarefas rápidas, como ligar, pagar, comprar, mandar mensagem ou marcar algo"),
  ];
  const lines = [
    options.priorities.length > 0 && `- prioridade: se a pessoa não disser, deduza pelo tipo da tarefa.${priority.length ? `\n${priority.join("\n")}` : ""}`,
    options.efforts.length > 0 && `- esforco: se a pessoa não disser, deduza pelo tipo da tarefa.${effort.length ? `\n${effort.join("\n")}` : ""}`,
  ].filter(Boolean);
  return lines.join("\n");
}

/** Sem IA: o mesmo raciocínio, por palavras do título. */
export function guessByRule(title: string, options: TaskOptions): { priority: string | null; effort: string | null; reason: string | null } {
  const reasons: string[] = [];
  const pick = (list: string[], table: Record<Level, RegExp>, level: Level, why: string) => {
    const name = optionOf(list, table, level);
    if (name) reasons.push(why);
    return name;
  };
  const priority = URGENT.test(title)
    ? pick(options.priorities, PRIORITY, "high", "tem entrega ou prazo")
    : WHENEVER.test(title)
      ? pick(options.priorities, PRIORITY, "low", "é para quando der")
      : null;
  const effort = DEEP.test(title)
    ? pick(options.efforts, EFFORT, "high", "pede concentração")
    : MEDIUM.test(title)
      ? pick(options.efforts, EFFORT, "medium", "é um trabalho médio")
      : LIGHT.test(title)
        ? pick(options.efforts, EFFORT, "low", "é rápida")
        : null;
  const reason = reasons.length ? `${reasons.join(" e ")}.` : null;
  return { priority, effort, reason: reason && reason.charAt(0).toUpperCase() + reason.slice(1) };
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Campos que podem vir deduzidos, e não ditos. */
export type GuessedField = Extract<keyof TaskFields, "area" | "when" | "priority" | "effort" | "minutes">;

/** A pessoa disse este valor com todas as letras? "Urgente" vale pela prioridade alta. */
export function saidIn(request: string, field: GuessedField, value: string) {
  const said = plain(request);
  if (said.includes(plain(value))) return true;
  return field === "priority" && PRIORITY.high.test(value) && /\burgente\b/.test(said);
}
