import type { DashboardData, NewsCard, NewsTopic, PersonalTask } from "@/@types/dashboard";
import { joinList, spokenMoney } from "@/utils/speech-text";
import { buildDayPlan, dayLoad, durationLabel, reasonSentence } from "@/lib/focus/plan";
import { newsFor } from "./facts";
import { NEWS_TOPICS } from "@/lib/news/topics";
import { sectionOf, type SectionId, type StepId, topicOf } from "./steps";
import { headline, inline, pick, RAIN_LIKELY, spokenClock, spokenTasks, spokenTitle } from "./story";

/**
 * Roteiro escrito por regra, para quando o modelo não dá conta de costurar
 * assuntos (um pequeno inventa causas para ligar uma coisa à outra). Cada parte
 * diz o que importa e termina com a deixa da próxima. As frases mudam com os
 * dados e com o dia, e nenhuma afirma nada que não esteja neles.
 */

const isOpen = (t: PersonalTask) => t.statusGroup !== "done";
const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
const lower = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
const percent = (n: number) => `${Math.abs(n).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por cento`;

const HOOKS: Record<SectionId, string[]> = {
  nucleo: [],
  clima: [],
  agenda: [
    "O céu não marca hora com ninguém. Já as pessoas, sim.",
    "Lá fora está resolvido. Aqui dentro, quem manda é o relógio.",
    "Esse tempo não se negocia. O seu, até certo ponto.",
    "Quanto ao seu tempo, há quem já tenha reservado uma parte.",
  ],
  tarefas: [
    "O que sobra do relógio já tem candidato.",
    "Nos intervalos cabe trabalho, como de costume.",
    "Resta decidir o que fazer com as horas livres. Tenho uma sugestão.",
    "E há coisas que só andam se você empurrar.",
  ],
  semana: [
    "O que não couber hoje não desaparece: muda de dia.",
    "O calendário, previdente, já guardou lugar para o resto.",
    "Convém espiar o que vem logo atrás.",
  ],
  email: [
    "Enquanto isso, escreveram para você.",
    "E, como silêncio é artigo de luxo, escreveram para você.",
    "Há também quem prefira cobrar por escrito.",
    "Nem tudo, porém, está no calendário: parte chega por carta.",
  ],
  mercado: [
    "Disso você dá conta. Do próximo assunto, ninguém dá.",
    "Passemos ao que não depende de nós: o dinheiro.",
    "Lá fora, o humor é outro, e tem cotação.",
  ],
  noticias: ["Basta de nós. Vejamos o que o mundo aprontou."],
  motivacao: [
    "O mundo segue sem pedir licença. Voltemos ao seu.",
    "Basta de mundo. De volta à sua mesa.",
    "De tudo isso, o que depende de você é bem menos, felizmente.",
    "O mundo já teve a vez dele. Agora é a sua.",
  ],
};

/** Quando a próxima parte não tem o que a deixa comum promete. */
const QUIET: Partial<Record<SectionId, string[]>> = {
  agenda: ["Sobre compromissos, serei breve.", "Quanto ao relógio, boas notícias para quem aprecia silêncio."],
  email: ["A correspondência, por sua vez, merece uma linha."],
};

/** A próxima parte tem algo a dizer? */
function hasNews(step: StepId, data: DashboardData, now: Date) {
  if (step === "email") return data.email.unread > 0;
  if (step !== "agenda") return true;
  const plan = buildDayPlan(data, now);
  return plan.meeting !== null || plan.next !== null;
}

const NEWS_HOOKS: Record<NewsTopic, string[]> = {
  economia: [
    "Todo número tem uma história por trás, ou ao menos uma desculpa.",
    "A cotação é o sintoma; a história vem a seguir.",
    "E o bolso tem mais assunto do que o câmbio.",
  ],
  politica: [
    "E onde há dinheiro, há quem decida sobre ele.",
    "Das contas para quem as assina.",
    "Contas, como se sabe, costumam terminar em Brasília.",
  ],
  tecnologia: [
    "Enquanto os homens deliberam, as máquinas avançam.",
    "Saiamos dos gabinetes para os laboratórios.",
    "Longe dos palanques, a conversa é entre máquinas.",
  ],
  games: [
    "Nem toda tela, porém, foi feita para trabalhar.",
    "E há quem use tanta potência só para se divertir.",
    "Para descansar a vista, o único lugar em que perder vidas é rotina.",
  ],
};

