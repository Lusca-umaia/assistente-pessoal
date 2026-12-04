import type { DashboardData, PersonalTask } from "@/@types/dashboard";
import { joinList, plural, spokenMoney } from "@/utils/speech-text";
import { spokenUnread } from "@/utils/unread";
import { buildDayPlan, clockLabel, dayLoad, durationLabel, minutesOfDay, reasonSentence } from "@/lib/focus/plan";
import { dateLabel } from "@/lib/tasks/dates";
import { factsFor, greetingFor, newsFor } from "./facts";
import { sectionOf, type StepId, topicOf } from "./steps";

/**
 * O fio da apresentação: o que vale dizer em cada parte e o que liga uma à
 * seguinte. Os números completos já estão na tela; aqui fica só o que importa.
 * As ligações são fatos, calculados por regra; a IA escreve a frase.
 */

const isOpen = (t: PersonalTask) => t.statusGroup !== "done";

/** Palavras que, repetidas em seguida, soam mal. */
const contentWords = (text: string) => new Set(text.toLowerCase().match(/\p{L}{4,}/gu) ?? []);

/**
 * Escolha que varia de um dia para o outro, mas não muda ao recarregar a página.
 * Com `avoid`, prefere a opção que não repete palavras do que acabou de ser dito.
 */
export function pick(options: string[], date: string, salt: string, avoid = ""): string {
  let seed = 0;
  for (const char of date + salt) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  const rotated = options.map((_, i) => options[(seed + i) % options.length]);
  if (!avoid) return rotated[0];
  const said = contentWords(avoid);
  const repeats = (text: string) => [...contentWords(text)].filter((w) => said.has(w)).length;
  return rotated.reduce((best, option) => (repeats(option) < repeats(best) ? option : best));
}

