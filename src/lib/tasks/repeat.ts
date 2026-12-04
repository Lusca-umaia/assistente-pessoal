import { joinList } from "@/utils/speech-text";
import { addDays } from "./dates";

/**
 * Repetição de tarefas, guardada como um código curto:
 * - "d": todo dia; "d/2": a cada 2 dias
 * - "s:1,3,5": toda semana, na segunda, quarta e sexta (0 é domingo); "s/2:1": a cada 2 semanas, na segunda
 * - "m:10": todo mês, no dia 10; "m/3:10": a cada 3 meses, no dia 10
 *
 * Cada ocorrência é uma tarefa normal, com o dia dela. Ao concluir, nasce a próxima
 * (src/lib/tasks/recurring.ts). O Notion só guarda "Diária", "Semanal" ou "Mensal".
 */

export const REPEAT_CODE = /^(?:d(?:\/([2-9]|[1-9]\d))?|s(?:\/([2-9]))?:([0-6](?:,[0-6]){0,6})|m(?:\/([2-9]|1[0-2]))?:([1-9]|[12]\d|3[01]))$/;

export interface Repeat {
  unit: "d" | "s" | "m";
  every: number;
  /** Dias da semana, em "s" (0 é domingo). */
  weekdays: number[];
  /** Dia do mês, em "m". */
  monthDay: number;
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** Segunda primeiro, como se fala da semana. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WORKDAYS = [1, 2, 3, 4, 5];

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const dayOfMonth = (date: string) => Number(date.slice(8, 10));

export function readRepeat(code: string | null | undefined): Repeat | null {
  const match = code ? REPEAT_CODE.exec(code) : null;
  if (!code || !match) return null;
  if (code.startsWith("d")) return { unit: "d", every: Number(match[1] ?? 1), weekdays: [], monthDay: 0 };
  if (code.startsWith("s")) return { unit: "s", every: Number(match[2] ?? 1), weekdays: [...new Set(match[3].split(",").map(Number))].sort((a, b) => a - b), monthDay: 0 };
  return { unit: "m", every: Number(match[4] ?? 1), weekdays: [], monthDay: Number(match[5]) };
}

export function repeatCode(r: Repeat): string {
  const every = r.every > 1 ? `/${r.every}` : "";
  if (r.unit === "d") return `d${every}`;
  if (r.unit === "s") return `s${every}:${[...new Set(r.weekdays)].sort((a, b) => a - b).join(",")}`;
  return `m${every}:${r.monthDay}`;
}

/** Sem regra salva aqui (tarefa vinda do Notion), a regra sai do rótulo e do dia. */
export function repeatFromLabel(label: string | null, date: string | null): string | null {
  if (!label) return null;
  if (/^di[áa]ri|^daily/i.test(label)) return "d";
  if (!date) return null;
  if (/quinzenal|biweekly/i.test(label)) return `s/2:${weekdayOf(date)}`;
  if (/semanal|weekly/i.test(label)) return `s:${weekdayOf(date)}`;
  if (/mensal|monthly/i.test(label)) return `m:${dayOfMonth(date)}`;
  return null;
}

/** A regra que vale: a salva aqui ou, sem ela, a do rótulo. */
export const effectiveRepeat = (repeat: string | null, label: string | null, date: string | null) =>
  (readRepeat(repeat) ? repeat : null) ?? repeatFromLabel(label, date);

/** O rótulo do Notion para a regra, entre as opções que existem lá. */
export function labelFor(code: string | null, options: string[]): string | null {
  const r = readRepeat(code);
  const pick = (pattern: RegExp) => options.find((o) => pattern.test(o)) ?? null;
  if (!r) return null;
  if (r.unit === "d") return pick(/^di[áa]ri|^daily/i);
  if (r.unit === "m") return pick(/mensal|monthly/i);
  return (r.every === 2 ? pick(/quinzenal|biweekly/i) : null) ?? pick(/semanal|weekly/i);
}

const mondayOf = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));
const weeksBetween = (from: string, to: string) => Math.round((Date.parse(`${mondayOf(to)}T00:00:00Z`) - Date.parse(`${mondayOf(from)}T00:00:00Z`)) / (7 * 86_400_000));

