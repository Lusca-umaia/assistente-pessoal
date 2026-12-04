import type { MeetingView } from "@/lib/meetings";
import type { Rhythm } from "@/lib/rhythm";
import type { EmailSummary } from "@/services/google/gmail";
import type { Treatment } from "@/lib/integrations/settings";
import type { NewsTopic } from "@/lib/news/topics";
import type { TaskOptions } from "@/lib/tasks/proposal";
import type { SyncRunView } from "@/@types/sync";
import type { Quote } from "@/services/world/markets";
import type { Weather, WeatherDay } from "@/services/world/weather";

export type { EmailSummary, NewsTopic, Quote, Weather, WeatherDay };

/**
 * Tarefa pessoal, guardada aqui (e copiada para o Notion, se conectado). As
 * identificadas em reuniões usam o mesmo formato e podem ser levadas para lá.
 */
export interface PersonalTask {
  key: string; // "local-12" | "meeting-3"
  id: number;
  source: "local" | "meeting";
  title: string;
  status: string | null;
  statusGroup: "todo" | "doing" | "done";
  area: string | null;
  areaColor: string | null;
  priority: string | null;
  effort: string | null;
  /** Rótulo do Notion: "Diária", "Semanal"... */
  recurrence: string | null;
  /** A regra que vale (src/lib/tasks/repeat.ts): a salva aqui ou a que sai do rótulo. Null: não repete. */
  repeat: string | null;
  /** Duração dita pela pessoa ou sugerida pela IA, em minutos. Vazia: estimada (src/lib/focus/plan.ts). */
  minutes: number | null;
  /** Hora marcada ("18:30"), quando a tarefa tem horário certo. Null: é para fazer no dia, fora da linha de horas. */
  time: string | null;
  /** "Quando": o dia em que vai fazer. É o que aparece no calendário. */
  when: string | null;
  /** Dia em que aparece: "Quando" ou, se vazio, o prazo (a fórmula "Data" da base). */
  date: string | null;
  dueDate: string | null; // "Prazo"
  /** Página no Notion, se a tarefa tem uma. */
  url: string | null;
  /** Quando foi concluída (ISO); null se está em aberto. */
  completedAt: string | null;
}

export interface WeekDay {
  date: string; // YYYY-MM-DD
  weekday: string; // "seg"
  weekdayLong: string; // "segunda-feira"
  dayOfMonth: string; // "30"
  isToday: boolean;
  /** Dia de descanso da pessoa. */
  rest: boolean;
  tasks: PersonalTask[];
  deadlines: PersonalTask[];
  weather: WeatherDay | null;
}

/** Notícia como aparece na tela. */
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

/** Tudo o que Hoje e Tarefas exibem, montado no servidor. */
/** A última reunião com o mesmo nome de um compromisso de hoje, e o que ficou dela. */
export interface PreviousMeeting {
  /** O compromisso de hoje. */
  meetingId: number;
  title: string;
  /** Dia da anterior (YYYY-MM-DD). */
  date: string;
  decisions: string[];
  pending: string[];
}

export interface DashboardData {
  firstName: string;
  timeZone: string;
  today: string; // YYYY-MM-DD
  todayLabel: string; // "quarta-feira, 25 de novembro"
  calendar: { connected: boolean };
  agenda: MeetingView[];
  agendaTimes: { id: number; startAt: string; endAt: string }[];
  conflictIds: number[];
  /** A última vez dos compromissos de hoje que se repetem, quando ela tem resumo. */
  previousMeetings: PreviousMeeting[];
  tasks: {
    /** Todas as que estão em aberto. */
    open: PersonalTask[];
    today: PersonalTask[];
    overdue: PersonalTask[];
    doing: PersonalTask[];
    /** Sem dia marcado. */
    backlog: PersonalTask[];
    /** Recorrentes sem dia marcado: hábitos e manutenções, fora da fila comum. */
    recurring: PersonalTask[];
    /** Concluídas hoje, qualquer que fosse a data delas. */
    doneToday: PersonalTask[];
  };
  week: WeekDay[];
  rhythm: Rhythm;
  /** Áreas, da mais importante para a menos. Vazia se a pessoa não ordenou. */
  areaOrder: string[];
  /** Áreas e opções para criar tarefas. */
  taskOptions: TaskOptions;
  weather: Weather | null;
  quotes: Quote[] | null;
  email: { connected: boolean; unread: number; items: EmailSummary[]; error: string | null };
  news: NewsCard[];
  /** `disabled`: desligado pelo botão em Ajustes (e não só por conectar). */
  notion: { configured: boolean; disabled: boolean; syncedAt: string | null; error: string | null; count: number };
  ai: { enabled: boolean; treatment: Treatment };
  /** Como o Jarvis chama a pessoa em voz alta. */
  address: string;
  /** `piper`: há voz deste computador instalada e ligada. `listener`: o reconhecimento de fala também é daqui. */
  /** `google`: há chave do Gemini, então a voz do Google (conversa ao vivo) pode ser usada. */
  voice: { piper: boolean; listener: boolean; google: boolean; model: string | null; installed: { id: string; name: string }[] };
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
