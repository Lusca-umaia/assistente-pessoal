import type { DashboardData, NewsCard, PersonalTask } from "@/app/(dashboard)/types";
import { spokenMoney } from "@/lib/speech-text";
import { spokenUnread } from "@/lib/unread";
import { buildDayPlan, reasonSentence } from "@/services/focus/plan";
import { sectionOf, type StepId, topicOf } from "./steps";

/**
 * O que é verdade em cada seção, em frases prontas. É o material que a IA usa
 * para escrever a fala, e também a reserva quando ela não responde.
 */

const MAX_TITLES = 6;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "A", "A e B", "A, B e C". */
const joinList = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;

function titles(tasks: PersonalTask[], withArea = false) {
  const names = tasks.slice(0, MAX_TITLES).map((t) => (withArea && t.area ? `${t.title} (${t.area})` : t.title));
  const rest = tasks.length - names.length;
  return joinList(rest > 0 ? [...names, `mais ${plural(rest, "outra", "outras")}`] : names);
}

const isOpen = (t: PersonalTask) => t.statusGroup !== "done";

function clock(date: Date, timeZone: string) {
  const [hour, minute] = new Intl.DateTimeFormat("pt-BR", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .format(date)
    .split(":")
    .map(Number);
  return { hour, minute };
}

export function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}

/** "9 horas e 40 minutos". */
function spokenTime({ hour, minute }: { hour: number; minute: number }) {
  const h = plural(hour, "hora", "horas");
  return minute === 0 ? h : `${h} e ${plural(minute, "minuto", "minutos")}`;
}

/** "na segunda-feira", "no sábado". */
const onDay = (weekday: string) => `${/^(sábado|domingo)/.test(weekday) ? "no" : "na"} ${weekday}`;

function upcoming(data: DashboardData, now: Date) {
  return data.agenda.flatMap((m) => {
    const times = data.agendaTimes.find((t) => t.id === m.id);
    if (m.allDay || !times || new Date(times.endAt) <= now) return [];
    return [{ title: m.title, start: new Date(times.startAt) }];
  });
}

function core(data: DashboardData, now: Date) {
  const time = clock(now, data.timeZone);
  const today = data.tasks.today.filter(isOpen).length;
  const day = [
    data.notion.configured && `${plural(today, "tarefa", "tarefas")} para hoje`,
    data.tasks.overdue.length > 0 && `${plural(data.tasks.overdue.length, "tarefa atrasada", "tarefas atrasadas")}`,
    data.calendar.connected && `${plural(upcoming(data, now).length, "compromisso", "compromissos")} pela frente`,
    data.email.connected && spokenUnread(data.email.unread),
  ].filter((s): s is string => Boolean(s));

  return [
    `${greetingFor(time.hour)}${data.firstName ? `, ${data.firstName}` : ""}.`,
    `Agora ${time.hour === 1 ? "é" : "são"} ${spokenTime(time)} de ${data.todayLabel}.`,
    ...(day.length ? [`O dia tem ${joinList(day)}.`] : []),
  ];
}

function weather(data: DashboardData) {
  const w = data.weather;
  if (!w) return [];
  const facts = [
    `Em ${w.city}, faz ${w.temperature} graus, com ${w.description}.`,
    `A máxima de hoje é ${w.today.max} graus e a mínima é ${w.today.min}.`,
    w.today.rainChance >= 20
      ? `A chance de chuva hoje é de ${w.today.rainChance} por cento.`
      : "Não há previsão de chuva para hoje.",
  ];
  const rainy = w.week.slice(1).find((d) => d.rainChance >= 70);
  const weekday = rainy && data.week.find((d) => d.date === rainy.date)?.weekdayLong;
  if (rainy && weekday) facts.push(`${onDay(weekday).replace(/^n/, "N")}, a chance de chuva sobe para ${rainy.rainChance} por cento.`);
  return facts;
}

function markets(data: DashboardData) {
  return (data.quotes ?? []).map((q) => {
    const value = q.code === "BTC" ? `${Math.round(q.value / 1000)} mil reais` : spokenMoney(q.value);
    if (q.changePct == null || Math.abs(q.changePct) < 0.01) return `O ${q.label.toLowerCase()} está em ${value}.`;
    const change = Math.abs(q.changePct).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    return `O ${q.label.toLowerCase()} está em ${value}, com ${q.changePct > 0 ? "alta" : "queda"} de ${change} por cento no dia.`;
  });
}

