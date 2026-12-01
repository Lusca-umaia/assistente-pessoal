"use client";

import { useCallback, useSyncExternalStore } from "react";

// --- Relógio -----------------------------------------------------------------

let now: Date | null = null;
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | null = null;

function subscribeClock(onChange: () => void) {
  clockListeners.add(onChange);
  if (!clockTimer) {
    now = new Date();
    clockTimer = setInterval(() => {
      now = new Date();
      clockListeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    clockListeners.delete(onChange);
    if (clockListeners.size === 0 && clockTimer) {
      clearInterval(clockTimer);
      clockTimer = null;
    }
  };
}

/** Hora atual, atualizada a cada segundo (null no servidor, para não divergir na hidratação). */
export function useNow() {
  return useSyncExternalStore(
    subscribeClock,
    () => now,
    () => null,
  );
}

/** Minuto atual; só muda uma vez por minuto. */
export function useMinute() {
  return useSyncExternalStore(
    subscribeClock,
    () => (now ? Math.floor(now.getTime() / 60_000) : null),
    () => null,
  );
}

// --- Preferências no navegador ------------------------------------------------

const STORAGE_EVENT = "jarvis-storage";

function subscribeStorage(onChange: () => void) {
  window.addEventListener(STORAGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(STORAGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function readStored(key: string, storage: "local" | "session" = "local") {
  try {
    return (storage === "local" ? localStorage : sessionStorage).getItem(key);
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string, storage: "local" | "session" = "local") {
  try {
    (storage === "local" ? localStorage : sessionStorage).setItem(key, value);
  } catch {}
  window.dispatchEvent(new Event(STORAGE_EVENT));
}

/** Valor guardado no localStorage, sincronizado entre componentes e abas. */
export function useStored(key: string, fallback: string) {
  const value = useSyncExternalStore(
    subscribeStorage,
    () => readStored(key) ?? fallback,
    () => fallback,
  );
  const set = useCallback((next: string) => writeStored(key, next), [key]);
  return [value, set] as const;
}
