import type { PersonalTask } from "@/@types/dashboard";
import { DATE_SOURCE, DURATION_SOURCE, minutesOfTime, parseDate, parseMinutes, parseTime, TIME_SOURCE } from "./dates";
import { MAX_TITLE, type TaskFields, type TaskOptions } from "./proposal";

/**
 * "Cria uma tarefa CG - AP3 para sexta, prazo dia 10, prioridade alta" → campos.
 * Por regra, sem IA: o que foi dito vira o campo, e o resto vira o título.
 */

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Pedidos que são, sem dúvida, para criar uma tarefa. */
const TRIGGERS = [
  /^(?:cri[ae]r?|adicion[ae]r?|inclu[aií]r?|registr[ae]r?|coloc(?:a|ar|que)|bot(?:a|ar|e)|anot[ae]r?)\s+(?:aí\s+)?(?:(?:para|pra) mim\s+)?(?:uma |a )?(?:nova )?tarefa\b[\s:,-]*/i,
  /^nova tarefa\b[\s:,-]*/i,
  /^(?:anot[ae]r?|adicion[ae]r?|coloc(?:a|ar|que)|bot(?:a|ar|e))\s+(?:aí\s+)?(?:na (?:minha )?lista|no notion|nas (?:minhas )?tarefas)\b[\s:,-]*/i,
  /^(?:me )?lembr(?:a|ar|e)(?:-me| eu)? (?:de|que (?:eu )?(?:tenho|preciso)(?: que| de)?)\s+/i,
  /^anot[ae]r?\s+a[íi](?=[\s:,-]|$)[\s:,-]*/i,
  /^preciso (?:me )?lembrar de\s+/i,
];
const POLITE = /^(?:(?:ei|oi|ok|por favor|jarvis|você pode|voce pode|pode|quero que você|quero|preciso que você)[\s,]+)+/i;
const TAIL = /[\s,]+(?:por favor|jarvis|no notion|na minha lista|na lista|no calend[áa]rio|(?:pra|para) mim)[.!\s]*$/i;

interface ParsedTask {
  fields: TaskFields;
  /** A área foi deduzida de tarefas parecidas, e não dita. */
  guessedArea: boolean;
}

/** É um pedido de criar tarefa? Devolve o que vem depois do gatilho. */
export function newTaskRequest(text: string): string | null {
  let said = text.trim().replace(POLITE, "");
  for (const trigger of TRIGGERS) {
    if (!trigger.test(said)) continue;
    said = said.replace(trigger, "");
    while (TAIL.test(said)) said = said.replace(TAIL, "");
    return said.trim();
  }
  return null;
}

const RECURRENCE: [RegExp, RegExp][] = [
  [/\b(?:todo dia|todos os dias|diariamente|di[áa]ria)\b/i, /di[áa]ri/i],
  [/\b(?:toda semana|semanalmente|semanal)\b/i, /^semanal/i],
  [/\b(?:a cada (?:quinze|15) dias|quinzenalmente|quinzenal)\b/i, /quinzenal/i],
  [/\b(?:todo m[êe]s|mensalmente|mensal)\b/i, /mensal/i],
];

