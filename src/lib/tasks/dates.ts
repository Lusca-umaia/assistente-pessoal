/** Datas ditas em português: "sexta", "dia 10", "10/12", "daqui a 3 dias". */

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const WEEKDAY_LABELS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const COUNT: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, dez: 10, quinze: 15 };

export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** "hoje", "amanhã", "sexta-feira" ou "10 de dezembro". */
export function dateLabel(date: string, today: string) {
  const distance = daysBetween(today, date);
  if (distance === 0) return "hoje";
  if (distance === 1) return "amanhã";
  if (distance > 1 && distance < 7) return WEEKDAY_LABELS[weekdayOf(date)];
  const [year, month, day] = date.split("-").map(Number);
  return `${day === 1 ? "primeiro" : day} de ${MONTHS[month - 1]}${year !== Number(today.slice(0, 4)) ? ` de ${year}` : ""}`;
}

/** Trecho de data, para usar dentro de outras expressões (um grupo de captura). */
export const DATE_SOURCE =
  "(hoje|amanh[ãa]|depois de amanh[ãa]|(?:nest[ae] |n[ao] |o |a )?(?:pr[óo]xim[ao] )?(?:segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:[- ]feira)?(?: que vem)?|semana que vem|pr[óo]xima semana|fim de semana|final de semana|daqui a (?:\\d{1,2}|um|uma|dois|duas|tr[êe]s|quatro|cinco|seis|sete|dez|quinze) (?:dias?|semanas?)|(?:o )?dia \\d{1,2}(?: d[eo] [a-zç]+)?|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?|\\d{1,2} de (?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro))";

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

/** Monta a data se ela existir no calendário. */
function build(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

export function parseDate(said: string, today: string): string | null {
  const text = plain(said);
  const [year, month] = today.split("-").map(Number);

  if (text === "hoje") return today;
  if (text === "amanha") return addDays(today, 1);
  if (text === "depois de amanha") return addDays(today, 2);
  if (/semana que vem|proxima semana/.test(text) && !WEEKDAYS.some((d) => text.includes(plain(d)))) return addDays(today, (8 - weekdayOf(today)) % 7 || 7);
  if (/f(im|inal) de semana/.test(text)) return addDays(today, (6 - weekdayOf(today) + 7) % 7 || 7);

  const ahead = text.match(/daqui a (\w+) (dia|semana)/);
  if (ahead) {
    const n = Number(ahead[1]) || COUNT[ahead[1]];
    return n ? addDays(today, ahead[2] === "semana" ? n * 7 : n) : null;
  }

  const weekday = WEEKDAYS.findIndex((d) => new RegExp(`\\b${plain(d)}`).test(text));
  // O mesmo dia da semana de hoje quer dizer daqui a sete dias.
  if (weekday >= 0) return addDays(today, (weekday - weekdayOf(today) + 7) % 7 || 7);

  const slash = text.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (slash) {
    const explicit = slash[3] ? Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]) : null;
    const date = build(explicit ?? year, Number(slash[2]), Number(slash[1]));
    return date && !explicit && date < today ? build(year + 1, Number(slash[2]), Number(slash[1])) : date;
  }

  const day = text.match(/(\d{1,2})(?: d[eo] ([a-z]+))?/);
  if (!day) return null;
  if (day[2]) {
    const named = MONTHS.findIndex((m) => plain(m) === day[2]);
    if (named < 0) return null;
    const date = build(year, named + 1, Number(day[1]));
    return date && date < today ? build(year + 1, named + 1, Number(day[1])) : date;
  }
  // "dia 10": o próximo dia 10.
  for (let i = 0; i < 12; i++) {
    const total = month - 1 + i;
    const date = build(year + Math.floor(total / 12), (total % 12) + 1, Number(day[1]));
    if (date && date >= today) return date;
  }
  return null;
}

const NUMBER_WORDS: Record<string, number> = { uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };

/** Duração dita, em minutos: "40 minutos", "1h30", "1,5 hora", "uma hora e meia", "meia hora". Null se não for uma. */
export function parseMinutes(said: string): number | null {
  const text = plain(said).replace(/\s+/g, " ").trim();
  if (/^meia hora$/.test(text)) return 30;
  if (/^\d+$/.test(text)) return Number(text);
  const words = text.replace(/\b(uma|um|duas|dois|tres|quatro|cinco|seis)\b/g, (w) => String(NUMBER_WORDS[w]));
  const hours = words.match(/^(\d+(?:[.,]\d+)?)\s*h(?:oras?|rs?)?(?:\s*(?:e\s*)?(meia|\d+)\s*(?:min(?:utos?)?)?)?$/);
  if (hours) {
    const rest = hours[2] === "meia" ? 30 : hours[2] ? Number(hours[2]) : 0;
    return Math.round(Number(hours[1].replace(",", ".")) * 60 + rest);
  }
  const minutes = words.match(/^(\d+)\s*min(?:utos?|s)?$/);
  return minutes ? Number(minutes[1]) : null;
}

/** Trecho de duração no meio de uma frase: "leva 40 minutos", "de 2 horas". */
export const DURATION_SOURCE = String.raw`((?:\d+(?:[.,]\d+)?|uma|um|duas|dois|tr[eê]s|quatro)\s*h(?:oras?|rs?)?(?:\s*(?:e\s*)?(?:meia|\d+\s*(?:min(?:utos?)?)?))?|\d+\s*min(?:utos?|s)?|meia hora)`;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Hora dita, como "HH:MM": "18h", "18:30", "7h15", "às 7 da noite", "meio-dia".
 * Null se não for uma hora.
 */
export function parseTime(said: string): string | null {
  const text = plain(said)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:as|a partir das|pelas|por volta das|das)\s+/, "");
  if (/^meio[- ]dia$/.test(text)) return "12:00";
  const match = text.match(/^(\d{1,2})(?:\s*(?::|h)\s*(\d{2}))?\s*(?:h(?:oras?|rs?)?)?(?:\s+(?:da|de)\s+(manha|tarde|noite))?$/);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  if ((match[3] === "tarde" || match[3] === "noite") && hour < 12) hour += 12;
  if (hour > 23 || minute > 59) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

/**
 * Hora no meio de uma frase, só quando é claramente hora: "18h", "18:30", "18 horas",
 * "7 da noite", "meio-dia". Um número solto ("as 3 tarefas") não conta.
 */
export const TIME_SOURCE = String.raw`(\d{1,2}\s*(?::\s*\d{2}|h(?:\s*\d{2}|oras?|rs?)?)(?:\s+(?:da|de)\s+(?:manh[ãa]|tarde|noite))?|\d{1,2}\s+(?:da|de)\s+(?:manh[ãa]|tarde|noite)|meio[- ]dia)`;

/** "18:30" → 1110 (minutos desde a meia-noite). */
export const minutesOfTime = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
