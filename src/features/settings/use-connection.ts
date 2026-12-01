"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { type ConnectResult, connectIntegrationAction, disconnectIntegrationAction } from "@/actions/integrations";
import type { IntegrationKey } from "@/services/integrations/settings";

/** Liga e desliga uma fonte. `onForm`: falta preencher alguma coisa antes. */
export function useConnection(key: IntegrationKey, name: string, onForm?: () => void) {
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<ConnectResult>, message: string) =>
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) toast.success(message);
        else if (result.next === "redirect") window.location.assign(result.url);
        else if (result.next === "form") onForm?.();
        else toast.error(result.error);
      } catch {
        toast.error(`Não foi possível alterar ${name}. Tente de novo.`);
      }
    });

  return {
    pending,
    /** `renew` refaz a autorização no Google. */
    connect: (renew = false) => run(() => connectIntegrationAction(key, renew), `${name}: em uso.`),
    disconnect: () => run(() => disconnectIntegrationAction(key), `${name}: fora de uso.`),
  };
}