/** A deixa, sem repetir palavras do que acabou de ser dito. */
/**
 * As deixas de sempre supõem a ordem de sempre ("o céu não marca hora" só
 * serve depois do clima). Quando a ordem muda com o dia, estas servem.
 */
function hooksAfter(from: StepId | undefined, next: StepId): string[] | null {
  if (!from) return null;
  const a = sectionOf(from);
  const b = sectionOf(next);
  if (b === "agenda" && a !== "clima")
    return ["Quanto ao seu tempo, há quem já tenha reservado uma parte.", "Há também quem conte com a sua presença hoje.", "E o relógio já tem dono em alguns horários."];
  if (b === "tarefas" && a !== "agenda") return ["E há coisas que só andam se você empurrar.", "Resta o que depende só de você.", "Agora, o que ninguém vai fazer no seu lugar."];
  if (b === "clima") return ["Antes de sair, convém olhar pela janela.", "E tudo isso acontece debaixo de algum céu.", "Resta saber com que tempo."];
  if (b === "mercado" && a === "noticias") return ["Do noticiário para o bolso.", "E, para fechar a volta pelo mundo, o dinheiro.", "Resta ver como o dinheiro passou o dia."];
  if (topicOf(next) === "economia" && a !== "mercado") return HOOKS.noticias;
  return null;
}

/** A deixa para `next`; `from` é a parte que está terminando. */
export function hookTo(next: StepId | undefined, data: DashboardData, now: Date, said = "", from?: StepId): string | null {
  if (!next) return null;
  const topic = topicOf(next);
  const usual = hooksAfter(from, next) ?? (topic ? NEWS_HOOKS[topic] : HOOKS[sectionOf(next)]);
  const options = hasNews(next, data, now) ? usual : (QUIET[sectionOf(next)] ?? usual);
  return options.length > 0 ? pick(options, data.today, `deixa:${next}`, said) : null;
}

function weather(data: DashboardData): string[] {
  const w = data.weather;
  if (!w) return [];
  const now = `${w.temperature} graus`;
  const sky = w.description;
  const tomorrow = w.week[1];
  const say = (options: string[]) => [pick(options, data.today, "clima")];

  if (w.today.rainChance >= RAIN_LIKELY) {
    const p = `${w.today.rainChance} por cento`;
    return say([
      `${capital(now)} e ${sky}, por enquanto. O guarda-chuva está convocado: a chance de chuva hoje é de ${p}.`,
      `Não se deixe levar pelos ${now}: a chuva tem ${p} de chance de aparecer, e raramente avisa duas vezes.`,
      `Faz ${now}, com ${sky}. Há ${p} de chance de chuva, de modo que o guarda-chuva vai com você.`,
    ]);
  }
  if (tomorrow && tomorrow.rainChance >= RAIN_LIKELY + 10) {
    const p = `${tomorrow.rainChance} por cento`;
    return say([
      `${capital(now)} e ${sky}. Aproveite: amanhã a chuva tem ${p} de chance de aparecer.`,
      `Hoje, ${sky} e ${now}. A conta pode vir amanhã, com ${p} de chance de chuva.`,
      `O dia de hoje colabora, com ${now} e ${sky}. O de amanhã, com ${p} de chance de chuva, promete menos.`,
    ]);
  }
  if (w.today.max >= 33) {
    return say([
      `${capital(now)} agora, com máxima de ${w.today.max}. A água será a colega mais solicitada do dia.`,
      `Faz ${now} e vai a ${w.today.max}. Sugiro sombra, e não é figura de linguagem.`,
    ]);
  }
  if (w.today.rainChance >= 30) {
    return say([
      `Faz ${now}, com ${sky}. Há ${w.today.rainChance} por cento de chance de chuva: pouco para cancelar, bastante para lembrar.`,
      `${capital(now)} e ${sky}. A chuva, com ${w.today.rainChance} por cento de chance, ainda não se decidiu.`,
    ]);
  }
  return say([
    `${capital(now)}, ${sky}, e nenhum pretexto para remarcar nada.`,
    `${capital(sky)} e ${now}: o tempo, ao menos, não pretende atrapalhar.`,
    `Faz ${now}, com ${sky}. Desse lado, nenhuma surpresa.`,
  ]);
}

