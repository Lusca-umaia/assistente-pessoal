import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { requireOnboardedUser } from "@/lib/session";
import { INTEGRATION_KEYS } from "@/services/integrations/settings";
import { listIntegrations } from "@/services/integrations/status";
import { IntegrationList } from "./integration-list";

export const metadata: Metadata = { title: "Configurações" };

/** Conexões do app (Google, IA, voz e fontes da web) em um só lugar. */
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const user = await requireOnboardedUser();
  const [{ erro }, { views, city }] = await Promise.all([searchParams, listIntegrations(user, INTEGRATION_KEYS)]);

  return (
    <>
      <PageHeader title="Configurações" description="Contas conectadas, IA e voz do Jarvis" />
      <IntegrationList views={views} account={user.email} city={city} flowError={erro ?? null} />
    </>
  );
}
