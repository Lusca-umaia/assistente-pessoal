"use client";

import { useEffect, useRef } from "react";
import { unreadCount } from "@/lib/unread";
import { greetingFor } from "@/services/jarvis/facts";
import { useDashboard } from "@/features/dashboard/context";
import { ArcReactor } from "@/features/voice/reactor";
import { useNow } from "@/lib/hooks";
import { Stat } from "@/components/hud";
import type { Voice } from "@/features/voice/use-voice";

/** Liga um elemento ao volume da voz, pela variável CSS --level. */
export function useVoiceLevel<T extends HTMLElement>(voice: Voice) {
  const ref = useRef<T>(null);
  const { speaking, level } = voice;

  useEffect(() => {
    const el = ref.current;
    if (!speaking || !el) return;
    let frame = 0;
    const tick = () => {
      el.style.setProperty("--level", level().toFixed(3));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      el.style.setProperty("--level", "0");
    };
  }, [level, speaking]);

  return ref;
}

/** Núcleo: reator, saudação, relógio e os números do dia. */
export function CorePanel({ voice }: { voice: Voice }) {
  const { data } = useDashboard();
  const now = useNow();
  const reactor = useVoiceLevel<HTMLDivElement>(voice);

  const format = (options: Intl.DateTimeFormatOptions) =>
    now ? new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, ...options }).format(now) : null;
  const time = format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) ?? "--:--";
  const hour = now ? Number(time.slice(0, 2)) : 9;
  const deadlines = data.week
    .slice(1)
    .reduce((n, d) => n + d.deadlines.filter((t) => t.statusGroup !== "done").length, 0);

  return (
    <section className="hud-panel @container h-full p-5 sm:p-6">
      <div className="flex h-full flex-col items-center gap-6 @lg:flex-row">
        <ArcReactor ref={reactor} active={voice.speaking} className="w-36 shrink-0 @lg:w-40 @3xl:w-52" />

        <div className="w-full min-w-0 flex-1 max-@lg:text-center">
          <p className="text-sm text-gray-600 first-letter:uppercase">{data.todayLabel}</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-gray-900 @3xl:text-3xl">
            {greetingFor(hour)}
            {data.firstName && `, ${data.firstName}`}.
          </h1>
          <p className="mt-3 font-display text-5xl leading-none font-semibold text-gray-900 tabular-nums @3xl:text-7xl" aria-label={`Agora: ${time}`}>
            {time}
            <span className="ml-1 text-xl text-hud-cyan/70 @3xl:text-3xl">{format({ second: "2-digit" })?.padStart(2, "0") ?? "--"}</span>
          </p>

          <div className="mt-5 grid grid-cols-2 gap-4 @2xl:grid-cols-4">
            <Stat value={data.tasks.today.filter((t) => t.statusGroup !== "done").length} label="hoje" />
            <Stat value={data.tasks.overdue.length} label="atrasadas" tone={data.tasks.overdue.length ? "red" : "cyan"} />
            {data.calendar.connected && <Stat value={data.agenda.length} label="eventos" />}
            {data.email.connected ? (
              <Stat value={unreadCount(data.email.unread)} label="e-mails" />
            ) : (
              <Stat value={deadlines} label="prazos" tone="gold" />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
