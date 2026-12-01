"use client";

import { useDashboard } from "@/features/dashboard/context";
import { Reactor } from "@/features/voice/reactor";
import type { Voice } from "@/features/voice/use-voice";
import { useVoiceLevel } from "@/features/voice/use-voice-level";
import { useNow } from "@/lib/hooks";
import { greetingFor } from "@/services/jarvis/facts";

/** A abertura da apresentação: o reator, a saudação e a hora. */
export function Greeting({ voice }: { voice: Voice }) {
  const { data } = useDashboard();
  const now = useNow();
  const reactor = useVoiceLevel<HTMLDivElement>(voice);
  const time = now
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: data.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)
    : "--:--";

  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
      <Reactor ref={reactor} speaking={voice.speaking} className="w-36 shrink-0 sm:w-52" />
      <div>
        <h1 className="wide text-3xl sm:text-5xl">
          {greetingFor(now ? Number(time.slice(0, 2)) : 9)}
          {data.firstName && `, ${data.firstName.split(" ")[0]}`}
        </h1>
        <p className="narrow mt-3 text-lg text-ink-2">
          {time}, {data.todayLabel}
        </p>
      </div>
    </div>
  );
}
