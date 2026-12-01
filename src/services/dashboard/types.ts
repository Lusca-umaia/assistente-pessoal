import type { MeetingView } from "@/lib/meetings";
import type { DailySuggestion } from "@/services/ai/types";
import type { EmailSummary } from "@/services/google/gmail";
import type { Treatment } from "@/services/integrations/settings";
import type { NewsTopic } from "@/services/news/topics";
import type { TaskOptions } from "@/services/tasks/proposal";
import type { SyncRunView } from "@/services/sync/types";
import type { Quote } from "@/services/world/markets";
import type { Weather, WeatherDay } from "@/services/world/weather";

export type { EmailSummary, NewsTopic, Quote, Weather, WeatherDay };

/**
 * Tarefa pessoal, no formato da Central de Tarefas do Notion. As identificadas
 * em reuniões usam o mesmo formato e podem ser levadas para lá.
 */
export interface PersonalTask {
  key: string; // "notion-12" | "meeting-3"
  id: number;
  source: "notion" | "meeting";
  title: string;
  status: string | null;
  statusGroup: "todo" | "doing" | "done";
  area: string | null;
  areaColor: string | null;
  priority: string | null;
  effort: string | null;
  recurrence: string | null;
  /** "Quando": o dia em que vai fazer. É o que aparece no calendário. */
  when: string | null;
  /** Dia em que aparece: "Quando" ou, se vazio, o prazo (a fórmula "Data" da base). */
  date: string | null;
  dueDate: string | null; // "Prazo"
  url: string | null;
}

export interface WeekDay {
  date: string; // YYYY-MM-DD
  weekday: string; // "seg"
  weekdayLong: string; // "segunda-feira"
  dayOfMonth: string; // "30"
  isToday: boolean;
  tasks: PersonalTask[];
  deadlines: PersonalTask[];
  weather: WeatherDay | null;
}

export interface AreaSummary {
  name: string;
  color: string | null;
  open: number;
  today: number;
}

/** Notícia como aparece na central. */
export interface NewsCard {
  id: string;
  topic: NewsTopic;
  title: string;
  link: string;
  source: string;
  image: string | null;
  publishedAt: string | null;
  /** Começo do texto original; o resumo curto é escrito pela IA. */
  excerpt: string;
}

/** Tudo o que a central (página inicial) exibe, montado no servidor. */
export interface DashboardData {
  firstName: string;
  timeZone: string;
  today: string; // YYYY-MM-DD
  todayLabel: string; // "quarta-feira, 25 de novembro"
  calendar: { connected: boolean };
  agenda: MeetingView[];
  agendaTimes: { id: number; startAt: string; endAt: string }[];
  conflictIds: number[];
  suggestion: { content: DailySuggestion; model: string; createdAt: string } | null;
  tasks: {
    today: PersonalTask[];
    overdue: PersonalTask[];
    doing: PersonalTask[];
    backlog: PersonalTask[];
    backlogCount: number;
    /** Recorrentes sem dia marcado: hábitos e manutenções, fora da fila comum. */
    recurring: PersonalTask[];
    /** Concluídas hoje, qualquer que fosse a data delas. */
    doneToday: PersonalTask[];
  };
  week: WeekDay[];
  /** Opções da base, para criar tarefas. Null sem o Notion. */
  taskOptions: TaskOptions | null;
  areas: AreaSummary[];
  weather: Weather | null;
  quotes: Quote[] | null;
  email: { connected: boolean; unread: number; items: EmailSummary[]; error: string | null };
  news: NewsCard[];
  /** `disabled`: desligado pelo botão na tela Integrações (e não só por conectar). */
  notion: { configured: boolean; disabled: boolean; syncedAt: string | null; error: string | null; count: number };
  ai: { enabled: boolean; treatment: Treatment };
  /** Como o Jarvis chama a pessoa em voz alta. */
  address: string;
  /** Voz local (Piper) instalada no servidor e ligada. */
  voice: { piper: boolean; model: string | null; installed: { id: string; name: string }[] };
  /** Fim do expediente, em minutos desde a meia-noite: hora de convidar para o fechamento. */
  workEnd: number;
  /** Fechamento de hoje, se já aconteceu. */
  closing: { done: number; moved: number; startWith: string | null } | null;
  /** Tarefa escolhida no último fechamento para começar o dia. */
  startWith: string | null;
  note: string;
  latestRun: SyncRunView | null;
  shouldAutoSync: boolean;
}