function agenda(data: DashboardData, now: Date): string[] {
  const plan = buildDayPlan(data, now);
  const { meeting } = plan;
  const later = plan.timeline.flatMap((i) => (i.kind === "event" && i.start > plan.now ? [i] : []));
  const allDay = data.agenda.filter((m) => m.allDay).map((m) => spokenTitle(m.title));
  const lines: string[] = [];
  if (allDay.length) lines.push(`O dia todo, ${joinList(allDay)}.`);

  const list = joinList(later.slice(0, 3).map((i) => `${spokenTitle(i.event.title)}, às ${spokenClock(i.start)}`));
  if (meeting && later.length > 0) {
    lines.push(`${spokenTitle(meeting.title)} segura você até as ${spokenClock(meeting.end)}. Depois vem ${list}.`);
  } else if (meeting) {
    lines.push(
      pick(
        [
          `${spokenTitle(meeting.title)} segura você até as ${spokenClock(meeting.end)}. Dali em diante, a agenda se cala.`,
          `Até as ${spokenClock(meeting.end)}, quem manda é ${spokenTitle(meeting.title)}. Depois, o dia volta a ser seu.`,
          `${spokenTitle(meeting.title)} vai até as ${spokenClock(meeting.end)}, e é o último compromisso de hoje.`,
        ],
        data.today,
        "agenda",
      ),
    );
  } else if (later.length > 0) {
    const free = later[0].start - plan.now;
    const first = `${spokenTitle(later[0].event.title)}, às ${spokenClock(later[0].start)}`;
    lines.push(
      free >= 45
        ? pick(
            [
              `Você tem ${durationLabel(free)} até ${first}.`,
              `O próximo a contar com você é ${first}. Até lá, ${durationLabel(free)} são suas.`,
              `São ${durationLabel(free)} de sossego, e então ${first}.`,
            ],
            data.today,
            "agenda",
          )
        : `Falta pouco para ${first}.`,
    );
    const others = later.slice(1, 3).map((i) => `${spokenTitle(i.event.title)}, às ${spokenClock(i.start)}`);
    if (others.length) lines.push(`Na sequência, ${joinList(others)}.`);
  } else {
    lines.push(
      data.agenda.some((m) => !m.allDay)
        ? pick(["Os compromissos de hoje já ficaram para trás.", "Ninguém mais conta com você hoje, ao menos oficialmente."], data.today, "agenda")
        : pick(["Ninguém marcou hora com você hoje. Convém não espalhar.", "A agenda está em branco, o que raramente dura."], data.today, "agenda"),
    );
  }
  if (data.conflictIds.length) lines.push("Há dois compromissos disputando o mesmo horário, e um deles vai perder.");
  const previous = data.previousMeetings[0];
  if (previous) {
    const title = spokenTitle(previous.title);
    lines.push(
      previous.pending.length > 0
        ? pick([`Para ${title}, um lembrete da última vez: ficou pendente ${lowerFirst(previous.pending[0], namesIn(data, []))}.`, `Da última vez, em ${title}, ficou uma pendência: ${lowerFirst(previous.pending[0], namesIn(data, []))}.`], data.today, "anterior")
        : `Da última vez, em ${title}, ficou decidido: ${lowerFirst(previous.decisions[0], namesIn(data, []))}.`,
    );
  }
  return lines;
}

