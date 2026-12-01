import type { MeetingView } from "@/lib/meetings";
import type { DailySuggestion } from "@/services/ai/types";
import type { Treatment } from "@/services/integrations/settings";
import type { NewsTopic } from "@/services/news/topics";
import type { SyncRunView } from "@/services/sync/types";
import type { Quote } from "@/services/world/markets";
import type { Weather, WeatherDay } from "@/services/world/weather";

export type { NewsTopic, Quote, Weather, WeatherDay };

/** Tarefa do app: identificada numa reunião ou cadastrada pela pessoa. */
export interface PersonalTask {
  key: string; // "app-12"
  id: number;
  title: string;
  done: boolean;
  /** Dia da tarefa (YYYY-MM-DD), ou null se ainda não tem data. */
  date: string | null;
  /** Reunião de onde a tarefa veio, se veio de uma. */
  meetingTitle: string | null;
}

export interface WeekDay {
  date: string; // YYYY-MM-DD
  weekday: string; // "seg"
  weekdayLong: string; // "segunda-feira"
  dayOfMonth: string; // "30"
  isToday: boolean;
  tasks: PersonalTask[];
  weather: WeatherDay | null;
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
  /** Reuniões que já terminaram, do último dia útil até agora (com o estado do resumo). */
  recentMeetings: MeetingView[];
  agendaTimes: { id: number; startAt: string; endAt: string }[];
  conflictIds: number[];
  suggestion: { content: DailySuggestion; model: string; createdAt: string } | null;
  tasks: {
    overdue: PersonalTask[];
    /** De hoje, em aberto e já concluídas. */
    today: PersonalTask[];
    noDate: PersonalTask[];
  };
  week: WeekDay[];
  weather: Weather | null;
  quotes: Quote[] | null;
  news: NewsCard[];
  ai: { enabled: boolean; treatment: Treatment };
  /** Como o Jarvis chama a pessoa em voz alta. */
  address: string;
  /** Voz local (Piper) instalada no servidor e ligada. */
  voice: { piper: boolean; model: string | null; installed: { id: string; name: string }[] };
  /** Fim do expediente, em minutos desde a meia-noite. */
  workEnd: number;
  note: string;
  latestRun: SyncRunView | null;
  shouldAutoSync: boolean;
}