/** Prefixos de título que se repetem: "CG - AP2", "CG - Lista" → CG, e a área deles. */
export function knownPrefixes(tasks: Pick<PersonalTask, "title" | "area">[]) {
  const found = new Map<string, { label: string; areas: Map<string, number>; count: number }>();
  for (const { title, area } of tasks) {
    const label = title.match(/^(.{2,24}?)\s+-\s+\S/)?.[1];
    if (!label) continue;
    const entry = found.get(plain(label)) ?? { label, areas: new Map<string, number>(), count: 0 };
    entry.count++;
    entry.label = label; // a grafia mais recente
    if (area) entry.areas.set(area, (entry.areas.get(area) ?? 0) + 1);
    found.set(plain(label), entry);
  }
  return [...found.entries()]
    .filter(([, e]) => e.count >= 2)
    .map(([key, e]) => ({ key, label: e.label, area: [...e.areas.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null }));
}

const wordsOf = (text: string) => new Set(plain(text).match(/[a-z0-9]{4,}/g) ?? []);

/** Área das tarefas com palavras em comum, quando elas concordam. */
function areaLike(title: string, tasks: Pick<PersonalTask, "title" | "area">[]) {
  const wanted = wordsOf(title);
  const votes = new Map<string, number>();
  for (const t of tasks) {
    if (!t.area) continue;
    const shared = [...wordsOf(t.title)].filter((w) => wanted.has(w)).length;
    if (shared > 0) votes.set(t.area, (votes.get(t.area) ?? 0) + shared);
  }
  const [first, second] = [...votes.entries()].sort((a, b) => b[1] - a[1]);
  return first && first[1] > (second?.[1] ?? 0) * 2 ? first[0] : null;
}

export function parseNewTask(request: string, today: string, options: TaskOptions, tasks: Pick<PersonalTask, "title" | "area">[]): ParsedTask {
  let text = ` ${request} `.replace(/[“”"]/g, "");
  /** Tira o trecho do texto e devolve o que foi capturado. */
  const take = (pattern: RegExp) => {
    const match = text.match(pattern);
    if (!match) return null;
    text = `${text.slice(0, match.index)} ${text.slice(match.index! + match[0].length)}`;
    return match;
  };
  const choose = (list: string[], said: string | undefined) => list.find((o) => plain(o) === plain(said ?? "")) ?? null;

  // Horário antes de tudo: "das 18h às 19h" tem um "até" que não é prazo.
  const range = take(new RegExp(`[\\s,]+(?:das|de|entre(?: as)?)\\s*${TIME_SOURCE}\\s*(?:[àa]s|at[ée](?: [àa]s)?|-|e(?: [àa]s)?)\\s*${TIME_SOURCE}(?=[\\s,.;]|$)`, "i"));
  const at = range ? null : take(new RegExp(`[\\s,]+(?:[àa]s|a partir das|pelas|por volta das)\\s+${TIME_SOURCE}(?=[\\s,.;]|$)`, "i"));
  const start = range ? parseTime(range[1]) : at && parseTime(at[1]);
  const end = range ? parseTime(range[2]) : null;
  const span = start && end && minutesOfTime(end) > minutesOfTime(start) ? minutesOfTime(end) - minutesOfTime(start) : null;
  const due = take(new RegExp(`[\\s,]+(?:com |e )?(?:o )?(?:prazo|entrega|vencimento|vence|vencendo|at[ée]|para entregar)(?: é| de| para| pra| em| at[ée]| no| na)*\\s+${DATE_SOURCE}(?=[\\s,.;]|$)`, "i"));
  const priority = take(/[\s,]+(?:e |com |de )?prioridade\s+(alta|m[ée]dia|baixa)\b/i) ?? take(/[\s,]+(?:é |e )?(urgente)\b/i);
  const effort = take(/[\s,]+(?:e |com |de )?esfor[çc]o\s+(profundo|m[ée]dio|raso)(?=[\s,.;]|$)/i);
  // "que leva 40 minutos", "de 2 horas", "duração de uma hora e meia", ou solta no fim: "estudar uma hora".
  const duration = take(new RegExp(`[\\s,]+(?:e |que )?(?:leva|levando|dura|durando|com dura[çc][ãa]o de|dura[çc][ãa]o de|de|em)\\s+(?:uns |umas |cerca de |mais ou menos )?${DURATION_SOURCE}(?=[\\s,.;]|$)`, "i")) ?? take(new RegExp(`[\\s,]+${DURATION_SOURCE}(?=[\\s.]*$)`, "i"));
  const recurring = RECURRENCE.find(([said]) => said.test(text));
  if (recurring) take(new RegExp(`[\\s,]+(?:e |com )?(?:recorr[êe]ncia )?${recurring[0].source}`, "i"));

  // "na área Faculdade", "em Freela": só os nomes que existem na base.
  let area: string | null = null;
  for (const { name } of [...options.areas].sort((a, b) => b.name.length - a.name.length)) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const placed = take(new RegExp(`[\\s,]+(?:e |é )?(?:(?:n[ao]|em|para|pra|como)\\s+(?:a\\s+)?(?:[áa]rea\\s+)?(?:d[aeo]\\s+)?|[áa]rea\\s+(?:d[aeo]\\s+)?)${escaped}(?=[\\s,.;]|$)`, "i"));
    // "o contrato da Empresa": a área fica no título, porque faz parte do nome.
    if (placed || new RegExp(`[\\s,]${escaped}(?=[\\s,.;]|$)`, "i").test(text)) {
      area = name;
      break;
    }
  }
  // "o relatório de domingo" não marca dia: o domingo é do relatório.
  const when = take(new RegExp(`(?<!\\sd[eo])[\\s,]+(?:para|pra|pro|no|na|em|marcad[ao] para)?\\s*${DATE_SOURCE}(?=[\\s,.;]|$)`, "i"));

  let title = text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:chamad[ao]|com (?:o )?(?:nome|t[íi]tulo)(?: de)?|de nome|para|pra|de|que é)\s+/i, "")
    .replace(/^[\s:,.-]+|[\s:,;.-]+$/g, "")
    .replace(/\s+(?:e|com|para|pra|na|no|em|de)$/i, "")
    .trim()
    .slice(0, MAX_TITLE);
  title = title.charAt(0).toUpperCase() + title.slice(1);

  // Segue a convenção da base: "CG AP3" vira "CG - AP3".
  const prefix = knownPrefixes(tasks).find(({ key }) => new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[\\s:-]|$)`).test(plain(title)));
  if (prefix) {
    const rest = title.slice(prefix.label.length).replace(/^[\s:-]+/, "");
    if (rest) title = `${prefix.label} - ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
  }
  const guessed = area ? null : (prefix?.area ?? areaLike(title, tasks));

  return {
    fields: {
      title,
      area: area ?? (guessed && options.areas.some((a) => a.name === guessed) ? guessed : null),
      when: when && parseDate(when[1], today),
      due: due && parseDate(due[1], today),
      priority: priority ? (/urgente/i.test(priority[1]) ? choose(options.priorities, "alta") : choose(options.priorities, priority[1])) : null,
      effort: effort && choose(options.efforts, effort[1]),
      recurrence: recurring ? (options.recurrences.find((r) => recurring[1].test(r)) ?? null) : null,
      minutes: span ?? (duration && parseMinutes(duration[1])),
      time: start,
    },
    guessedArea: guessed !== null,
  };
}
