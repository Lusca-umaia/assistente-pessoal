import type { DashboardData } from "@/@types/dashboard";
import { buildDayPlan, dayLoad } from "@/lib/focus/plan";
import { sectionOf, type SectionId, type StepId, stepsFor } from "./steps";
import { BIG_MOVE, RAIN_LIKELY } from "./story";

/**
 * A ordem da apresentação, decidida pelo dia: abre pelo que importa agora.
 * Uma reunião daqui a pouco vem antes do clima; chuva forte puxa o clima para
 * a frente; um dia apertado começa pelas tarefas. A semana vem sempre logo
 * depois das tarefas, porque é para onde vai o que não couber. A abertura, os
 * e-mails e o encerramento ficam no lugar: o dia da pessoa, a caixa de
 * entrada, o mundo, e de volta.
 */

/** Uma reunião que começa dentro deste tempo abre o dia. */
const SOON = 60;
const HOT = 33;

function dayWeights(data: DashboardData, now: Date): Partial<Record<SectionId, number>> {
  const plan = buildDayPlan(data, now);
  const load = dayLoad(plan);
  const w = data.weather;
  const startsSoon = plan.next !== null && plan.next.start - plan.now <= SOON;
  const urgent = load.unplaced.length > 0 || data.tasks.overdue.length > 0 || plan.candidates.some((c) => c.task.dueDate !== null && c.task.dueDate <= data.today);
  return {
    agenda: plan.meeting || startsSoon ? 100 : plan.next ? 40 : 10,
    tarefas: urgent ? 80 : load.count > 0 ? 50 : 15,
    clima: w && (w.today.rainChance >= RAIN_LIKELY || w.today.max >= HOT) ? 70 : 20,
  };
}

/** O mercado abre o mundo quando algo se mexeu; parado, fica para depois das notícias. */
const marketMoved = (data: DashboardData) => (data.quotes ?? []).some((q) => Math.abs(q.changePct ?? 0) >= BIG_MOVE);

export function orderSteps(data: DashboardData, now: Date): StepId[] {
  const steps = stepsFor(data);
  const has = (s: StepId) => steps.includes(s);

  const weights = dayWeights(data, now);
  // Empate: fica a ordem de sempre.
  const day: StepId[] = (["clima", "agenda", "tarefas"] as const).filter(has).sort((a, b) => (weights[b] ?? 0) - (weights[a] ?? 0));
  if (has("semana")) day.splice(day.includes("tarefas") ? day.indexOf("tarefas") + 1 : day.length, 0, "semana");

  const news = steps.filter((s) => sectionOf(s) === "noticias");
  const world: StepId[] = has("mercado") ? (marketMoved(data) ? ["mercado", ...news] : [...news, "mercado"]) : news;

  return [
    ...(has("nucleo") ? (["nucleo"] as StepId[]) : []),
    ...day,
    ...(has("email") ? (["email"] as StepId[]) : []),
    ...world,
    ...(has("motivacao") ? (["motivacao"] as StepId[]) : []),
  ];
}

/** A ordem que o navegador mandou, se for a mesma lista de passos; senão, a de agora. */
export function trustedOrder(data: DashboardData, now: Date, sent: unknown): StepId[] {
  const steps = stepsFor(data);
  if (Array.isArray(sent) && sent.length === steps.length && steps.every((s) => sent.includes(s))) return sent as StepId[];
  return orderSteps(data, now);
}