function monthDate(year: number, month: number, wanted: number) {
  // Dia 31 num mês de 30 dias cai no último dia.
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(wanted, last))).toISOString().slice(0, 10);
}

/** A ocorrência seguinte, depois desse dia. */
export function nextOccurrence(code: string, after: string): string | null {
  const r = readRepeat(code);
  if (!r) return null;
  if (r.unit === "d") return addDays(after, r.every);
  if (r.unit === "s") {
    for (let i = 1; i <= 7 * r.every + 7; i++) {
      const candidate = addDays(after, i);
      if (r.weekdays.includes(weekdayOf(candidate)) && weeksBetween(after, candidate) % r.every === 0) return candidate;
    }
    return null;
  }
  const [year, month] = after.split("-").map(Number);
  const same = monthDate(year, month - 1, r.monthDay);
  return same > after ? same : monthDate(year, month - 1 + r.every, r.monthDay);
}

/** A primeira ocorrência nesse dia ou depois, contando a partir de uma que já passou. */
export function occurrenceFrom(code: string, anchor: string, target: string): string | null {
  let date: string | null = anchor;
  for (let i = 0; date !== null && date < target && i < 1000; i++) date = nextOccurrence(code, date);
  return date;
}

/** O primeiro dia da regra a partir de hoje: onde nasce uma tarefa nova que repete. */
export function firstOccurrence(code: string, today: string): string | null {
  const r = readRepeat(code);
  if (!r) return null;
  if (r.unit === "d") return today;
  if (r.unit === "s") return r.weekdays.includes(weekdayOf(today)) ? today : nextOccurrence(`s:${r.weekdays.join(",")}`, today);
  const [year, month] = today.split("-").map(Number);
  const same = monthDate(year, month - 1, r.monthDay);
  return same >= today ? same : monthDate(year, month, r.monthDay);
}

/** "todo dia", "segunda, quarta e sexta", "a cada 2 semanas, na segunda", "todo dia 10". */
export function describeRepeat(code: string | null): string | null {
  const r = readRepeat(code);
  if (!r) return null;
  if (r.unit === "d") return r.every === 1 ? "todo dia" : `a cada ${r.every} dias`;
  if (r.unit === "m") return r.every === 1 ? `todo dia ${r.monthDay}` : `a cada ${r.every} meses, no dia ${r.monthDay}`;
  const days = WEEK_ORDER.filter((d) => r.weekdays.includes(d));
  let text: string;
  if (days.length === 7) text = "todo dia";
  else if (days.length === 5 && WORKDAYS.every((d) => days.includes(d))) text = "dias úteis";
  else if (days.length === 2 && days.includes(6) && days.includes(0)) text = "fim de semana";
  else if (days.length === 1) text = `${days[0] === 0 || days[0] === 6 ? "todo" : "toda"} ${WEEKDAYS[days[0]]}`;
  else text = joinList(days.map((d) => WEEKDAYS[d]));
  if (r.every === 1) return text;
  const on = days.length === 1 ? `${days[0] === 0 || days[0] === 6 ? "no" : "na"} ${WEEKDAYS[days[0]]}` : text;
  return `a cada ${r.every} semanas, ${on}`;
}

const COUNT: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15 };
const countOf = (said: string) => (/^\d+$/.test(said) ? Number(said) : (COUNT[said] ?? null));
const WEEKDAY_WORDS: [RegExp, number][] = [
  [/\bdom(?:ingos?)?\b/, 0],
  [/\bseg(?:unda)?s?(?:-feiras?)?\b/, 1],
  [/\bter(?:ca)?s?(?:-feiras?)?\b/, 2],
  [/\bqua(?:rta)?s?(?:-feiras?)?\b/, 3],
  [/\bqui(?:nta)?s?(?:-feiras?)?\b/, 4],
  [/\bsex(?:ta)?s?(?:-feiras?)?\b/, 5],
  [/\bsab(?:ados?)?\b/, 6],
];

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

