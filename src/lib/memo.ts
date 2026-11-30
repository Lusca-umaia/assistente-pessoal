/**
 * Cache em memória com validade, para dados externos que mudam devagar
 * (clima, cotações). Em caso de erro, devolve o último valor bom, se houver.
 */
const store = new Map<string, { value: unknown; expires: number }>();

export async function memo<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T | null> {
  const hit = store.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;

  try {
    const value = await load();
    store.set(key, { value, expires: Date.now() + ttlMs });
    return value;
  } catch (error) {
    console.warn(`[${key}] ${error instanceof Error ? error.message : error}`);
    return (hit?.value as T | undefined) ?? null;
  }
}

/** fetch de JSON com tempo limite. */
export async function getJson<T>(url: string, timeoutMs = 6000): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status} em ${new URL(url).host}`);
  return response.json() as Promise<T>;
}