function tasks(data: DashboardData, now: Date): string[] {
  const { today, overdue } = data.tasks;
  const open = today.filter(isOpen);
  const plan = buildDayPlan(data, now);
  const { focus } = plan;
  if (!focus) {
    if (today.length && !open.length) return [pick(["Tudo o que era de hoje está feito. Um acontecimento.", "A lista de hoje acabou antes do dia. Anotado."], data.today, "tarefas")];
    return open.length + overdue.length > 0
      ? [`Há ${spokenTasks(open.length + overdue.length)} em aberto, mas o tempo que resta não é bom para começar nenhuma.`]
      : ["Nenhuma tarefa marcada para hoje."];
  }

  const title = inline(focus.task.title);
  const reason = lower(reasonSentence(focus.reasons)).replace(/\.$/, "");
  const lines = [
    pick(
      focus.optional
        ? [`Nada é para hoje. Se quiser adiantar algo, sugiro ${title}.`]
        : [
            `Eu começaria por ${title}: ${reason}.`,
            `Se me permite, ${title} vem antes do resto: ${reason}.`,
            `Primeiro da fila, ${title}: ${reason}.`,
          ],
      data.today,
      "tarefas",
    ),
  ];
  const others = [...overdue, ...open].filter((t) => t.key !== focus.task.key);
  if (others.length > 0) {
    const named = others.slice(0, 2).map((t) => inline(t.title));
    const rest = others.length - named.length;
    lines.push(
      pick(
        [
          `Atrás: ${joinList(named)}${rest > 0 ? `, e mais ${rest}` : ""}.`,
          `${others.length === 1 ? "Aguarda" : "Aguardam"} a vez ${joinList(named)}${rest > 0 ? `, e mais ${rest}` : ""}.`,
        ],
        data.today,
        "fila",
      ),
    );
  }
  const late = overdue.filter((t) => t.key !== focus.task.key).length;
  if (late > 1) lines.push(`Das que esperam, ${late === 2 ? "duas" : late} já estão atrasadas, e não fazem segredo disso.`);
  const load = dayLoad(plan);
  if (load.unplaced.length > 0) {
    lines.push(
      pick(
        [
          `Somando tudo, são cerca de ${durationLabel(load.minutes)}, e não cabe tudo: ${inline(load.unplaced[0].title)} dificilmente sai hoje.`,
          `A conta não fecha: são umas ${durationLabel(load.minutes)} de tarefas para o tempo que resta, e ${inline(load.unplaced[0].title)} fica de fora.`,
        ],
        data.today,
        "carga",
      ),
    );
  } else if (load.minutes >= 30 && !focus.optional) {
    lines.push(pick([`Somando tudo, cerca de ${durationLabel(load.minutes)}, e o dia comporta.`, `São umas ${durationLabel(load.minutes)} de trabalho, e cabem no dia.`], data.today, "carga"));
  }
  return lines;
}

function week(data: DashboardData): string[] {
  const rest = data.week.slice(1);
  const name = (i: number) => (i === 0 ? "amanhã" : rest[i].weekdayLong);
  const on = (i: number) => (i === 0 ? "amanhã" : `${/^(sábado|domingo)/.test(rest[i].weekdayLong) ? "no" : "na"} ${rest[i].weekdayLong}`);
  const counts = rest.map((d) => d.tasks.filter(isOpen).length);
  const top = counts.indexOf(Math.max(...counts));
  const due = rest.findIndex((d) => d.deadlines.some(isOpen));
  const lines: string[] = [];
  if (counts[top] > 1) {
    lines.push(
      pick(
        [`${capital(name(top))} promete ser o dia mais cheio, com ${spokenTasks(counts[top])}.`, `O peso da semana cai ${on(top)}: ${spokenTasks(counts[top])} no mesmo dia.`],
        data.today,
        "semana",
      ),
    );
  }
  if (due >= 0) {
    const task = rest[due].deadlines.find(isOpen)!;
    lines.push(
      pick(
        [`O prazo mais próximo é ${on(due)}: ${inline(task.title)}.`, `Há um prazo sem direito a apelação: ${inline(task.title)}, ${on(due)}.`],
        data.today,
        "prazo",
      ),
    );
  }
  if (lines.length === 0 && counts[top] > 0) lines.push(`Por ora, só ${name(top)} tem algo marcado.`);
  return lines;
}

function market(data: DashboardData): string[] {
  const quotes = data.quotes ?? [];
  const usd = quotes.find((q) => q.code === "USD");
  const lines: string[] = [];
  if (usd) {
    const value = spokenMoney(usd.value);
    const pct = usd.changePct ?? 0;
    lines.push(
      Math.abs(pct) < 0.3
        ? pick(
            [`O dólar está em ${value} e quase não saiu do lugar, o que em certas épocas já é boa educação.`, `O dólar segue em ${value}, quieto. Desconfio, mas registro.`],
            data.today,
            "dolar",
          )
        : pick(
            [`O dólar ${pct > 0 ? "subiu" : "caiu"} ${percent(pct)} hoje e está em ${value}.`, `O dólar anda em ${value}, com ${pct > 0 ? "alta" : "queda"} de ${percent(pct)} no dia.`],
            data.today,
            "dolar",
          ),
    );
  }
  const mover = quotes
    .filter((q) => q.code !== "USD" && Math.abs(q.changePct ?? 0) >= 1)
    .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))[0];
  if (mover) {
    const move = `${(mover.changePct ?? 0) > 0 ? "alta" : "queda"} de ${percent(mover.changePct ?? 0)}`;
    const label = mover.label.toLowerCase();
    lines.push(pick([`Quem perdeu a compostura foi o ${label}, com ${move}.`, `Já o ${label} teve um dia mais agitado: ${move}.`], data.today, "mexeu"));
  }
  return lines;
}

