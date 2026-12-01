"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const PAGES = [
  { href: "/ajustes", label: "Conexões" },
  { href: "/ajustes/inteligencia", label: "Inteligência" },
  { href: "/ajustes/voz", label: "Voz e conversa" },
  { href: "/ajustes/perfil", label: "Perfil" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Ajustes" className="flex gap-x-4 overflow-x-auto overflow-y-hidden [scrollbar-width:none] sm:gap-x-6 max-md:border-b md:flex-col md:gap-y-1">
      {PAGES.map(({ href, label }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "text-[15px] whitespace-nowrap transition-colors max-md:-mb-px max-md:border-b-2 max-md:pb-3 md:py-1",
              active ? "text-ink max-md:border-ink md:font-semibold" : "text-ink-3 hover:text-ink max-md:border-transparent",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
