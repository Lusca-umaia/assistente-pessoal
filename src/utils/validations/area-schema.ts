import { z } from "zod";
import { AREA_COLORS } from "@/lib/tasks/areas";

/** A ordem de importância das áreas, como fica guardada. */
export const areaOrderSchema = z.array(z.string().min(1).max(100)).max(100);

/** O nome de uma área nova. O Notion não aceita vírgula em opções. */
export const areaNameSchema = z
  .string()
  .trim()
  .min(1, "Dê um nome à área.")
  .max(40, "O nome pode ter até 40 letras.")
  .refine((name) => !name.includes(","), "O nome não pode ter vírgula.");

/** Uma área nova: nome e cor. */
export const newAreaSchema = z.object({ name: areaNameSchema, color: z.enum(AREA_COLORS) });

export type NewAreaValues = z.input<typeof newAreaSchema>;
export type NewAreaData = z.output<typeof newAreaSchema>;
