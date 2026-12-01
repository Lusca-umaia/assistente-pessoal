import type { PersonalTask } from "@/services/dashboard/types";
import type { ArrangeScope } from "@/services/tasks/arrange";

/**
 * Comandos falados ou escritos para o Jarvis. São reconhecidos por regra, não
 * pela IA: um comando que muda uma tarefa não pode depender de interpretação.
 * O que não é comando vira pergunta para o chat.
 */

export type DrawerId = "clima" | "mercado" | "email" | "noticias";

export type Command =
  /** `target` null: a tarefa em foco. `strict`: é comando mesmo sem achar a tarefa. */
  | { type: "complete"; target: string | null; strict: boolean }
  | { type: "postpone"; target: string | null; date: string; label: string; strict: boolean }
  | { type: "swap" }
  | { type: "undo" }
  | { type: "open"; drawer: DrawerId }
  | { type: "close" }
  | { type: "go"; path: string; label: string }
  | { type: "sync" }
  | { type: "replay" }
  | { type: "next" }
  | { type: "resume" }
  | { type: "quiet" }
  | { type: "closing" }
  /** Sugerir dias no calendário. */
  | { type: "arrange"; scope: ArrangeScope; area: string | null }
  | { type: "place"; target: string | null }
  /** Só vale com o fechamento do dia aberto. */
  | { type: "confirm" }
  | { type: "help" };

/** Minúsculas, sem acento nem pontuação. */
export const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const OPENING = /^(?:(?:ei|oi|ok|entao|agora|jarvis|me|por favor|por gentileza|voce pode|pode|quero|eu quero|preciso)\s+)+/;
const ENDING = /\s+(?:por favor|por gentileza|jarvis|pra mim|para mim|agora|ai)$/;

const DRAWERS: [RegExp, DrawerId][] = [
  [/\b(noticias?|noticiario|manchetes?)\b/, "noticias"],
  [/\b(clima|tempo|previsao)\b/, "clima"],
  [/\b(mercado|cotac\w+|dolar|euro|bitcoin)\b/, "mercado"],
  [/\b(e ?mails?|gmail|caixa de entrada)\b/, "email"],
];

const PAGES: [RegExp, string, string][] = [
  [/\bvoz\b/, "/ajustes/voz", "as opções de voz"],
  [/\b(inteligencia|gemini)\b/, "/ajustes/inteligencia", "as opções de inteligência"],
  [/\b(perfil|cadastro)\b/, "/ajustes/perfil", "o seu perfil"],
  [/\b(ajustes|configuracoes|integracoes|conexoes)\b/, "/ajustes", "os ajustes"],
  [/\b(reuniao|reunioes|historico)\b/, "/reunioes", "as reuniões"],
  [/\bareas\b/, "/tarefas?ver=areas", "as tarefas por área"],
  [/\bsem (data|dia)\b/, "/tarefas?ver=sem-data", "as tarefas sem data"],
  [/\brecorrentes\b/, "/tarefas?ver=recorrentes", "as recorrentes"],
  [/\b(tarefas|semana|proximos dias|planejar|planejamento)\b/, "/tarefas", "as suas tarefas"],
];

const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const WEEKDAY_LABELS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const DATE_PATTERN = new RegExp(
  `\\s*\\b(?:para|pra|pro|ate)?\\s*(?:a|o)?\\s*(?:proxim[ao]\\s+)?(depois de amanha|amanha|semana que vem|proxima semana|(?:${WEEKDAYS.join("|")})(?: feira)?(?: que vem)?)$`,
);

