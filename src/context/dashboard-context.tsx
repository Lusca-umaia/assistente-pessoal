"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import type { EmailDigest } from "@/lib/jarvis/emails";
import type { SyncRunView } from "@/@types/sync";
import { syncNotionAction } from "@/actions/notion";
import { getLatestRunAction, startSyncAction } from "@/actions/day";
import type { DashboardData } from "@/@types/dashboard";
import { getEmailDigest } from "@/services/internal/jarvis";
import { emailDigestQueryKey } from "@/utils/consts/query-keys";

const POLL_MS = 2500;
const NOTION_POLL_MS = 5 * 60_000;

interface DashboardContextValue {
  data: DashboardData;
  run: SyncRunView | null;
  isSyncing: boolean;
  startSync: (trigger?: "manual" | "auto") => Promise<void>;
  /** Libera a atualização automática (a IA fica livre para a apresentação até lá). */
  allowAutoSync: () => void;
  isSyncingNotion: boolean;
  syncNotion: (options?: { force?: boolean; silent?: boolean }) => Promise<void>;
  /** E-mails úteis: undefined enquanto a IA lê; null se não foi possível. */
  digest: EmailDigest | null | undefined;
  loadDigest: () => void;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

/** Os dados do dia e o que os atualiza. */
export function DashboardProvider({ data, children }: { data: DashboardData; children: React.ReactNode }) {
  const router = useRouter();
  const [run, setRun] = useState(data.latestRun);
  const autoStarted = useRef(false);
  const [autoSyncAllowed, setAutoSyncAllowed] = useState(false);
  const allowAutoSync = useCallback(() => setAutoSyncAllowed(true), []);
  const isSyncing = run?.status === "running";

  const [isSyncingNotion, setSyncingNotion] = useState(false);

  /** Troca as mudanças com a cópia no Notion e recarrega a página. */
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
  // Só lê quando um painel de e-mails pede (a IA fica livre até lá).
  const [digestWanted, setDigestWanted] = useState(false);
  const loadDigest = useCallback(() => setDigestWanted(true), []);
  const digestQuery = useQuery({
    queryKey: emailDigestQueryKey(inboxKey),
    queryFn: getEmailDigest,
    enabled: digestWanted && Boolean(inboxKey),
    staleTime: Infinity,
    // Enquanto relê, continua mostrando a triagem anterior.
    placeholderData: keepPreviousData,
  });
  // undefined = lendo; null = sem triagem.
  const digest: EmailDigest | null | undefined = !inboxKey ? null : digestQuery.isError ? null : digestQuery.data;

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

  // Com a página aberta o dia todo, o Notion é conferido periodicamente.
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
        else toast.success("Tudo atualizado.");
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
