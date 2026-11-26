import type { MeetingView, TaskView } from "@/lib/meetings";
import type { DailySuggestion } from "@/services/ai/types";
import type { SyncRunView } from "@/services/sync/types";

/** Tudo o que a página "Hoje" exibe (montado no servidor). */
export interface DashboardData {
  firstName: string;
  todayLabel: string; // "quarta-feira, 25 de novembro"
  previousDayLabel: string;
  agenda: MeetingView[];
  conflictIds: number[];
  previousMeetings: MeetingView[];
  suggestion: { content: DailySuggestion; model: string; createdAt: string } | null;
  openTasks: TaskView[];
  note: string;
  latestRun: SyncRunView | null;
  shouldAutoSync: boolean;
}
