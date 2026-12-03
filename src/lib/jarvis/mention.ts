/**
 * O Jarvis já citou este item? Serve para a tela mostrar a tarefa ou a reunião
 * quando ela é dita, e não antes. Compara palavras de 3 letras ou mais, sem
 * acento: um título de uma palavra precisa dela; os outros, de duas.
 */

const STOPWORDS = new Set(["para", "com", "das", "dos", "uma", "uns", "umas", "que", "por", "sem", "sobre", "entre", "nos", "nas", "aos", "pela", "pelo", "the", "and", "ate"]);

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const wordsOf = (text: string) => (plain(text).match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !STOPWORDS.has(w));

/** "revisar" e "revisão" contam como a mesma palavra: basta o começo bater. */
const same = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5));

export function mentioned(title: string, said: string): boolean {
  const own = [...new Set(wordsOf(title))];
  if (own.length === 0 || !said) return false;
  const heard = wordsOf(said);
  const hits = own.filter((w) => heard.some((h) => same(w, h))).length;
  return hits >= Math.min(2, own.length);
}

/** A fala tocou no que não cabe no dia. */
export const talksAboutFit = (said: string) => /\bn[aã]o cabe|\bcabem?\b|\bsobra|\bfica(m)? para\b/.test(plain(said));