const FEMININE = ["nenhuma", "uma", "duas", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez"];

/** "duas tarefas": a voz lê "2 tarefas" como "dois". */
export const spokenTasks = (n: number) => `${FEMININE[n] ?? n} ${n === 1 ? "tarefa" : "tarefas"}`;

/** Título no meio da frase: "Entregar relatório" vira "entregar relatório". */
export const inline = (title: string) => {
  const text = spokenTitle(title);
  return /^\p{Lu}\p{Ll}+(ar|er|ir|or)\b/u.test(text) ? `${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
};

export const RAIN_LIKELY = 60;
const HOT = 33;
/** Variação do dia que vale ser contada, em %. */
export const BIG_MOVE = 1;

/** 16:30 → "16h30"; 16:00 → "16h". */
export const spokenClock = (minutes: number) => clockLabel(minutes).replace(/^0/, "").replace(":00", "h").replace(":", "h");

const SMALL = /^(de|da|do|das|dos|e|em|no|na|para|com|a|o)$/i;

/** Título para ser falado: sem anos, códigos e CAIXA ALTA. */
export function spokenTitle(title: string) {
  const clean = title
    .replace(/\s*[-–]?\s*\b20\d\d([./-]\d{1,4})?\b/g, "")
    .replace(/\s*[-–]\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (clean.length < 6 || clean !== clean.toUpperCase()) return clean || title;
  return clean
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.test(w) ? w : w.length <= 3 ? w.toUpperCase() : `${w.charAt(0).toUpperCase()}${w.slice(1)}`))
    .join(" ");
}

function weatherStory(data: DashboardData) {
  const w = data.weather;
  if (!w) return [];
  const tomorrow = w.week[1];
  const facts = [`Agora em ${w.city}: ${w.temperature} graus, ${w.description}. Máxima de ${w.today.max}.`];
  if (w.today.rainChance >= RAIN_LIKELY) facts.push(`O que importa: chuva provável hoje, ${w.today.rainChance} por cento.`);
  else if (tomorrow && tomorrow.rainChance >= RAIN_LIKELY + 10) facts.push(`Chance de chuva hoje: ${w.today.rainChance}%. O que importa: amanhã ela sobe para ${tomorrow.rainChance}%.`);
  else if (w.today.max >= HOT) facts.push("O que importa: o calor.");
  else facts.push(`Chance de chuva hoje: ${w.today.rainChance}%. Nada que mude os planos: uma frase basta.`);
  return facts;
}

/** O que ficou da última vez de cada compromisso que vem pela frente. Só para quem pode ler reuniões. */
function previousStory(data: DashboardData) {
  return data.previousMeetings.slice(0, 2).map((p) => {
    const parts = [
      p.decisions.length > 0 && `ficou decidido: ${p.decisions.join("; ")}`,
      p.pending.length > 0 && `ficou pendente: ${p.pending.join("; ")}`,
    ].filter(Boolean);
    return `Na reunião anterior de "${p.title}" (${dateLabel(p.date, data.today)}), ${parts.join(". E ")}.`;
  });
}

function agendaStory(data: DashboardData, now: Date, withMeetings: boolean) {
  const plan = buildDayPlan(data, now);
  const later = plan.timeline.flatMap((i) => (i.kind === "event" && i.start > plan.now ? [i] : []));
  const allDay = data.agenda.filter((m) => m.allDay).map((m) => m.title);
  const facts: string[] = [];
  if (allDay.length) facts.push(`O dia todo: ${joinList(allDay)}.`);
  if (plan.meeting) facts.push(`Acontecendo agora: ${plan.meeting.title}, até ${spokenClock(plan.meeting.end)}.`);
  if (later.length) {
    facts.push(`Ainda hoje: ${joinList(later.slice(0, 3).map((i) => `${i.event.title}, às ${spokenClock(i.start)}`))}${later.length > 3 ? `, e mais ${later.length - 3}` : ""}.`);
    const free = later[0].start - (plan.meeting?.end ?? plan.now);
    if (free >= 30) facts.push(`Tempo livre antes de ${later[0].event.title}: ${durationLabel(free)}.`);
  } else facts.push(plan.meeting ? "Depois disso, a agenda fica livre." : data.agenda.length ? "Os compromissos de hoje já terminaram." : "Nenhum compromisso hoje.");
  if (data.conflictIds.length) facts.push("Há compromissos com horários que se sobrepõem.");
  if (withMeetings) facts.push(...previousStory(data));
  return facts;
}

function taskStory(data: DashboardData, now: Date) {
  const { today, overdue } = data.tasks;
  const open = today.filter(isOpen);
  const plan = buildDayPlan(data, now);
  const { focus } = plan;
  const load = dayLoad(plan);
  const facts: string[] = [];
  if (overdue.length) facts.push(`${plural(overdue.length, "tarefa atrasada", "tarefas atrasadas")}.`);
  if (open.length) facts.push(`${plural(open.length, "tarefa", "tarefas")} para hoje.`);
  else if (today.length) facts.push("Tudo o que estava planejado para hoje já foi concluído.");
  else if (!overdue.length) facts.push("Nenhuma tarefa marcada para hoje.");
  if (focus) {
    facts.push(`${focus.optional ? "Para adiantar" : "Por onde começar"}: ${focus.task.title}. ${reasonSentence(focus.reasons)}`);
    const others = [...overdue, ...open].filter((t) => t.key !== focus.task.key).slice(0, 2);
    if (others.length) facts.push(`Na fila: ${joinList(others.map((t) => t.title))}.`);
  }
  if (load.minutes > 0) facts.push(`As de hoje e as atrasadas somam cerca de ${durationLabel(load.minutes)}.`);
  if (load.unplaced.length) facts.push(`Não cabem hoje, pelo tempo livre e pelo seu limite: ${joinList(load.unplaced.slice(0, 3).map((t) => t.title))}.`);
  else if (load.minutes > 0) facts.push("Tudo cabe no dia.");
  return facts;
}

function weekStory(data: DashboardData) {
  const rest = data.week.slice(1);
  const busiest = rest
    .map((d) => ({ d, open: d.tasks.filter(isOpen).length }))
    .sort((a, b) => b.open - a.open)[0];
  const deadlines = rest.flatMap((d, i) => d.deadlines.filter(isOpen).map((t) => `${t.title}, ${i === 0 ? "amanhã" : d.weekdayLong}`));
  const facts: string[] = [];
  if (busiest && busiest.open > 0) facts.push(`Dia mais cheio: ${busiest.d.weekdayLong}, com ${plural(busiest.open, "tarefa", "tarefas")}.`);
  if (deadlines.length) facts.push(`Prazos mais próximos: ${joinList(deadlines.slice(0, 3))}.`);
  return facts;
}

function marketStory(data: DashboardData) {
  const quotes = data.quotes ?? [];
  const usd = quotes.find((q) => q.code === "USD");
  const facts: string[] = [];
  const change = (pct: number | null | undefined) =>
    pct == null || Math.abs(pct) < 0.1 ? "parado no dia" : `${pct > 0 ? "em alta" : "em queda"} de ${Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por cento no dia`;
  if (usd) facts.push(`Dólar a ${spokenMoney(usd.value)}, ${change(usd.changePct)}.`);
  // Só fala das outras quando há o que contar.
  const mover = quotes
    .filter((q) => q.code !== "USD" && Math.abs(q.changePct ?? 0) >= BIG_MOVE)
    .sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))[0];
  if (mover) facts.push(`Quem se mexeu: ${mover.label.toLowerCase()}, ${change(mover.changePct)}.`);
  else facts.push("O resto, sem novidade: não cite.");
  return facts;
}

/** A coisa que define o dia. Abre a apresentação e volta no encerramento. */
export function headline(data: DashboardData, now: Date): string | null {
  const { overdue, today } = data.tasks;
  const plan = buildDayPlan(data, now);
  const dueToday = today.filter((t) => isOpen(t) && t.dueDate === data.today);
  if (dueToday.length) return dueToday.length === 1 ? `${inline(dueToday[0].title)}, que vence hoje` : `${spokenTasks(dueToday.length)} que vencem hoje`;
  if (plan.meeting) return `${spokenTitle(plan.meeting.title)}, que está acontecendo agora`;
  if (plan.next && plan.next.start - plan.now <= 120) return `${spokenTitle(plan.next.title)}, às ${spokenClock(plan.next.start)}`;
  if (overdue.length) return overdue.length === 1 ? `${inline(overdue[0].title)}, que ficou para trás` : `${spokenTasks(overdue.length)} que ficaram para trás`;
  if (plan.next) return `${spokenTitle(plan.next.title)}, às ${spokenClock(plan.next.start)}`;
  if (data.weather && data.weather.today.rainChance >= RAIN_LIKELY) return "a chuva, que deve aparecer";
  return null;
}

/** Material de uma parte, já filtrado. */
/** `withMeetings`: o modelo pode ler o que foi dito nas reuniões. */
export function storyFacts(step: StepId, data: DashboardData, now: Date, withMeetings = true): string[] {
  switch (sectionOf(step)) {
    case "clima":
      return weatherStory(data);
    case "agenda":
      return agendaStory(data, now, withMeetings);
    case "tarefas":
      return taskStory(data, now);
    case "semana":
      return weekStory(data);
    case "mercado":
      return marketStory(data);
    case "motivacao": {
      const main = headline(data, now);
      const { focus } = buildDayPlan(data, now);
      return [
        main ? `O que define o dia: ${main}.` : "O dia está livre de urgências.",
        ...(focus && !focus.optional ? [`Por onde começar: ${focus.task.title}.`] : []),
      ];
    }
    default:
      return factsFor(step, data, now);
  }
}

/** De onde vem a deixa de `from` para `to`, com os dados que as duas dividem. */
export function linkBetween(from: StepId, to: StepId, data: DashboardData, now: Date): string {
  const a = sectionOf(from);
  const b = sectionOf(to);
  const plan = buildDayPlan(data, now);
  const firstNews = topicOf(to) ? newsFor(data, to)[0]?.title : undefined;

  if (topicOf(from) && topicOf(to)) {
    return `de uma notícia para a outra, sem dizer o tema: ache o contraste ou uma palavra em comum com "${firstNews ?? ""}", sem criar relação de causa.`;
  }
  if (a === "clima" && b === "agenda") {
    const next = plan.meeting ?? plan.next;
    return next ? `do tempo lá fora para ${next.title}, que é o que tira a pessoa (ou não) do lugar.` : "o tempo está dado; já a agenda deixa o dia livre.";
  }
  if (b === "agenda") {
    const next = plan.meeting ?? plan.next;
    return next ? `do que fazer para quem espera pela pessoa: ${next.title}.` : "a agenda, ao menos, deixa o dia livre.";
  }
  if (b === "clima") {
    const rain = data.weather && data.weather.today.rainChance >= RAIN_LIKELY;
    return `do que está marcado para o que não se marca: o tempo lá fora${rain ? ", que promete chuva" : ""}.`;
  }
  if (b === "tarefas") {
    const { focus } = plan;
    if (a !== "agenda") return focus ? `do que não depende da pessoa para o que depende: ${focus.task.title}.` : "do que não depende da pessoa para o que ficou marcado.";
    if (plan.meeting && focus) return `o que vem depois de ${plan.meeting.title}: ${focus.task.title}.`;
    if (plan.next && focus) return `o espaço até ${plan.next.title} é onde cabe ${focus.task.title}.`;
    return focus ? `com a agenda assim, sobra lugar para ${focus.task.title}.` : "com a agenda assim, vale olhar o que ficou marcado.";
  }
  if (b === "semana") return "o que não couber hoje cai nos próximos dias.";
  if (b === "email") return "parte do que vem pela frente chega pela caixa de entrada.";
  if (a === "email") return `da caixa de entrada para o mundo lá fora${b === "mercado" ? ", começando pelo dinheiro" : ""}.`;
  if (a === "mercado" && topicOf(to) === "economia") return `do câmbio para o noticiário do dinheiro, sem dizer que um explica o outro: "${firstNews ?? ""}".`;
  if (b === "mercado") return a === "noticias" ? "do noticiário para o dinheiro, sem dizer que um explica o outro." : "do que depende da pessoa para o que não depende: o mercado.";
  if (b === "noticias") return `do dia da pessoa para o noticiário: "${firstNews ?? ""}".`;
  if (b === "motivacao") return "de volta da rua para a mesa da pessoa: feche o círculo com o que define o dia. Uma frase de um estoico vem logo depois.";
  return "ligue pelo que as duas partes têm em comum.";
}

function hour(data: DashboardData, now: Date) {
  return Math.floor(minutesOfDay(now, data.timeZone) / 60);
}

/** A primeira frase de cada seção, anunciada pela abertura sem citar o nome dela. */
const HANDOFF: Partial<Record<string, string[]>> = {
  clima: ["Antes, um olhar pela janela.", "Comecemos pelo que não se negocia: o tempo.", "Primeiro, o que o céu decidiu."],
  agenda: ["Vejamos quem já reservou o seu tempo.", "Comecemos por quem conta com a sua presença."],
  tarefas: ["Vamos ao que depende só de você.", "Comecemos pela parte que não se resolve sozinha."],
  semana: ["Vale olhar um pouco adiante."],
  email: ["Comecemos pela correspondência."],
  mercado: ["Comecemos pelo humor do mercado."],
  noticias: ["Vejamos o que o mundo aprontou."],
};

export function opening(data: DashboardData, next: StepId | undefined, now: Date): string[] {
  const { today } = data;
  const greeting = `${greetingFor(hour(data, now))}${data.address ? `, ${data.address}` : ""}.`;
  const main = headline(data, now);
  const when = data.todayLabel.charAt(0).toUpperCase() + data.todayLabel.slice(1);

  const body = main
    ? pick(
        [
          `${when}, e o dia gira em torno de uma coisa: ${main}.`,
          `${when}. Se for para lembrar de uma coisa só, que seja esta: ${main}.`,
          `Entre tudo o que há em ${data.todayLabel}, um ponto manda nos outros: ${main}.`,
        ],
        today,
        "abertura",
      )
    : pick(
        [
          `${when}, e nada grita por atenção. Convém aproveitar, é raro.`,
          `${when}. Nenhuma urgência à vista, o que por si só já é notícia.`,
          `${when}, com a casa em ordem. Vejamos por quanto tempo.`,
        ],
        today,
        "abertura",
      );
  const handoff = next && HANDOFF[sectionOf(next)];
  return [greeting, body, ...(handoff ? [pick(handoff, today, "deixa")] : [])];
}

/** Como a correspondência entra na conversa e entrega a vez. */
export function emailFrame(data: DashboardData, next: StepId | undefined, { useful, told, read }: { useful: number; told: number; read: number }) {
  const only = told < useful ? ` Conto ${told === 1 ? "o principal" : `os ${told} principais`}.` : "";
  const { today } = data;
  const unread = spokenUnread(data.email.unread);
  const start =
    useful === 0
      ? pick(
          [`A caixa de entrada, ao menos, está dócil: ${unread}, e nenhum dos ${read} que li pede nada de você.`, `Na correspondência, ${unread} e nenhuma exigência nos ${read} mais recentes. Anotado como milagre.`],
          today,
          "email",
        )
      : pick(
          [
            `A caixa de entrada também quer uma parte do seu dia: ${unread}. Li os ${read} mais recentes e separei ${useful === 1 ? "o único que importa" : `os ${useful} que importam`}.`,
            `Na correspondência, ${unread}; a maior parte é ruído. Dos ${read} que li, ${useful === 1 ? "um merece" : `${useful} merecem`} a sua atenção.`,
            `Chegaram ${unread}, e tomei a liberdade de ler ${read}. ${useful === 1 ? "Sobrou um" : `Sobraram ${useful}`}.`,
          ],
          today,
          "email",
        );
  const end =
    next === undefined
      ? "O resto pode esperar."
      : sectionOf(next) === "mercado"
        ? pick(["O resto pode esperar. O mercado, nem tanto.", "O resto pode esperar; já o dinheiro tem pressa."], today, "fim-email")
        : pick(["O resto pode esperar. O mundo lá fora, não.", "Isso é o que pedem de você. Agora, o que o mundo fez sem pedir nada."], today, "fim-email");
  return { start: start + only, end };
}

/** O destaque cabe numa olhada: até tantas palavras e caracteres. */
export const HIGHLIGHT_LIMIT = { words: 5, chars: 32 };

const money = (value: number) => `R$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (pct: number) => `${pct > 0 ? "+" : "−"}${Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;

/**
 * O que fica projetado em letras grandes enquanto o Jarvis fala de uma parte:
 * o número ou o nome que importa nela. Por regra; o modelo grande escolhe o
 * dele, conferido com os dados, e este fica de reserva.
 */
export function highlightFor(step: StepId, data: DashboardData, now: Date): string | null {
  switch (sectionOf(step)) {
    case "clima": {
      const w = data.weather;
      if (!w) return null;
      // A temperatura já está grande na seção: o destaque é o que muda o dia.
      const tomorrow = w.week[1];
      if (w.today.rainChance >= RAIN_LIKELY) return `Chuva: ${w.today.rainChance}%`;
      if (tomorrow && tomorrow.rainChance >= RAIN_LIKELY + 10) return `Amanhã, chuva: ${tomorrow.rainChance}%`;
      if (w.today.max >= 33) return `Máxima de ${w.today.max}°`;
      return null;
    }
    case "agenda": {
      const plan = buildDayPlan(data, now);
      if (plan.meeting) return `Em reunião até ${spokenClock(plan.meeting.end)}`;
      if (plan.next) return `Próxima às ${spokenClock(plan.next.start)}`;
      return data.agenda.length > 0 ? "Agenda cumprida" : "Agenda livre";
    }
    case "tarefas": {
      const load = dayLoad(buildDayPlan(data, now));
      const left = load.unplaced.length;
      if (left > 0) return `${left} não ${left === 1 ? "cabe" : "cabem"} hoje`;
      if (load.minutes > 0) return `${durationLabel(load.minutes)} de trabalho`;
      return load.count > 0 ? "Tudo cabe" : "Nada marcado";
    }
    case "semana": {
      const busiest = data.week
        .slice(1)
        .map((d) => ({ d, open: d.tasks.filter(isOpen).length }))
        .sort((a, b) => b.open - a.open)[0];
      if (!busiest || busiest.open === 0) return null;
      const day = busiest.d.weekdayLong.split("-")[0];
      return `${day.charAt(0).toUpperCase()}${day.slice(1)}, a mais cheia`;
    }
    case "mercado": {
      const quotes = data.quotes ?? [];
      const mover = quotes.filter((q) => Math.abs(q.changePct ?? 0) >= BIG_MOVE).sort((a, b) => Math.abs(b.changePct ?? 0) - Math.abs(a.changePct ?? 0))[0];
      if (mover) return `${mover.label} ${signed(mover.changePct ?? 0)}`;
      const usd = quotes.find((q) => q.code === "USD");
      return usd ? `Dólar a ${money(usd.value)}` : null;
    }
    case "email":
      return data.email.unread > 0 ? `${data.email.unread} não ${data.email.unread === 1 ? "lido" : "lidos"}` : "Caixa em dia";
    default:
      return null;
  }
}
