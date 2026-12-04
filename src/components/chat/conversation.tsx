"use client";

import { useEffect, useRef } from "react";
import { EraserIcon, XIcon } from "lucide-react";
import { IconButton } from "@/components/button";
import { cn } from "@/utils/cn";
import type { Chat } from "@/hooks/use-chat";

/** A conversa, com as fontes consultadas. */
export function Conversation({ chat, onClose }: { chat: Chat; onClose: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void end.current?.scrollIntoView({ block: "nearest" });
  }, [chat.messages, chat.status]);

  return (
    <section aria-label="Conversa com o Jarvis" className="appear relative rounded-xl border bg-raise">
      <div className="absolute top-1.5 right-1.5 z-10 flex">
        {/* A conversa segue de uma seção para outra: dá para começar do zero. */}
        <IconButton label="Limpar a conversa" onClick={chat.clear} disabled={chat.status !== null}>
          <EraserIcon />
        </IconButton>
        <IconButton label="Fechar conversa" onClick={onClose}>
          <XIcon />
        </IconButton>
      </div>
      <div className="max-h-[40vh] space-y-5 overflow-y-auto p-5 pr-24" aria-live="polite">
        {chat.messages.map((m) =>
          m.role === "user" ? (
            <p key={m.id} className="text-[15px] text-ink-3">
              {m.content}
            </p>
          ) : (
            <div key={m.id}>
              {m.content && <p className={cn("max-w-prose text-[17px] leading-7", m.error ? "text-late" : "text-ink")}>{m.content}</p>}
              {m.sources.length > 0 && (
                <ul className="mt-2 space-y-0.5">
                  {m.sources.map((s) => (
                    <li key={s.url} className="truncate text-sm text-ink-3">
                      <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-4 hover:text-ink">
                        {s.title}
                      </a>
                      , {s.source}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ),
        )}
        {chat.status && <p className="text-[15px] text-ink-3">{chat.status}…</p>}
        <div ref={end} />
      </div>
    </section>
  );
}
