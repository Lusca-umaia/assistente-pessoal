/**
 * Cache em memória com validade, para dados externos que mudam devagar
 * (clima, cotações, notícias). Pedidos simultâneos compartilham a mesma busca.
 * Em caso de erro, devolve o último valor bom, se houver.
 */
interface Cache {
  store: Map<string, { value: unknown; expires: number }>;
  inflight: Map<string, Promise<unknown>>;
}

// No globalThis porque o Next carrega este arquivo mais de uma vez (páginas e rotas),
// e as duas precisam ver os mesmos valores.
const globalForCache = globalThis as unknown as { memoCache?: Cache };
const { store, inflight } = (globalForCache.memoCache ??= { store: new Map(), inflight: new Map() });
const MAX_ENTRIES = 300;

export async function memo<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T | null> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;

  const current = inflight.get(key) as Promise<T | null> | undefined;
  if (current) return current;

  const job = (async () => {
    try {
      const value = await load();
      if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value!);
      store.set(key, { value, expires: Date.now() + ttlMs });
      return value;
    } catch (error) {
      console.warn(`[${key}] ${error instanceof Error ? error.message : error}`);
      return (hit?.value as T | undefined) ?? null;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, job);
  return job;
}

/** O valor guardado, se ainda vale; sem buscar. */
export function peek<T>(key: string): T | undefined {
  const hit = store.get(key);
  return hit && hit.expires > Date.now() ? (hit.value as T) : undefined;
}

/** Guarda um valor já pronto. */
export function put(key: string, ttlMs: number, value: unknown) {
  if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value!);
  store.set(key, { value, expires: Date.now() + ttlMs });
}

/** Descarta um valor guardado (ex.: ao desconectar uma integração). */
export const forget = (key: string) => void store.delete(key);

/** Espera no máximo `ms`; depois disso, segue com `fallback` (a busca continua ao fundo). */
export function withTimeout<T, F>(promise: Promise<T>, ms: number, fallback: F): Promise<T | F> {
  return Promise.race([promise, new Promise<F>((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

/** fetch de JSON com tempo limite. */
export async function getJson<T>(url: string, timeoutMs = 6000): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status} em ${new URL(url).host}`);
  return response.json() as Promise<T>;
}

/** fetch de texto (RSS, HTML) com tempo limite. */
export async function getText(url: string, timeoutMs = 6000): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status} em ${new URL(url).host}`);
  return response.text();
}
