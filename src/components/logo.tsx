/** O reator em duas formas. O mesmo desenho está em src/app/icon.svg. */
export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden className={`shrink-0 ${className}`}>
      <circle cx="14" cy="14" r="11.5" fill="none" strokeWidth="2.5" strokeDasharray="9.5 2.54" className="stroke-arc" />
      <circle cx="14" cy="14" r="4.5" className="fill-arc" />
    </svg>
  );
}