/** Por onde começar, com o motivo. */
function focusFact(data: DashboardData, now: Date) {
  const { focus } = buildDayPlan(data, now);
  if (!focus || focus.optional) return null;
  return `Sugestão de por onde começar: ${focus.task.title}. ${reasonSentence(focus.reasons)}`;
}

function tasks(data: DashboardData, now: Date) {
  if (!data.notion.configured && data.tasks.today.length + data.tasks.overdue.length === 0) {
    return ["O Notion ainda não está conectado, então não há tarefas para mostrar.", "A conexão é feita na tela Integrações."];
  }
  const { today, overdue, doing } = data.tasks;
  const open = today.filter(isOpen);
  const facts: string[] = [];
  if (overdue.length) facts.push(`${plural(overdue.length, "tarefa atrasada", "tarefas atrasadas")}: ${titles(overdue)}.`);
  if (open.length) facts.push(`${plural(open.length, "tarefa", "tarefas")} para hoje: ${titles(open, true)}.`);
  else if (today.length) facts.push("Tudo o que estava planejado para hoje já foi concluído.");
  else facts.push("Não há tarefas planejadas para hoje.");
  const urgent = [...overdue, ...open].filter((t) => /alta|high/i.test(t.priority ?? ""));
  if (urgent.length) facts.push(`Prioridade alta: ${titles(urgent)}.`);
  if (doing.length) facts.push(`Em andamento: ${titles(doing)}.`);
  const focus = focusFact(data, now);
  if (focus) facts.push(focus);
  return facts;
}

function agenda(data: DashboardData, now: Date) {
  if (data.agenda.length === 0) return ["A agenda de hoje está livre."];
  const next = upcoming(data, now);
  const allDay = data.agenda.filter((m) => m.allDay).map((m) => m.title);
  const facts: string[] = [];
  if (allDay.length) facts.push(`O dia todo: ${joinList(allDay)}.`);
  if (next.length) {
    facts.push(
      `${plural(next.length, "compromisso", "compromissos")} pela frente: ${joinList(
        next.slice(0, MAX_TITLES).map((m) => `${m.title}, às ${spokenTime(clock(m.start, data.timeZone))}`),
      )}.`,
    );
  } else if (!allDay.length) facts.push("Os compromissos de hoje já terminaram.");
  if (data.conflictIds.length) facts.push("Há compromissos com horários que se sobrepõem.");
  return facts;
}

function week(data: DashboardData) {
  const rest = data.week.filter((d) => !d.isToday);
  const facts = rest
    .map((d) => ({ d, open: d.tasks.filter(isOpen).length }))
    .filter(({ open }) => open > 0)
    .map(({ d, open }) => `${onDay(d.weekdayLong).replace(/^n/, "N")}: ${plural(open, "tarefa planejada", "tarefas planejadas")}.`);
  const deadlines = rest.flatMap((d) => d.deadlines.filter(isOpen).map((t) => `${t.title} ${onDay(d.weekdayLong)}`));
  if (deadlines.length) facts.push(`Prazos da semana: ${joinList(deadlines.slice(0, MAX_TITLES))}.`);
  return facts.length ? facts : ["Os próximos seis dias ainda não têm tarefas nem prazos marcados."];
}

function email(data: DashboardData) {
  const { items, unread, error } = data.email;
  if (error) return ["Não foi possível ler o Gmail agora.", error];
  if (items.length === 0) return ["Não há e-mails novos na caixa principal."];
  return [
    `Há ${spokenUnread(unread)} na caixa principal.`,
    ...items.slice(0, 5).map((e) => `De ${e.from}: ${e.subject}${e.important ? " (marcado como importante)" : ""}.`),
  ];
}

export const newsFor = (data: DashboardData, step: StepId): NewsCard[] =>
  data.news.filter((n) => n.topic === topicOf(step));

/** Primeiras frases do texto original, quando não há resumo da IA. */
export function shortExcerpt(text: string, max = 130) {
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, "")}…`;
}

export function factsFor(step: StepId, data: DashboardData, now = new Date()): string[] {
  switch (sectionOf(step)) {
    case "nucleo":
      return core(data, now);
    case "clima":
      return weather(data);
    case "mercado":
      return markets(data);
    case "tarefas":
      return tasks(data, now);
    case "agenda":
      return agenda(data, now);
    case "semana":
      return week(data);
    case "email":
      return email(data);
    case "noticias":
      return newsFor(data, step).map((n) => `${n.title}, segundo ${n.source}.`);
    case "motivacao":
      return ["Um passo de cada vez. O que importa hoje já está na sua frente.", "Tenha um ótimo dia."];
  }
}