/** Tira a data do fim da frase: "relatorio para sexta" → "relatorio" e a data. */
function splitDate(text: string, today: string) {
  const match = text.match(DATE_PATTERN);
  if (!match) return null;
  const rest = text.slice(0, match.index).trim();
  const said = match[1];

  if (said === "amanha") return { rest, date: addDays(today, 1), label: "amanhã" };
  if (said === "depois de amanha") return { rest, date: addDays(today, 2), label: "depois de amanhã" };

  const current = new Date(`${today}T00:00:00Z`).getUTCDay();
  const nextWeek = /semana/.test(said);
  const wanted = nextWeek ? 1 : WEEKDAYS.findIndex((d) => said.startsWith(d));
  // O mesmo dia da semana de hoje quer dizer daqui a sete dias.
  const date = addDays(today, (wanted - current + 7) % 7 || 7);
  return { rest, date, label: WEEKDAY_LABELS[wanted] };
}

const ARTICLES = /^(?:(?:a|o|as|os|essa|esta|esse|este|isso|tarefa|de|do|da|foco|atual|minha|meu)(?:\s+|$))+/;

/** "a tarefa de metodos" → "metodos"; "essa" → null (a tarefa em foco). */
function target(text: string) {
  const rest = text.replace(ARTICLES, "").trim();
  return rest || null;
}

/** "cria uma área Saúde", "apaga a área Saúde", "ordena as áreas": leva para a tela das áreas, com o nome já escrito. */
function areaCommand(text: string): Command | null {
  const match = text
    .trim()
    .replace(/[.!?]+$/, "")
    .match(/^(?:jarvis[\s,]+)?(cri[ae]r?|adicion[ae]r?|nova|apag(?:a|ar|ue)|exclu[ií]r?|remov(?:e|er|a)|edit(?:a|ar|e)|gerenci(?:a|ar|e)|(?:re)?orden(?:a|ar|e)|prioriz(?:a|ar|e)|mud(?:a|ar|e)(?=\s+a (?:ordem|prioridade) d))\s+(?:a ordem d|a prioridade d)?(?:uma\s+|a\s+|as\s+|minhas\s+)?(?:nova\s+)?([áa]reas?|frentes?)(?:\s+(?:chamada|de nome)?\s*(.*))?$/i);
  if (!match) return null;
  const name = /^(cri|adicion|nova)/i.test(match[1]) ? (match[3] ?? "").trim() : "";
  const query = name ? `&nova=${encodeURIComponent(name.charAt(0).toUpperCase() + name.slice(1))}` : "";
  return { type: "go", path: `/tarefas?ver=areas&editar=1${query}`, label: "as áreas. Confira na tela e confirme por lá" };
}

