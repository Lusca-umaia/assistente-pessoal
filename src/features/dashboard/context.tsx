"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { EmailDigest } from "@/services/jarvis/emails";
import type { SyncRunView } from "@/services/sync/types";
import { syncNotionAction } from "@/actions/notion";
import { getLatestRunAction, saveNoteAction, startSyncAction } from "@/actions/day";
import type { DashboardData } from "@/services/dashboard/types";

const POLL_MS = 2500;
const NOTION_POLL_MS = 5 * 60_000;

interface DashboardContextValue {
  data: DashboardData;
  // Atualização (sync)
  run: SyncRunView | null;
  isSyncing: boolean;
  startSync: (trigger?: "manual" | "auto") => Promise<void>;
  /** Libera a atualização automática (a IA fica livre para a apresentação até lá). */
  allowAutoSync: () => void;
  // Notion
  isSyncingNotion: boolean;
  syncNotion: (options?: { force?: boolean; silent?: boolean }) => Promise<void>;
  // E-mails úteis: undefined enquanto a IA lê; null se não foi possível.
  digest: EmailDigest | null | undefined;
  loadDigest: () => void;
  // Observações do dia
  note: string;
  setNote: (value: string) => void;
  noteSaved: boolean;
  isSavingNote: boolean;
  saveNote: (options?: { andSync?: boolean }) => void;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

/** Estado e ações da página "Hoje". */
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

  const [isSyncingNotion, setSyncingNotion] = useState(false);

  /** Puxa a Central de Tarefas do Notion e recarrega a página. */
  const syncNotion = useCallback(
    async ({ force = true, silent = false } = {}) => {
      if (!data.notion.configured) return;
      setSyncingNotion(true);
      try {
        const result = await syncNotionAction(force);
        if (!result.ok && !silent) toast.error(`Notion: ${result.error}`);
        if (!result.skipped) router.refresh();
      } catch {
        if (!silent) toast.error("Não foi possível sincronizar o Notion.");
      } finally {
        setSyncingNotion(false);
      }
    },
    [data.notion.configured, router],
  );

  // Triagem dos e-mails: refeita só quando chega algo novo.
  const inboxKey = data.ai.enabled ? data.email.items.map((e) => e.id).join() : "";
  const [digestState, setDigest] = useState<{ key: string; value: EmailDigest | null } | null>(null);
  const digestRequest = useRef("");
  const loadDigest = useCallback(() => {
    if (!inboxKey || digestRequest.current === inboxKey) return;
    digestRequest.current = inboxKey;
    void fetch("/api/jarvis/emails")
      .then((r) => (r.ok ? (r.json() as Promise<EmailDigest | null>) : null))
      .catch(() => null)
      .then((value) => digestRequest.current === inboxKey && setDigest({ key: inboxKey, value }));
  }, [inboxKey]);
  // Enquanto relê, continua mostrando a triagem anterior.
  const digest = !inboxKey ? null : (digestState?.value ?? (digestState?.key === inboxKey ? null : undefined));

  const startSync = useCallback(
    async (trigger: "manual" | "auto" = "manual") => {
      if (trigger === "manual") void syncNotion();
      try {
        const result = await startSyncAction(trigger);
        setRun(result.run);
        if (!result.started && trigger === "manual") toast.info("Já existe uma atualização em andamento.");
      } catch {
        toast.error("Não foi possível iniciar a atualização.");
      }
    },
    [syncNotion],
  );

  // Com a central aberta o dia todo, o Notion é conferido periodicamente.
  useEffect(() => {
    if (!data.notion.configured) return;
    const timer = setInterval(() => void syncNotion({ force: false, silent: true }), NOTION_POLL_MS);
    return () => clearInterval(timer);
  }, [data.notion.configured, syncNotion]);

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
      value={{
        data,
        run,
        isSyncing,
        startSync,
        allowAutoSync,
        isSyncingNotion,
        syncNotion,
        digest,
        loadDigest,
        note,
        setNote,
        noteSaved: note === savedNote,
        isSavingNote,
        saveNote,
      }}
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