/** "segundo o g1", "segundo a Agência Brasil". */
const sourceName = (source: string) => `${/^(ag[êe]ncia|folha|veja|exame)/i.test(source) ? "a" : "o"} ${source}`;

/** Minúscula só em artigo, para não estragar nome próprio. */
const midSentence = (text: string) => (/^(O|A|Os|As|Um|Uma)\s/.test(text) ? lower(text) : text);

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);

/** A mesma história contada por dois sites. */
function sameStory(a: NewsCard, b: NewsCard) {
  const x = wordsOf(a.title);
  const y = wordsOf(b.title);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= 2 && shared / Math.min(x.size, y.size) >= 0.4;
}

/** As notícias que valem ser faladas: cada história uma vez só, em toda a apresentação. */
function tellable(step: StepId, data: DashboardData): NewsCard[] {
  const told: NewsCard[] = [];
  for (const topic of NEWS_TOPICS) {
    const fresh: NewsCard[] = [];
    for (const n of newsFor(data, `noticias:${topic}`)) if (![...told, ...fresh].some((t) => sameStory(t, n))) fresh.push(n);
    if (topic === topicOf(step)) return fresh;
    told.push(...fresh);
  }
  return [];
}

const SECOND: ((text: string, said: string) => string)[] = [
  (text, said) => `E não é só: ${text}, ${said}.`,
  (text, said) => `No mesmo noticiário, ${text}, ${said}.`,
  (text, said) => `${capital(said)}, ${text}.`,
  (text, said) => `Divide a atenção com outra: ${text}, ${said}.`,
];

function news(step: StepId, data: DashboardData, summaries: Record<string, string>): string[] {
  const order = NEWS_TOPICS.indexOf(topicOf(step)!);
  return tellable(step, data).map((n, i, all) => {
    const text = (summaries[n.id] ?? n.title).replace(/[.!…]+$/, "");
    const said = `segundo ${sourceName(n.source)}`;
    if (i === 0) return `${text}, ${said}.`;
    // O conector muda de um tema para o outro; a fonte não se repete.
    const same = all[i - 1].source === n.source;
    return same ? `O mesmo site conta que ${midSentence(text)}.` : SECOND[(order + i + Number(data.today.slice(-2))) % SECOND.length](midSentence(text), said);
  });
}

const ENCOURAGE = [
  "Comece antes de se sentir pronto. A vontade costuma chegar atrasada.",
  "Um trecho feito hoje vale mais que o plano inteiro de amanhã.",
  "Não precisa ficar brilhante. Precisa sair da sua cabeça e ir para a mesa.",
  "Faça a primeira versão sem pena. A segunda existe para isso.",
  "Vinte minutos de atenção inteira rendem mais que uma tarde dividida.",
  "O difícil já tem nome. Daqui em diante, é só trabalho.",
  "Quando terminar, descanse sem culpa. É a parte que mais se esquece.",
  "Ninguém vê o esforço do meio do caminho. Eu vejo, e faço as contas.",
  "Uma coisa bem feita hoje já muda a conversa de amanhã.",
];

function closing(data: DashboardData, now: Date): string[] {
  const main = headline(data, now);
  const call = main
    ? pick(
        [
          `No fim das contas, tudo volta ao começo: ${main}. O resto é paisagem.`,
          `De tanta coisa dita, guarde a primeira: ${main}.`,
          `Se o dia só permitir um acerto, que seja nisto: ${main}.`,
        ],
        data.today,
        "fecho",
      )
    : pick(
        ["Um dia sem incêndios é o melhor para plantar alguma coisa. Escolha uma só.", "Hoje ninguém apressa você. Use isso antes que percebam."],
        data.today,
        "fecho",
      );
  return [call];
}

/** Sem a frase estoica, o encerramento usa uma destas. */
export const encouragement = (data: DashboardData) => pick(ENCOURAGE, data.today, "animo");

/**
 * Primeira letra minúscula, para o texto seguir depois de um conectivo ou de dois-pontos.
 * Fica maiúscula a palavra que é sigla, tem maiúscula no meio (TrendsIA) ou aparece com
 * maiúscula no meio de uma frase de `context`: aí é nome próprio.
 */
const ARTICLE = /^(a|o|as|os|um|uma|uns|umas)$/i;

