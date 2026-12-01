import type { DashboardData, NewsCard, PersonalTask } from "@/app/(dashboard)/types";
import { joinList, plural, spokenMoney } from "@/lib/speech-text";
import { buildDayPlan } from "@/services/focus/plan";
import { CLOSING_LINES, sectionOf, type StepId, topicOf } from "./steps";

/**
 * As falas da apresentação: o que é verdade em cada seção, em frases prontas
 * montadas com os dados. Também é o material que a IA lê para a abertura.
 */

const MAX_TITLES = 6;

function titles(tasks: PersonalTask[]) {
  const names = tasks.slice(0, MAX_TITLES).map((t) => t.title);
  const rest = tasks.length - names.length;
  return joinList(rest > 0 ? [...names, `mais ${plural(rest, "outra", "outras")}`] : names);
}

const isOpen = (t: PersonalTask) => !t.done;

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
    today > 0 && `${plural(today, "tarefa", "tarefas")} para hoje`,
    data.tasks.overdue.length > 0 && `${plural(data.tasks.overdue.length, "tarefa atrasada", "tarefas atrasadas")}`,
    data.calendar.connected && `${plural(upcoming(data, now).length, "compromisso", "compromissos")} pela frente`,
  ].filter((s): s is string => Boolean(s));

  return [
    `${greetingFor(time.hour)}${data.address ? `, ${data.address}` : ""}.`,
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
  return `Sugestão de por onde começar: ${focus.task.title}. ${focus.reason}`;
}

function tasks(data: DashboardData, now: Date) {
  const { today, overdue } = data.tasks;
  const open = today.filter(isOpen);
  const facts: string[] = [];
  if (overdue.length) facts.push(`${plural(overdue.length, "tarefa atrasada", "tarefas atrasadas")}: ${titles(overdue)}.`);
  if (open.length) facts.push(`${plural(open.length, "tarefa", "tarefas")} para hoje: ${titles(open)}.`);
  else if (today.length) facts.push("Tudo o que estava planejado para hoje já foi concluído.");
  else facts.push("Não há tarefas planejadas para hoje.");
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
  return facts.length ? facts : ["Os próximos seis dias ainda não têm tarefas marcadas."];
}

const newsFor = (data: DashboardData, step: StepId): NewsCard[] => data.news.filter((n) => n.topic === topicOf(step));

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
    case "noticias":
      return newsFor(data, step).map((n) => `${n.title}, segundo ${n.source}.`);
    case "motivacao":
      return CLOSING_LINES;
  }
}
