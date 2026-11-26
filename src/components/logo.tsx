import { cn } from "@/lib/utils";

/**
 * Símbolo do assistente, na linguagem do logo do XOR: balão de reunião
 * (azul-marinho) sobre um cartão (ardósia) e a seta de progresso (verde-limão).
 * O mesmo desenho está em src/app/icon.svg (favicon).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("size-8 shrink-0", className)}>
      <rect x="11" y="12" width="26" height="21" rx="5" className="fill-xor-slate" />
      <path
        d="M8 3h17a5 5 0 0 1 5 5v11a5 5 0 0 1-5 5H13l-6 5v-5.3A5 5 0 0 1 3 19V8a5 5 0 0 1 5-5z"
        className="fill-xor-navy"
      />
      <rect x="8.5" y="9" width="14" height="3" rx="1.5" fill="#fff" />
      <rect x="8.5" y="15" width="9" height="3" rx="1.5" fill="#fff" opacity=".6" />
      <path d="M24 35l9-9h-5v-4h12v12h-4v-5l-9 9z" className="fill-xor-lime" />
    </svg>
  );
}
