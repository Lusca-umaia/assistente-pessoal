/** Aceita o ID puro (com ou sem hífens) ou o link copiado do Notion e devolve os 32 caracteres. */
export function parseNotionId(value: string | null | undefined) {
  if (!value) return null;
  // No link, o ID da base vem antes do "?v=" (que é o ID da visualização).
  const path = value.split("?")[0];
  return path.replace(/-/g, "").match(/[0-9a-f]{32}/i)?.[0]?.toLowerCase() ?? null;
}
