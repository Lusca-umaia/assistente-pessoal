import { z } from "zod";

const NO_DATABASE = "Escolha uma base ou cole o link dela.";

/** O que o servidor recebe para conectar: token (em branco mantém o salvo) e a base. */
export const notionConnectSchema = z.object({
  token: z.string().trim(),
  database: z.string().trim().min(1, NO_DATABASE),
});

/** O formulário: a base escolhida na lista ou o link colado, que tem preferência. */
export const notionConnectFormSchema = z
  .object({
    token: z.string().trim(),
    selected: z.string(),
    link: z.string().trim(),
  })
  .refine((f) => f.link !== "" || f.selected !== "", { path: ["link"], message: NO_DATABASE })
  .transform((f) => ({ token: f.token, database: f.link || f.selected }));

export type NotionConnectValues = z.input<typeof notionConnectFormSchema>;
export type NotionConnectData = z.output<typeof notionConnectFormSchema>;
