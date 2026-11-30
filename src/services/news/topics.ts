/** Temas do noticiário, na ordem em que o Jarvis apresenta. */
export const NEWS_TOPICS = ["tecnologia", "politica", "economia", "games"] as const;
export type NewsTopic = (typeof NEWS_TOPICS)[number];

export const TOPIC_LABELS: Record<NewsTopic, string> = {
  tecnologia: "Tecnologia",
  politica: "Política",
  economia: "Economia",
  games: "Games",
};
