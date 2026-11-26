import { formatTime } from "./date";

interface TimedItem {
  id: number;
  title: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
}

/** Reuniões com horário sobreposto, com uma descrição legível. */
export function findConflicts<T extends TimedItem>(items: T[]) {
  const timed = items.filter((m) => !m.allDay).sort((a, b) => +a.startAt - +b.startAt);
  const conflicts: { a: T; b: T; label: string }[] = [];

  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length && timed[j].startAt < timed[i].endAt; j++) {
      const [a, b] = [timed[i], timed[j]];
      conflicts.push({
        a,
        b,
        label: `"${a.title}" (${formatTime(a.startAt)}–${formatTime(a.endAt)}) conflita com "${b.title}" (${formatTime(b.startAt)}–${formatTime(b.endAt)})`,
      });
    }
  }

  return conflicts;
}

export interface Participant {
  name: string | null;
  email: string | null;
}

export const participantNames = (participants: unknown) =>
  ((participants as Participant[] | null) ?? [])
    .map((p) => p.name ?? p.email)
    .filter((n): n is string => !!n);
