import type { MeetingView } from "@/lib/meetings";

/** Um dia da lista de reuniões. */
export interface MeetingDay {
  date: string;
  label: string; // "Hoje", "Ontem" ou "Quinta-feira"
  detail: string; // "30/11"
  meetings: MeetingView[];
}
