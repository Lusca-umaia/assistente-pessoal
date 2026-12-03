export type SyncTrigger = "manual" | "auto" | "script";
type SyncStatus = "running" | "success" | "error";

export interface SyncStats {
  meetings: number;
  transcripts: number;
  analyzed: number;
  unchanged: number;
  failed: number;
}

/** Formato enviado ao navegador para acompanhar a atualização. */
export interface SyncRunView {
  id: number;
  status: SyncStatus;
  startedAt: string;
  finishedAt: string | null;
  stats: SyncStats | null;
  log: string;
  error: string | null;
}

/** Registra uma linha do andamento. */
export type Log = (line: string) => Promise<void>;
