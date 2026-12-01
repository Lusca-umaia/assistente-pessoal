import { cn } from "@/lib/utils";

/** Gira em torno do centro do desenho (100,100), não da caixa de cada grupo. */
const ORIGIN = { transformBox: "view-box", transformOrigin: "100px 100px" } as const;

const TICKS = Array.from({ length: 60 }, (_, i) => i);
const SEGMENTS = Array.from({ length: 12 }, (_, i) => i);

/** O reator do Jarvis: anéis em sentidos opostos e um núcleo que pulsa com a voz. */
export function Reactor({
  speaking = false,
  className,
  ref,
}: {
  speaking?: boolean;
  className?: string;
  /** Recebe a variável --level (0 a 1) com o volume da voz. */
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div ref={ref} className={cn("relative aspect-square", className)} aria-hidden>
      {/* Halo */}
      <div
        className={cn(
          "absolute inset-[18%] rounded-full bg-arc/20 blur-2xl transition-all duration-500",
          speaking ? "scale-125 opacity-100" : "opacity-60",
        )}
      />

      <svg viewBox="0 0 200 200" className="relative size-full overflow-visible">
        {/* Anel externo com marcações */}
        <g className="animate-spin-slow" style={ORIGIN}>
          {TICKS.map((i) => (
            <line
              key={i}
              x1="100"
              y1="4"
              x2="100"
              y2={i % 5 === 0 ? "13" : "9"}
              transform={`rotate(${i * 6} 100 100)`}
              className="stroke-arc"
              strokeOpacity={i % 5 === 0 ? 0.8 : 0.3}
              strokeWidth={i % 5 === 0 ? 1.4 : 0.8}
            />
          ))}
        </g>

        <circle cx="100" cy="100" r="82" fill="none" className="stroke-arc" strokeOpacity="0.18" />

        {/* Anel segmentado, girando ao contrário */}
        <g className="animate-spin-rev" style={ORIGIN}>
          {SEGMENTS.map((i) => (
            <path
              key={i}
              d="M100 30 A70 70 0 0 1 131.6 37.5"
              transform={`rotate(${i * 30} 100 100)`}
              fill="none"
              className="stroke-arc"
              strokeOpacity={i % 3 === 0 ? 0.9 : 0.45}
              strokeWidth={i % 3 === 0 ? 4 : 2}
              strokeLinecap="round"
            />
          ))}
        </g>

        {/* Arco dourado de destaque */}
        <g className="animate-spin-slow" style={{ ...ORIGIN, animationDuration: "9s" }}>
          <path
            d="M100 44 A56 56 0 0 1 156 100"
            fill="none"
            className="stroke-gold"
            strokeOpacity="0.85"
            strokeWidth="1.5"
            strokeDasharray="2 4"
          />
        </g>

        <circle cx="100" cy="100" r="48" fill="none" className="stroke-arc" strokeOpacity="0.35" />

        {/* Núcleo */}
        <circle
          cx="100"
          cy="100"
          r="34"
          className="fill-arc/10 stroke-arc"
          strokeWidth="1.5"
        />
        <circle
          cx="100"
          cy="100"
          r={18}
          className="fill-arc"
          style={{
            ...ORIGIN,
            transform: "scale(calc(1 + var(--level, 0) * 0.55))",
            filter: "drop-shadow(0 0 10px var(--color-arc)) drop-shadow(0 0 24px var(--color-arc))",
          }}
          fillOpacity={speaking ? 0.95 : 0.75}
        />
        <circle cx="100" cy="100" r="8" fill="#e8fbff" />
      </svg>
    </div>
  );
}
