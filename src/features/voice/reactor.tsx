import { cn } from "@/lib/utils";

/** Gira em torno do centro do desenho, e não da caixa do grupo. */
const CENTER = { transformBox: "view-box", transformOrigin: "center" } as const;
const SEGMENTS = 10;

/** O reator: um anel que gira devagar e um núcleo que acompanha a voz (--level, de 0 a 1). */
export function Reactor({ speaking = false, className, ref }: { speaking?: boolean; className?: string; ref?: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={cn("aspect-square", className)} aria-hidden>
      <svg viewBox="0 0 120 120" className="size-full overflow-visible">
        <g className="animate-spin-slow" style={CENTER}>
          {Array.from({ length: SEGMENTS }, (_, i) => (
            <path
              key={i}
              d="M60 6 A54 54 0 0 1 85 12.1"
              transform={`rotate(${(i * 360) / SEGMENTS} 60 60)`}
              className="fill-none stroke-arc"
              strokeWidth="5"
            />
          ))}
        </g>
        <circle cx="60" cy="60" r="38" className="fill-none stroke-line" strokeWidth="1.5" />
        <circle
          cx="60"
          cy="60"
          r="22"
          className={cn("fill-arc transition-opacity duration-300", speaking ? "opacity-100" : "opacity-80")}
          style={{ ...CENTER, transform: "scale(calc(1 + var(--level, 0) * 0.5))" }}
        />
      </svg>
    </div>
  );
}