function lowerFirst(text: string, context = "") {
  const word = text.match(/^\p{L}+/u)?.[0];
  if (!word || /\p{Lu}/u.test(word.slice(1)) || !/^\p{Lu}/u.test(word)) return text;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Artigo nunca é nome próprio, mesmo que apareça depois de dois-pontos numa manchete.
  if (!ARTICLE.test(word) && new RegExp(`[\\p{Ll},;:]\\s+${escaped}(?!\\p{L})`, "u").test(context)) return text;
  return `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/** Onde procurar nomes próprios: o que foi dito e os títulos do dia. */
const namesIn = (data: DashboardData, lines: string[]) =>
  [...lines, ...data.news.map((n) => `${n.title}. ${n.excerpt}`), ...data.agenda.map((m) => `de ${m.title}`), ...data.tasks.open.map((t) => `de ${t.title}`)].join(" ");

/** Já começa ligando: não precisa de outro conectivo. */
const LINKED = /^(e|mas|enquanto|aliás|já|por (falar|outro|fim)|lá fora|depois|então|agora|além|ainda|com isso|para fechar|antes de|olhando|mais para)\b/i;

/** Conectivos para abrir uma parte, pelo que vem. Nenhum anuncia a seção. */
const CONNECTIVES: Partial<Record<SectionId | "outra-noticia", string[]>> = {
  // Sem repetir as deixas que entregam a vez a estas partes ("resta saber com que tempo", "quanto ao relógio").
  clima: ["Do lado de fora,", "Lá fora,"],
  agenda: ["Dito isso,", "Antes que eu esqueça,"],
  tarefas: ["Dito isso,", "Na prática,"],
  semana: ["Olhando um pouco adiante,", "Mais para frente,"],
  mercado: ["Lá fora,", "Enquanto isso,"],
  noticias: ["Enquanto isso, no mundo,", "Lá fora,", "Longe da sua mesa,"],
  "outra-noticia": ["Enquanto isso,", "Em outra frente,", "Aliás,", "Mudando de assunto,", "Já em outro canto,"],
  motivacao: ["Para fechar,", "Antes de deixar você ir,", "Por fim,"],
};

/** Os que só fazem sentido depois de uma parte certa ("com o tempo resolvido" vem depois do clima). */
function connectivesFor(step: StepId, previous: StepId): string[] | undefined {
  const a = sectionOf(previous);
  const b = sectionOf(step);
  if (topicOf(step) && topicOf(previous)) return CONNECTIVES["outra-noticia"];
  if (b === "agenda" && a === "clima") return ["Com o tempo resolvido,", "Dito isso,"];
  if (b === "tarefas" && a === "agenda") return ["Por falar em tempo,", "Com a agenda assim,", "Quanto ao que depende de você,"];
  if (b === "mercado" && a === "noticias") return ["Enquanto isso,", "Por sinal,"];
  return CONNECTIVES[b];
}

/** Em metade das passagens, mais ou menos: o sorteio muda de um dia para o outro. */
const CONNECTIVE_SHARE = 0.5;

/**
 * Às vezes, um conectivo no começo da parte, ligando à anterior. Fica de fora depois da
 * abertura e dos e-mails, que já entregam a vez, e quando a fala já começa ligando.
 */
export function withConnective(step: StepId, previous: StepId | undefined, lines: string[], data: DashboardData): string[] {
  if (!previous || previous === "nucleo" || previous === "email" || lines.length === 0 || LINKED.test(lines[0])) return lines;
  const options = connectivesFor(step, previous);
  if (!options) return lines;
  let seed = 0;
  for (const char of `${data.today}:${step}`) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  if ((seed % 100) / 100 >= CONNECTIVE_SHARE) return lines;
  return [`${pick(options, data.today, `conectivo:${step}`)} ${lowerFirst(lines[0], namesIn(data, lines))}`, ...lines.slice(1)];
}

/** A parte, com a deixa para a próxima. `summaries`: resumos das notícias, por id. */
export function weave(step: StepId, next: StepId | undefined, data: DashboardData, now: Date, summaries: Record<string, string> = {}): string[] {
  const body = (): string[] => {
    switch (sectionOf(step)) {
      case "clima":
        return weather(data);
      case "agenda":
        return agenda(data, now);
      case "tarefas":
        return tasks(data, now);
      case "semana":
        return week(data);
      case "mercado":
        return market(data);
      case "noticias":
        return news(step, data, summaries);
      case "motivacao":
        return closing(data, now);
      default:
        return [];
    }
  };
  const lines = body();
  const hook = hookTo(next, data, now, lines.join(" "), step);
  return [...lines, ...(hook ? [hook] : [])];
}
