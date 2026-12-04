/** Texto para ser falado: quebra em frases e troca símbolos que a voz lê mal. */

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "A", "A e B", "A, B e C". */
export const joinList = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;

/** 5.51 → "5 reais e 51 centavos". */
export function spokenMoney(value: number) {
  const total = Math.round(value * 100);
  const reais = Math.floor(total / 100);
  const centavos = total % 100;
  const main = plural(reais, "real", "reais");
  return centavos === 0 ? main : `${main} e ${plural(centavos, "centavo", "centavos")}`;
}

/** Tira marcação e emojis que um modelo às vezes devolve. */
export function cleanText(text: string) {
  return text
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/[*_`#]+/g, "")
    .replace(/\p{Extended_Pictographic}|‍|️/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Versão para a voz: "R$ 5,51" → "5 reais e 51 centavos", "59%" → "59 por cento". */
export function speakable(text: string) {
  return cleanText(text)
    .replace(/R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?(\s*(?:trilh[õo]es|trilh[ãa]o|bilh[õo]es|bilh[ãa]o|milh[õo]es|milh[ãa]o|mil\b))?/gi, (_, int: string, dec: string | undefined, scale: string | undefined) => {
      const whole = int.replace(/\./g, "");
      if (scale) return `${whole}${dec ? `,${dec}` : ""}${scale}${/mil$/i.test(scale) ? "" : " de"} reais`;
      return spokenMoney(Number(`${whole}.${(dec ?? "0").padEnd(2, "0")}`));
    })
    .replace(/\b(queda|baixa|recuo|perda) de -(?=\d)/gi, "$1 de ")
    .replace(/\b(\d{2})\/(\d{2})(?:\/\d{4})?\b/g, (all, d: string, m: string) => {
      const month = MONTHS[Number(m) - 1];
      return month && Number(d) >= 1 && Number(d) <= 31 ? `${Number(d) === 1 ? "primeiro" : Number(d)} de ${month}` : all;
    })
    .replace(/(\d{1,2} de \p{L}+) à (?=\d|primeiro)/gu, "$1 a ")
    .replace(/(\d)\s*%/g, "$1 por cento")
    .replace(/(\d)\s*°\s*C?/g, "$1 graus")
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h: string, m: string) => (m === "00" ? `${Number(h)} horas` : `${Number(h)} e ${m}`))
    .replace(/\b(\d{1,2})h(\d{2})\b/g, (_, h: string, m: string) => (m === "00" ? `${h} horas` : `${h} e ${m}`))
    .replace(/\b(\d{1,2})h\b/g, "$1 horas")
    .replace(/\b1º/g, "primeiro")
    .replace(/\b1ª/g, "primeira")
    .replace(/\bkm\/h\b/g, "quilômetros por hora")
    .replace(/\bkm\b/g, "quilômetros")
    .replace(/["“”«»]/g, "");
}

const NUMBER_WORDS = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];

/** Números do texto que não aparecem nos dados: sinal de que a IA inventou algo. */
export function inventedNumbers(text: string, data: string) {
  const known = new Set((data.match(/\d+/g) ?? []).map(Number));
  const words = new Set(data.toLowerCase().match(/\p{L}+/gu) ?? []);
  NUMBER_WORDS.forEach((word, n) => words.has(word) && known.add(n));
  if (words.has("duas")) known.add(2);
  if (words.has("uma") || words.has("primeira") || words.has("primeiro")) known.add(1);
  return (text.match(/\d+/g) ?? []).map(Number).filter((n) => !known.has(n));
}

const SENTENCE_END = /([.!?…]+["”']?)(?=\s+(?:["“]?[\p{Lu}\d]))/gu;

/** Quebra em frases curtas, para a legenda e para a voz começar logo. */
export function splitSentences(text: string): string[] {
  return cleanText(text)
    .replace(SENTENCE_END, "$1\n")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Junta pedaços de texto e entrega as frases conforme elas se completam. */
export class SentenceBuffer {
  private buffer = "";

  push(chunk: string): string[] {
    this.buffer += chunk;
    const parts = this.buffer.replace(SENTENCE_END, "$1\n").split("\n");
    this.buffer = parts.pop() ?? "";
    return parts.map(cleanText).filter(Boolean);
  }

  flush(): string[] {
    const rest = cleanText(this.buffer);
    this.buffer = "";
    return rest ? [rest] : [];
  }
}
