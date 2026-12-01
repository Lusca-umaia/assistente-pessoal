import { z } from "zod";

/** As cores que o Notion oferece para uma opção. */
export const AREA_COLORS = ["blue", "green", "orange", "purple", "pink", "red", "yellow", "brown", "gray"] as const;
export type AreaColor = (typeof AREA_COLORS)[number];

export const AREA_COLOR_LABELS: Record<AreaColor, string> = {
  blue: "Azul",
  green: "Verde",
  orange: "Laranja",
  purple: "Roxo",
  pink: "Rosa",
  red: "Vermelho",
  yellow: "Amarelo",
  brown: "Marrom",
  gray: "Cinza",
};

/** O nome de uma área nova. O Notion não aceita vírgula em opções. */
export const areaNameSchema = z
  .string()
  .trim()
  .min(1, "Dê um nome à área.")
  .max(40, "O nome pode ter até 40 letras.")
  .refine((name) => !name.includes(","), "O nome não pode ter vírgula.");

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim();

export const sameName = (a: string, b: string) => plain(a) === plain(b);

/** A primeira cor que nenhuma área usa. */
export const freeColor = (used: (string | null)[]): AreaColor => AREA_COLORS.find((c) => !used.includes(c)) ?? AREA_COLORS[0];
