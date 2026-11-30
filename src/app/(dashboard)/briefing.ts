import type { DashboardData, PersonalTask } from "./types";

/**
 * Monta o briefing falado do Jarvis (roda no navegador, na hora de falar).
 * "full": saudação da manhã com horário, clima, dólar, dia e semana.
 * "tasks": só o que importa agora — atrasadas, hoje, em andamento e agenda.
 */
export type BriefingMode = "full" | "tasks";

const MAX_TITLES = 6;

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** "A", "A e B", "A, B e C". */
function joinList(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items.at(-1)}`;
}

function titles(tasks: PersonalTask[], withArea = false) {
  const names = tasks
    .slice(0, MAX_TITLES)
    .map((t) => (withArea && t.area ? `${t.title}, de ${t.area}` : t.title));
  const rest = tasks.length - names.length;
  if (rest > 0) names.push(`mais ${plural(rest, "outra", "outras")}`);
  return joinList(names);
}

function greetingFor(hour: number) {
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}

function parts(now: Date, timeZone: string) {
  const get = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone, ...options });
  const [hour, minute] = get({ hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .format(now)
    .split(":")
    .map(Number);
  return { hour, minute };
}

/** "7 horas e 32 minutos", "13 horas em ponto". */
function spokenTime(hour: number, minute: number) {
  const h = plural(hour, "hora", "horas");
  if (minute === 0) return `${h} em ponto`;
  return `${h} e ${plural(minute, "minuto", "minutos")}`;
}

/** "5 reais e 34 centavos". */
function spokenMoney(value: number) {
  const reais = Math.floor(value);
  const centavos = Math.round((value - reais) * 100);
  if (centavos === 0) return plural(reais, "real", "reais");
  return `${plural(reais, "real", "reais")} e ${plural(centavos, "centavo", "centavos")}`;
}

/** "na segunda-feira", "no sábado". */
const onDay = (weekday: string) => `${/^(sábado|domingo)/.test(weekday) ? "no" : "na"} ${weekday}`;

const pct = (value: number) => `${Math.abs(value).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** Horário falado de um instante ISO no fuso do usuário ("9 e 30"). */
function spokenClock(iso: string, timeZone: string) {
  const { hour, minute } = parts(new Date(iso), timeZone);
  return minute === 0 ? `${hour} horas` : `${hour} e ${String(minute).padStart(2, "0")}`;
}

export function buildBriefing(data: DashboardData, mode: BriefingMode, now = new Date()): string[] {
  const { hour, minute } = parts(now, data.timeZone);
  const name = data.firstName ? `, ${data.firstName}` : "";
  const lines: string[] = [];
  const { today, overdue, doing } = data.tasks;
  const openToday = today.filter((t) => t.statusGroup !== "done");
  const doneToday = today.length - openToday.length;

  // Saudação
  lines.push(`${greetingFor(hour)}${name}. ${mode === "full" ? "Sistemas online." : "Aqui está o seu resumo."}`);

  if (mode === "full") {
    lines.push(`Agora ${hour === 1 ? "é" : "são"} ${spokenTime(hour, minute)}, ${data.todayLabel}.`);

    const w = data.weather;
    if (w) {
      let text = `Em ${w.city}, faz ${w.temperature} graus, ${w.description}. Máxima de ${w.today.max} e mínima de ${w.today.min}`;
      text += w.today.rainChance >= 30 ? `, com ${w.today.rainChance}% de chance de chuva.` : ".";
      lines.push(text);
    }

    const usd = data.quotes?.find((q) => q.code === "USD");
    if (usd) {
      let text = `O dólar está em ${spokenMoney(usd.value)}`;
      if (usd.changePct != null && Math.abs(usd.changePct) >= 0.01) {
        text += `, ${usd.changePct > 0 ? "alta" : "queda"} de ${pct(usd.changePct)} no dia`;
      }
      lines.push(`${text}.`);
    }
  }

  // Tarefas
  if (overdue.length > 0) {
    lines.push(`Atenção: ${plural(overdue.length, "tarefa ficou", "tarefas ficaram")} para trás: ${titles(overdue)}.`);
  }

  if (openToday.length > 0) {
    lines.push(`Para hoje, ${plural(openToday.length, "tarefa", "tarefas")}: ${titles(openToday, true)}.`);
  } else if (doneToday > 0) {
    lines.push(`Você já concluiu tudo o que estava planejado para hoje. Excelente trabalho.`);
  } else {
    lines.push("Não há tarefas planejadas para hoje.");
  }

  if (doing.length > 0) {
    lines.push(`Em andamento: ${titles(doing)}.`);
  }

  // Agenda
  const upcoming = data.agenda
    .map((m) => ({ m, t: data.agendaTimes.find((x) => x.id === m.id) }))
    .filter(({ m, t }) => !m.allDay && t && new Date(t.endAt) > now);
  if (data.agenda.length === 0) {
    lines.push("Sua agenda está livre hoje.");
  } else if (upcoming.length === 0) {
    lines.push("Os compromissos de hoje já terminaram.");
  } else {
    const next = upcoming[0];
    const started = new Date(next.t!.startAt) <= now;
    lines.push(
      `Na agenda, ${plural(upcoming.length, "compromisso pela frente", "compromissos pela frente")}. ` +
        (started
          ? `${next.m.title} está acontecendo agora.`
          : `O próximo é ${next.m.title}, às ${spokenClock(next.t!.startAt, data.timeZone)}.`),
    );
  }
  if (data.conflictIds.length > 0) lines.push("Há conflitos de horário na agenda.");

  // Semana
  if (mode === "full") {
    const rest = data.week.filter((d) => !d.isToday);
    const planned = rest.reduce((sum, d) => sum + d.tasks.filter((t) => t.statusGroup !== "done").length, 0);
    const deadlines = rest.flatMap((d) =>
      d.deadlines.filter((t) => t.statusGroup !== "done").map((t) => `${t.title} ${onDay(d.weekdayLong)}`),
    );
    const busiest = [...rest].sort((a, b) => b.tasks.length - a.tasks.length)[0];

    if (planned === 0 && deadlines.length === 0) {
      lines.push("O resto da semana está livre por enquanto.");
    } else {
      let text = `Nos próximos dias, ${plural(planned, "tarefa planejada", "tarefas planejadas")}`;
      if (busiest && busiest.tasks.length >= 3) text += `; o dia mais cheio é ${busiest.weekdayLong}, com ${busiest.tasks.length}`;
      lines.push(`${text}.`);
      if (deadlines.length > 0) {
        lines.push(`Prazos da semana: ${joinList(deadlines.slice(0, 4))}${deadlines.length > 4 ? ", entre outros" : ""}.`);
      }
    }

    const rainy = data.weather?.week.slice(1).find((d) => d.rainChance >= 70);
    if (rainy) {
      const d = data.week.find((x) => x.date === rainy.date);
      if (d) lines.push(`Leve guarda-chuva ${onDay(d.weekdayLong)}: ${rainy.rainChance}% de chance de chuva.`);
    }
  }

  lines.push(mode === "full" ? "Tenha um ótimo dia. Estou à disposição." : "Estou à disposição.");
  return lines;
}