/**
 * A regra dita em português. `date` é o dia da tarefa, para "toda semana" e "todo mês".
 * Devolve null para "não repete" e undefined quando não deu para entender.
 */
export function parseRepeat(said: string, date: string): string | null | undefined {
  const text = plain(said);
  if (!text) return undefined;
  if (/^(?:nenhuma?|nao repete|sem repeti|unica|tirar|remover|parar)/.test(text)) return null;
  if (/\bdias? uteis\b|\b(?:de )?segunda a sexta\b/.test(text)) return "s:1,2,3,4,5";
  if (/\bfi(?:m|ns) de semana\b/.test(text)) return "s:0,6";

  const monthDayAt = text.match(/\b(?:todo )?dia (\d{1,2})(?: de cada mes| de todo mes|\b)/);
  const monthDay = monthDayAt && Number(monthDayAt[1]) >= 1 && Number(monthDayAt[1]) <= 31 ? Number(monthDayAt[1]) : null;
  const every = text.match(/\ba cada (\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze) (dias?|semanas?|mes(?:es)?)\b/);
  const weekdays = WEEKDAY_WORDS.filter(([pattern]) => pattern.test(text)).map(([, d]) => d);
  const n = every ? countOf(every[1]) : 1;
  if (!n || n < 1) return undefined;

  if (every?.[2].startsWith("dia")) return n === 1 ? "d" : n === 7 ? `s:${weekdayOf(date)}` : n <= 99 ? `d/${n}` : undefined;
  if (every?.[2].startsWith("semana")) {
    const code = repeatCode({ unit: "s", every: Math.min(n, 9), weekdays: weekdays.length ? weekdays : [weekdayOf(date)], monthDay: 0 });
    return n <= 9 ? code : undefined;
  }
  if (every?.[2].startsWith("mes")) return n <= 12 ? repeatCode({ unit: "m", every: n, weekdays: [], monthDay: monthDay ?? dayOfMonth(date) }) : undefined;

  if (/\bquinzena|quinzenal/.test(text)) return `s/2:${weekdays[0] ?? weekdayOf(date)}`;
  if (monthDay !== null && /\b(?:todo )?dia \d|\bmes\b|mensal/.test(text)) return `m:${monthDay}`;
  if (/\btodo mes\b|\bmensal/.test(text)) return `m:${dayOfMonth(date)}`;
  if (weekdays.length > 0) return repeatCode({ unit: "s", every: 1, weekdays, monthDay: 0 });
  if (/\btoda semana\b|\bsemanal/.test(text)) return `s:${weekdayOf(date)}`;
  if (/\btodo(?:s os)? dias?\b|\bdiari/.test(text)) return "d";
  return undefined;
}

/**
 * Trecho de repetição dentro de um pedido ("academia toda segunda e quarta às 18h"):
 * um grupo de captura, para tirar do título.
 */
const DAY_WORD = String.raw`(?:seg(?:unda)?|ter(?:[çc]a)?|qua(?:rta)?|qui(?:nta)?|sex(?:ta)?|s[áa]b(?:ado)?|dom(?:ingo)?)s?(?:-feiras?)?`;
export const REPEAT_SOURCE = String.raw`((?:toda|todo|todas as|todos os|[àa]s|aos|nas|nos) ${DAY_WORD}(?:(?:,\s*|\s+e\s+)${DAY_WORD})*|todos os dias|todo dia(?! \d)|diariamente|dias [úu]teis|de segunda a sexta|(?:nos|aos) fins de semana|todo fim de semana|a cada (?:\d+|um|uma|dois|duas|tr[êe]s|quatro|cinco|seis|sete|oito|nove|dez|quinze) (?:dias?|semanas?|m[êe]s(?:es)?)|toda semana|semanalmente|quinzenalmente|todo m[êe]s|mensalmente|todo dia \d{1,2}(?: de cada m[êe]s)?)`;
