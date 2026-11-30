import { cn } from "@/lib/utils";

/**
 * Símbolo do J.A.R.V.I.S.: um núcleo de reator em ciano.
 * O mesmo desenho está em src/app/icon.svg (favicon).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("size-8 shrink-0", className)}>
      <circle cx="20" cy="20" r="18" fill="none" stroke="#38d6ff" strokeOpacity=".35" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="13" fill="none" stroke="#38d6ff" strokeWidth="3" strokeDasharray="6 3.5" />
      <circle cx="20" cy="20" r="6.5" fill="#38d6ff" style={{ filter: "drop-shadow(0 0 4px #38d6ff)" }} />
      <circle cx="20" cy="20" r="2.5" fill="#e8fbff" />
    </svg>
  );
}