export function parseCommand(text: string, today: string): Command | null {
  const area = areaCommand(text);
  if (area) return area;

  let said = normalize(text).replace(OPENING, "");
  while (ENDING.test(said)) said = said.replace(ENDING, "");
  if (!said) return null;

  // Voz e apresentação
  if (/^(para|pare|parar|chega|silencio|quieto|cala a boca|fica quieto|para de falar|pare de falar)$/.test(said)) return { type: "quiet" };
  if (/^(continua|continue|continuar|retoma|retomar|segue|pode continuar)( a apresentacao)?$/.test(said)) return { type: "resume" };
  if (/^(pula|pular|pule|proxima secao|avanca|avancar)( (essa|esta|a) (secao|parte))?$/.test(said)) return { type: "next" };
  if (/^(repete|repetir|repita|refaz|recomeca|recomecar|reinicia)( (a|o))? (apresentacao|briefing)$/.test(said)) return { type: "replay" };
  if (/^(desfaz|desfazer|desfaca|volta atras|cancela isso)( isso| essa)?$/.test(said)) return { type: "undo" };
  if (/^(ajuda|comandos|o que voce (sabe|pode) fazer|quais (sao )?os comandos|lista de comandos)$/.test(said)) return { type: "help" };
  if (/^(sincroniza|sincronizar|sincronize|atualiza|atualizar|atualize)( tudo| o notion| a agenda| as tarefas)?$/.test(said)) return { type: "sync" };

  // Fechamento do dia (antes de "finaliza", que conclui tarefa)
  if (/^(fecha|fechar|feche|encerra|encerrar|encerre|finaliza|finalizar|finalize|termina|terminar|termine|vamos (fechar|encerrar)|faz|fazer|faca|abre|mostra)( o)? ((fechamento|resumo) do )?dia$|^fechamento do dia$/.test(said)) return { type: "closing" };
  if (/^(confirma|confirmar|confirme|confirmo|confirmado|pode (fechar|confirmar|mudar)|sim|sim pode|isso|pode|esta bom( assim)?|ta bom( assim)?|perfeito)$/.test(said)) return { type: "confirm" };

  // Calendário (antes de "remarca X", que muda uma tarefa só)
  if (/^(remarca|remarcar|remarque|reagenda|reagendar|reorganiza|reorganizar|distribui|distribuir|encaixa|encaixar)( todas)?( as)?( tarefas?)? (atrasadas|que ficaram para tras)( .*)?$/.test(said)) return { type: "arrange", scope: "overdue", area: null };
  if (/^(organiza|organizar|organize|reorganiza|reorganizar|reorganize|planeja|planejar|planeje|arruma|arrumar)( a| o| minha| meu)*( semana| calendario| tarefas| agenda de tarefas)$/.test(said)) return { type: "arrange", scope: "week", area: null };
  if (/^(encaixa|encaixar|encaixe|distribui|distribuir|distribua|marca|marcar)( todas)?( as)? tarefas sem (data|dia)( .*)?$/.test(said)) return { type: "arrange", scope: "undated", area: null };
  const byArea = said.match(/^(?:organiza|organizar|distribui|distribuir|encaixa|encaixar|planeja|planejar)\s+(?:as |os )?(?:tarefas|trabalhos|coisas|entregas)\s+(?:d[aeo]|em|n[ao])\s+(.+?)(?:\s+(?:que estao )?sem (?:dia|data))?(?:\s+(?:nos proximos dias|na semana|nesta semana|no calendario))?$/);
  if (byArea) return { type: "arrange", scope: "undated", area: byArea[1] };
  const place = said.match(/^(?:encaixa|encaixar|encaixe)\s+(.*?)(?:\s+(?:no calendario|na semana|na agenda|em algum dia))?$/);
  if (place) return { type: "place", target: target(place[1]) };

  // Tarefa em foco
  if (/^(troca|trocar|troque)( (de|a|essa|esta))*( (tarefa|foco))?$|^(outra|proxima)( tarefa)?$/.test(said)) return { type: "swap" };

  const marked = said.match(/^marca(?:r)?\s+(.*?)\s*como\s+(?:feit[ao]|concluid[ao]|pront[ao])$/);
  if (marked) return { type: "complete", target: target(marked[1]), strict: true };
  if (/^(feito|feita|pronto|concluido|concluida|ja fiz|ja terminei|terminei|acabei|finalizei)$/.test(said)) {
    return { type: "complete", target: null, strict: true };
  }
  const done = said.match(/^(conclui|conclua|concluir|finaliza|finalize|finalizar)(?:\s+(.*))?$/);
  if (done) return { type: "complete", target: target(done[2] ?? ""), strict: true };
  const loose = said.match(/^(?:ja )?(terminei|acabei|finalizei|fiz)\s+(.*)$/);
  if (loose) return { type: "complete", target: target(loose[2]), strict: false };

  const later = said.match(/^(adia|adiar|adie|remarca|remarcar|remarque|empurra|empurrar)(?:\s+(.*))?$/);
  if (later) {
    const when = splitDate(` ${later[2] ?? ""}`, today) ?? { rest: later[2] ?? "", date: addDays(today, 1), label: "amanhã" };
    return { type: "postpone", target: target(when.rest.trim()), date: when.date, label: when.label, strict: true };
  }
  const move = said.match(/^(passa|passar|passe|joga|jogar|muda|mudar|mude|deixa|deixar|deixe)\s+(.*)$/);
  const when = move && splitDate(` ${move[2]}`, today);
  if (when) return { type: "postpone", target: target(when.rest.trim()), date: when.date, label: when.label, strict: false };

  // Telas
  if (/^(fecha|fechar|feche|esconde|esconder|recolhe)( (isso|tudo|a|o|as|os|noticias|clima|mercado|emails?|e mails?|semana|painel|gaveta))*$/.test(said)) return { type: "close" };
  const show = said.match(/^(mostra|mostrar|mostre|abre|abrir|abra|exibe|exibir|ver|vai para|vai pra|ir para|quero ver)(?: me)?\s+(.*)$/);
  // Pedido curto: "mostra as notícias" abre; "mostra as notícias sobre o dólar de ontem" é pergunta.
  if (show && show[2].split(" ").length <= 5 && !/\b(sobre|de ontem|quem|quando|por que)\b/.test(show[2])) {
    for (const [pattern, path, label] of PAGES) if (pattern.test(show[2])) return { type: "go", path, label };
    for (const [pattern, drawer] of DRAWERS) if (pattern.test(show[2])) return { type: "open", drawer };
  }
  return null;
}

