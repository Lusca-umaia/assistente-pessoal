import "server-only";
import { QueryClient, type QueryKey } from "@tanstack/query-core";

/**
 * Cache do servidor (TanStack Query) para o que vem de fora: clima, cotações,
 * Gmail, Notion, roteiro da IA. Ele cuida da validade, junta pedidos simultâneos
 * da mesma chave e descarta o que ficou velho.
 *
 * No globalThis porque o Next carrega este arquivo mais de uma vez (páginas e
 * rotas), e todas precisam ver o mesmo cache.
 */
const HOUR = 60 * 60_000;
const globalForQuery = globalThis as unknown as { serverQueryClient?: QueryClient };

export const serverQueryClient = (globalForQuery.serverQueryClient ??= new QueryClient({
  // Sem tela observando, o gcTime é quanto o valor fica guardado. Os gravados à
  // mão (putQuery), como a triagem de e-mails, valem até 3 dias.
  defaultOptions: { queries: { retry: false, gcTime: 3 * 24 * HOUR } },
}));

/** Busca com validade de `staleTime`. Em erro, devolve o último valor bom, ou null. */
export async function cachedQuery<T>(queryKey: QueryKey, staleTime: number, queryFn: () => Promise<T>): Promise<T | null> {
  try {
    return await serverQueryClient.fetchQuery({ queryKey, queryFn, staleTime, gcTime: Math.max(staleTime, HOUR) });
  } catch (error) {
    console.warn(`[${queryKey.join(":")}] ${error instanceof Error ? error.message : error}`);
    return serverQueryClient.getQueryData<T>(queryKey) ?? null;
  }
}

/** O valor guardado, se tem menos de `maxAge`; sem buscar. */
export function peekQuery<T>(queryKey: QueryKey, maxAge: number): T | undefined {
  const state = serverQueryClient.getQueryState<T>(queryKey);
  return state && state.data !== undefined && Date.now() - state.dataUpdatedAt < maxAge ? state.data : undefined;
}

/** Guarda um valor já pronto. */
export const putQuery = (queryKey: QueryKey, value: unknown) => serverQueryClient.setQueryData(queryKey, value);

/** Descarta um valor (ex.: ao desconectar uma integração). */
export const forgetQuery = (queryKey: QueryKey) => serverQueryClient.removeQueries({ queryKey, exact: true });
