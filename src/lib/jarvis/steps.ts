import type { DashboardData, NewsTopic } from "@/@types/dashboard";
import { NEWS_TOPICS } from "@/lib/news/topics";

/** Seções da apresentação, na ordem em que o Jarvis fala. */
export type SectionId =
  | "nucleo"
  | "clima"
  | "mercado"
  | "tarefas"
  | "agenda"
  | "semana"
  | "email"
  | "noticias"
  | "motivacao";

/** Um passo da fala. O noticiário tem um passo por tema, dentro da mesma seção. */
export type StepId = Exclude<SectionId, "noticias"> | `noticias:${NewsTopic}`;

/** Do mais perto para o mais longe, e de volta: o dia da pessoa, o que chega até ela, o mundo e o encerramento. */
const BEFORE_NEWS: StepId[] = ["nucleo", "clima", "agenda", "tarefas", "semana", "email", "mercado"];
const ALL_STEPS: StepId[] = [...BEFORE_NEWS, ...NEWS_TOPICS.map((t): StepId => `noticias:${t}`), "motivacao"];

export const isStepId = (value: unknown): value is StepId => ALL_STEPS.includes(value as StepId);

export const sectionOf = (step: StepId): SectionId => (step.startsWith("noticias:") ? "noticias" : (step as SectionId));

export const topicOf = (step: StepId): NewsTopic | null =>
  step.startsWith("noticias:") ? (step.slice("noticias:".length) as NewsTopic) : null;


/** Passos que têm o que mostrar hoje (sem Gmail conectado, por exemplo, não há passo de e-mail). */
export function stepsFor(data: DashboardData): StepId[] {
  return ALL_STEPS.filter((step) => {
    const topic = topicOf(step);
    if (topic) return data.news.some((n) => n.topic === topic);
    if (step === "clima") return data.weather !== null;
    if (step === "mercado") return Boolean(data.quotes?.length);
    if (step === "email") return data.email.connected;
    if (step === "agenda") return data.calendar.connected;
    if (step === "tarefas") return true;
    if (step === "semana") return data.week.slice(1).some((d) => [...d.tasks, ...d.deadlines].some((t) => t.statusGroup !== "done"));
    return true;
  });
}

/** O que o servidor devolve para um passo. */
export interface StepScript {
  lines: string[];
  /** Resumos curtos das notícias, por id. */
  summaries: Record<string, string>;
  /** "regra": escrito por código de propósito. "reserva": a IA não respondeu e o texto foi montado com os dados. */
  source: "ia" | "regra" | "reserva";
  /** No encerramento: a frase do estoico, que também é a última fala. */
  quote?: StoicQuote;
  /** O que fica projetado em letras grandes enquanto o Jarvis fala desta parte. */
  highlight?: string | null;
}

export interface StoicQuote {
  text: string;
  author: string;
}
