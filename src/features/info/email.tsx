"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Empty, Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { unreadLabel } from "@/lib/unread";
import type { EmailSummary } from "@/services/dashboard/types";
import type { UsefulEmail } from "@/services/jarvis/emails";

const WITHOUT_DIGEST = 6;

/** "14:20" hoje; "29/11" nos outros dias. */
function receivedLabel(receivedAt: string, timeZone: string, today: string) {
  const received = new Date(receivedAt);
  return received.toLocaleDateString("sv-SE", { timeZone }) === today
    ? received.toLocaleTimeString("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" })
    : received.toLocaleDateString("pt-BR", { timeZone, day: "2-digit", month: "2-digit" });
}

function Row({ email, title, children }: { email: EmailSummary | UsefulEmail; title: string; children?: React.ReactNode }) {
  const { data } = useDashboard();
  return (
    <li>
      <a href={email.url} target="_blank" rel="noreferrer" className="group grid gap-x-6 py-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
        <span className="truncate text-sm leading-6 text-ink-3">{email.from}</span>
        <span className="order-last min-w-0 sm:order-none">
          <span className="block text-[15px] leading-6 text-ink group-hover:underline group-hover:underline-offset-4">{title}</span>
          {children}
        </span>
        <time dateTime={email.receivedAt} className="narrow text-sm leading-6 text-ink-3 max-sm:hidden">
          {receivedLabel(email.receivedAt, data.timeZone, data.today)}
        </time>
      </a>
    </li>
  );
}

/** Os e-mails que pedem atenção, já resumidos. Sem a triagem, a lista inteira. */
export function Email() {
  const { data, digest, loadDigest } = useDashboard();
  const [showAll, setShowAll] = useState(false);
  const { items, unread, error } = data.email;
  useEffect(() => loadDigest(), [loadDigest]);

  const useful = digest?.useful ?? [];
  const others = digest ? items.filter((e) => !useful.some((u) => u.id === e.id)) : items;
  // Com a triagem, os outros ficam recolhidos; sem ela, aparecem os primeiros.
  const shown = showAll ? others : digest === null ? others.slice(0, WITHOUT_DIGEST) : [];
  const hidden = others.length - shown.length;

  return (
    <Section title="E-mail" aside={`${unreadLabel(unread)} não lidos`}>
      {error ? (
        <p className="text-[15px] text-late">
          {error} <Link href="/ajustes" className="underline underline-offset-4">Ver em Ajustes</Link>
        </p>
      ) : items.length === 0 ? (
        <Empty>Nada novo na caixa principal.</Empty>
      ) : (
        <>
          {digest === undefined && <p role="status" className="py-2 text-[15px] text-ink-3">Lendo os mais recentes para separar os úteis…</p>}
          {digest && useful.length === 0 && <Empty>Dos {digest.read} mais recentes, nenhum pede a sua atenção.</Empty>}
          {useful.length > 0 && (
            <ul className="divide-y">
              {useful.map((e) => (
                <Row key={e.id} email={e} title={e.summary}>
                  {e.action && <span className="block text-sm text-due">{e.action}</span>}
                </Row>
              ))}
            </ul>
          )}
          {shown.length > 0 && (
            <ul className="divide-y">
              {shown.map((e) => (
                <Row key={e.id} email={e} title={e.subject}>
                  {e.snippet && <span className="block truncate text-sm text-ink-3">{e.snippet}</span>}
                </Row>
              ))}
            </ul>
          )}
          {(hidden > 0 || showAll) && (
            <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className="py-3 text-sm text-ink-3 underline underline-offset-4 hover:text-ink">
              {showAll ? "Mostrar menos" : `Mostrar os outros ${hidden}`}
            </button>
          )}
        </>
      )}
    </Section>
  );
}