const NUMBERS: Record<string, string> = { um: "1", uma: "1", dois: "2", duas: "2", tres: "3", quatro: "4", cinco: "5", seis: "6", sete: "7", oito: "8", nove: "9", dez: "10" };
const STOPWORDS = new Set(["a", "o", "as", "os", "de", "do", "da", "dos", "das", "e", "em", "no", "na", "para", "pra", "com", "tarefa", "um", "uma"]);

/** Palavras que identificam; os números valem mesmo curtos. */
function tokens(text: string) {
  const words = normalize(text).split(" ").map((w) => NUMBERS[w] ?? w);
  const useful = words.filter((w) => !STOPWORDS.has(w));
  return useful.length ? useful : words;
}

function commonPrefix(a: string, b: string) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i;
}

/** Mesma palavra, aceitando flexões ("correção" e "correções"). */
const same = (a: string, b: string) =>
  a === b || (!/\d/.test(a + b) && commonPrefix(a, b) >= Math.max(4, 0.6 * Math.max(a.length, b.length)));

const ORDINALS: [RegExp, number][] = [
  [/^(a |o )?primeir[ao]$/, 0],
  [/^(a |o )?segund[ao]$/, 1],
  [/^(a |o )?(terceir[ao]|ultim[ao])$/, 2],
];

/** Resposta a "qual delas?": pelo nome ou pela ordem. */
export function chooseTask(said: string, options: PersonalTask[]): PersonalTask | null {
  const text = normalize(said);
  const ordinal = ORDINALS.find(([pattern]) => pattern.test(text));
  if (ordinal) return options[Math.min(ordinal[1], options.length - 1)] ?? null;
  const match = findTask(said, options);
  return match.kind === "one" ? match.task : null;
}

export const isRefusal = (said: string) => /^(nenhum[ao]?|nao|deixa|deixa pra la|esquece|cancela)( delas)?$/.test(normalize(said));

type TaskMatch = { kind: "one"; task: PersonalTask } | { kind: "many"; tasks: PersonalTask[] } | { kind: "none" };

/** Acha a tarefa pelo que foi dito. Na dúvida entre duas, devolve as duas em vez de escolher. */
export function findTask(said: string, tasks: PersonalTask[]): TaskMatch {
  const wanted = tokens(said);
  const scored = tasks
    .map((task) => {
      const title = tokens(task.title);
      const hits = wanted.filter((w) => title.some((t) => same(w, t))).length;
      return { task, score: hits / wanted.length, exact: normalize(task.title) === normalize(said) };
    })
    .filter((s) => s.score >= 0.6)
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score);

  if (scored.length === 0) return { kind: "none" };
  if (scored[0].exact) return { kind: "one", task: scored[0].task };
  const best = scored.filter((s) => s.score === scored[0].score);
  return best.length === 1 ? { kind: "one", task: best[0].task } : { kind: "many", tasks: best.map((s) => s.task) };
}
