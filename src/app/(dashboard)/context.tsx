"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { SyncRunView } from "@/services/sync/types";
import { getLatestRunAction, saveNoteAction, startSyncAction } from "./actions";
import type { DashboardData } from "./types";

const POLL_MS = 2500;

interface DashboardContextValue {
  data: DashboardData;
  // Atualização (agenda, transcrições e resumos)
  run: SyncRunView | null;
  isSyncing: boolean;
  startSync: (trigger?: "manual" | "auto") => Promise<void>;
  /** Libera a atualização automática (a IA fica livre para a apresentação até lá). */
  allowAutoSync: () => void;
  // Observações do dia
  note: string;
  setNote: (value: string) => void;
  noteSaved: boolean;
  isSavingNote: boolean;
  saveNote: (options?: { andSync?: boolean }) => void;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

/** Estado e ações compartilhados pelas telas do dashboard. */
export function DashboardProvider({ data, children }: { data: DashboardData; children: React.ReactNode }) {
  const router = useRouter();
  const [run, setRun] = useState(data.latestRun);
  const [note, setNote] = useState(data.note);
  const [savedNote, setSavedNote] = useState(data.note);
  const [isSavingNote, startSaving] = useTransition();
  const autoStarted = useRef(false);
  const [autoSyncAllowed, setAutoSyncAllowed] = useState(false);
  const allowAutoSync = useCallback(() => setAutoSyncAllowed(true), []);
  const isSyncing = run?.status === "running";

  const startSync = useCallback(async (trigger: "manual" | "auto" = "manual") => {
    try {
      const result = await startSyncAction(trigger);
      setRun(result.run);
      if (!result.started && trigger === "manual") toast.info("Já existe uma atualização em andamento.");
    } catch {
      toast.error("Não foi possível iniciar a atualização.");
    }
  }, []);

  // Acompanha a atualização e recarrega os dados da página ao terminar.
  useEffect(() => {
    if (!isSyncing) return;

    const timer = setInterval(async () => {
      const latest = await getLatestRunAction().catch(() => null);
      if (!latest) return;
      setRun(latest);

      if (latest.status !== "running") {
        router.refresh();
        if (latest.status === "error") toast.error(`A atualização falhou: ${latest.error}`);
        else toast.success("Dashboard atualizado.");
      }
    }, POLL_MS);

    return () => clearInterval(timer);
  }, [isSyncing, router]);

  // Primeira visita do dia: atualiza sozinho, depois da apresentação.
  useEffect(() => {
    if (autoSyncAllowed && data.shouldAutoSync && !autoStarted.current && !isSyncing) {
      autoStarted.current = true;
      void startSync("auto");
    }
  }, [autoSyncAllowed, data.shouldAutoSync, isSyncing, startSync]);

  const saveNote = ({ andSync = false } = {}) =>
    startSaving(async () => {
      try {
        await saveNoteAction(note);
        setSavedNote(note);
        toast.success("Observações salvas.");
        if (andSync) await startSync("manual");
      } catch {
        toast.error("Não foi possível salvar as observações.");
      }
    });

  return (
    <DashboardContext.Provider
      value={{ data, run, isSyncing, startSync, allowAutoSync, note, setNote, noteSaved: note === savedNote, isSavingNote, saveNote }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  if (!context) throw new Error("useDashboard precisa estar dentro de <DashboardProvider>.");
  return context;
}
