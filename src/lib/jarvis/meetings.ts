import { prisma } from "@/lib/prisma";
import { participantNames } from "@/utils/agenda";
import { normalize } from "./commands";

/**
 * Os resumos das reuniões que já aconteceram, para a conversa: "o que ficou
 * decidido com o cliente?". Só as que têm análise (vinda da transcrição).
 */

/** Quantas reuniões recentes entram na busca. */
const SEARCHED = 80;

/** Palavras da pergunta que não ajudam a achar a reunião. */
const IGNORED = new Set(
  "reuniao reunioes reuniam que qual quais quando como onde ficou ficaram foi foram falado falamos falaram decidido decidimos decidiram decisao decisoes combinado combinamos ultima ultimo passada passado anterior anteriores resumo resume resuma sobre com para pela pelo das dos uma umas uns tem teve pendente pendentes pendencia pendencias assunto assuntos".split(" "),
);

export interface MeetingNote {
  id: number;
  title: string;
  date: string;
  text: string;
}

const list = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);

/** As reuniões que mais combinam com a pergunta; sem nada em comum, as mais recentes. */
export async function findMeetings(userId: number, question: string, limit = 3): Promise<MeetingNote[]> {
  const meetings = await prisma.meeting.findMany({
    where: { userId, summary: { not: null }, endAt: { lte: new Date() } },
    orderBy: { startAt: "desc" },
    take: SEARCHED,
    select: { id: true, title: true, date: true, participants: true, summary: true, topics: true, decisions: true, pendingItems: true },
  });

  const notes = meetings.map((m) => {
    const people = participantNames(m.participants);
    const decisions = list(m.decisions);
    const pending = list(m.pendingItems);
    const topics = list(m.topics);
    const text = [
      people.length > 0 && `Participantes: ${people.join(", ")}.`,
      `Resumo: ${m.summary}`,
      decisions.length > 0 && `Decisões: ${decisions.join("; ")}.`,
      pending.length > 0 && `Pendências: ${pending.join("; ")}.`,
      topics.length > 0 && `Assuntos: ${topics.join("; ")}.`,
    ]
      .filter(Boolean)
      .join("\n");
    return { note: { id: m.id, title: m.title, date: m.date, text }, title: normalize(m.title), body: normalize(text) };
  });

  const terms = [...new Set(normalize(question).split(" "))].filter((w) => w.length >= 3 && !IGNORED.has(w));
  const scored = notes
    .map((n, recency) => ({ n, recency, score: terms.reduce((sum, t) => sum + (n.title.includes(t) ? 2 : 0) + (n.body.includes(t) ? 1 : 0), 0) }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.recency - b.recency);

  return (scored.length > 0 ? scored.map((s) => s.n) : notes).slice(0, limit).map((n) => n.note);
}
