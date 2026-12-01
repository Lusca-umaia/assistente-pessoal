"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "Hoje" },
  { href: "/tarefas", label: "Tarefas" },
  { href: "/reunioes", label: "Reuniões" },
  { href: "/ajustes", label: "Ajustes" },
];

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export function Nav() {
  const pathname = usePathname();

  return (
    <header className="chrome sticky top-0 z-30 bg-black">
      <nav aria-label="Principal" className="mx-auto flex h-16 max-w-[1280px] items-center gap-1 px-3 sm:px-5">
        {TABS.map(({ href, label }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn("rounded-md px-2 py-2 text-[15px] transition-colors sm:px-3", active ? "font-semibold text-ink" : "text-ink-3 hover:text-ink")}
            >
              {label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
