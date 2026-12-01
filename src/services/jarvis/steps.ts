import type { DashboardData, NewsTopic } from "@/app/(dashboard)/types";
import { NEWS_TOPICS } from "@/services/news/topics";

/** Seções da apresentação, na ordem em que o Jarvis fala. */
export type SectionId =
  | "nucleo"
  | "clima"
  | "mercado"
  | "tarefas"
  | "agenda"
  | "semana"
  | "noticias"
  | "motivacao";

/** Um passo da fala. O noticiário tem um passo por tema, dentro da mesma seção. */
export type StepId = Exclude<SectionId, "noticias"> | `noticias:${NewsTopic}`;

/** Do mais perto para o mais longe, e de volta: o dia da pessoa, o mundo e o encerramento. */
const BEFORE_NEWS: StepId[] = ["nucleo", "clima", "agenda", "tarefas", "semana", "mercado"];
const ALL_STEPS: StepId[] = [...BEFORE_NEWS, ...NEWS_TOPICS.map((t): StepId => `noticias:${t}`), "motivacao"];

export const sectionOf = (step: StepId): SectionId => (step.startsWith("noticias:") ? "noticias" : (step as SectionId));

export const topicOf = (step: StepId): NewsTopic | null =>
  step.startsWith("noticias:") ? (step.slice("noticias:".length) as NewsTopic) : null;

/** Passos que têm o que mostrar hoje (sem notícias de um tema, por exemplo, ele não entra). */
export function stepsFor(data: DashboardData): StepId[] {
  return ALL_STEPS.filter((step) => {
    const topic = topicOf(step);
    if (topic) return data.news.some((n) => n.topic === topic);
    if (step === "clima") return data.weather !== null;
    if (step === "mercado") return Boolean(data.quotes?.length);
    if (step === "agenda") return data.calendar.connected;
    if (step === "semana") return data.week.slice(1).some((d) => d.tasks.some((t) => !t.done));
    return true;
  });
}

/** Mensagem final da apresentação (falada e mostrada no painel). */
export const CLOSING_LINES = ["Um passo de cada vez. O que importa hoje já está na sua frente.", "Tenha um ótimo dia."];
