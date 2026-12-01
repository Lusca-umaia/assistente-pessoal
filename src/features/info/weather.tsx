"use client";

import {
  CloudDrizzleIcon,
  CloudFogIcon,
  CloudIcon,
  CloudLightningIcon,
  CloudMoonIcon,
  CloudRainIcon,
  CloudSnowIcon,
  CloudSunIcon,
  type LucideIcon,
  MoonIcon,
  SunIcon,
} from "lucide-react";
import { Empty, Section } from "@/components/section";
import { useDashboard } from "@/features/dashboard/context";
import { cn } from "@/lib/utils";

/** Ícone do código WMO. */
function iconFor(code: number, isDay: boolean): LucideIcon {
  if (code <= 1) return isDay ? SunIcon : MoonIcon;
  if (code === 2) return isDay ? CloudSunIcon : CloudMoonIcon;
  if (code === 3) return CloudIcon;
  if (code <= 48) return CloudFogIcon;
  if (code <= 57) return CloudDrizzleIcon;
  if (code <= 67 || (code >= 80 && code <= 82)) return CloudRainIcon;
  return code <= 86 ? CloudSnowIcon : CloudLightningIcon;
}

export function WeatherIcon({ code, isDay = true, className }: { code: number; isDay?: boolean; className?: string }) {
  const Icon = iconFor(code, isDay);
  // eslint-disable-next-line react-hooks/static-components -- escolhe entre ícones prontos
  return <Icon className={className} aria-hidden />;
}

export function Weather() {
  const { data } = useDashboard();
  const w = data.weather;
  if (!w) return <Section title="Clima"><Empty>Sem dados do clima agora. Confira a cidade em Ajustes.</Empty></Section>;

  return (
    <Section title={w.city}>
      <div className="flex flex-wrap items-end gap-x-10 gap-y-6">
        <div>
          <p className="wide text-6xl tabular-nums">{w.temperature}°</p>
          <p className="mt-1 text-[15px] first-letter:uppercase">{w.description}</p>
        </div>
        <dl className="narrow grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-[15px]">
          <dt className="text-ink-3">Máxima e mínima</dt>
          <dd>{w.today.max}° e {w.today.min}°</dd>
          <dt className="text-ink-3">Sensação</dt>
          <dd>{w.feelsLike}°</dd>
          <dt className="text-ink-3">Chuva hoje</dt>
          <dd>{w.today.rainChance}%</dd>
          <dt className="text-ink-3">Umidade e vento</dt>
          <dd>{w.humidity}%, {w.wind} km/h</dd>
        </dl>
        <ol className="flex flex-1 basis-80 justify-between gap-3">
          {data.week.map((d) => (
            <li key={d.date} className="narrow flex flex-col items-center gap-1.5 text-sm text-ink-3">
              <span className={cn(d.isToday && "text-ink")}>{d.weekday}</span>
              {d.weather && (
                <>
                  <WeatherIcon code={d.weather.code} className="size-5 text-ink-2" />
                  <span className="text-[15px] text-ink">{d.weather.max}°</span>
                  <span>{d.weather.rainChance}%</span>
                </>
              )}
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}
