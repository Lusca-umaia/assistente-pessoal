"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarRangeIcon,
  EllipsisIcon,
  HouseIcon,
  ListChecksIcon,
  LogOutIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  UserRoundIcon,
  UsersRoundIcon,
} from "lucide-react";
import { logout } from "@/actions/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { LogoMark } from "./logo";

// Nomes pela tarefa de cada tela. As URLs antigas ficam: os comandos de voz usam.
const ITEMS = [
  { href: "/", label: "Hoje", icon: HouseIcon },
  { href: "/tarefas", label: "Tarefas", icon: ListChecksIcon },
  { href: "/reunioes", label: "Reuniões", icon: UsersRoundIcon },
  { href: "/planejar", label: "Semana", icon: CalendarRangeIcon },
];

const STORAGE_KEY = "assistente:sidebar:recolhida";

// Preferência "menu recolhido", guardada no navegador deste dispositivo.
const CHANGE_EVENT = "sidebar-change";

function readCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeCollapsed(value: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {}
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);

interface UserInfo {
  name: string;
  role: string | null;
  picture: string | null;
}

function UserAvatar({ user, className }: { user: UserInfo; className?: string }) {
  return (
    <Avatar className={cn("size-8", className)}>
      {user.picture && <AvatarImage src={user.picture} alt="" referrerPolicy="no-referrer" />}
      <AvatarFallback className="bg-xor-navy text-xs font-semibold text-black">
        {user.name.slice(0, 2).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

function UserMenuItems() {
  return (
    <>
      <DropdownMenuItem asChild>
        <Link href="/cadastro">
          <UserRoundIcon /> Meu perfil
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href="/integracoes">
          <SettingsIcon /> Configurações
        </Link>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => void logout()}>
        <LogOutIcon /> Sair
      </DropdownMenuItem>
    </>
  );
}

/** Menu lateral recolhível (desktop) e barra superior (celular). */
export function Sidebar({ user }: { user: UserInfo }) {
  const pathname = usePathname();
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);

  // Ctrl+B recolhe/expande, exceto enquanto se digita.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName ?? "");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b" && !typing) {
        e.preventDefault();
        writeCollapsed(!readCollapsed());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = writeCollapsed;

  return (
    <>
      {/* Desktop */}
      <nav
        aria-label="Menu principal"
        className={cn(
          "jarvis-chrome sticky top-0 flex h-screen shrink-0 flex-col border-r border-border bg-black transition-[width] duration-200 max-lg:hidden",
          collapsed ? "w-17" : "w-64",
        )}
      >
        <div className={cn("flex h-14 shrink-0 items-center", collapsed ? "justify-center" : "justify-between px-4")}>
          <Link href="/" aria-label="Tela inicial">
            <LogoMark />
          </Link>
          {!collapsed && (
            <button
              type="button"
              onClick={() => toggle(true)}
              title="Recolher menu (Ctrl+B)"
              className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            >
              <PanelLeftCloseIcon className="size-4.5" />
            </button>
          )}
        </div>

        <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-2">
          {collapsed && (
            <button
              type="button"
              onClick={() => toggle(false)}
              title="Expandir menu (Ctrl+B)"
              className="mx-auto mb-2 rounded-md p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
            >
              <PanelLeftOpenIcon className="size-4.5" />
            </button>
          )}
          {!collapsed && (
            <p className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">Jarvis</p>
          )}
          {ITEMS.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                className={cn(
                  "relative flex h-9 items-center gap-2.5 rounded-lg text-sm font-medium transition-colors",
                  collapsed ? "justify-center" : "px-2.5",
                  active ? "bg-xor-navy/10 text-xor-navy" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
                )}
              >
                {active && (
                  <span aria-hidden className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-xor-navy" />
                )}
                <Icon className="size-4.5 shrink-0" />
                {!collapsed && label}
              </Link>
            );
          })}
        </div>

        <div className="shrink-0 border-t border-border p-3">
          <DropdownMenu>
            <DropdownMenuTrigger
              title={collapsed ? user.name : undefined}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-xor-navy",
                collapsed && "justify-center",
              )}
            >
              <UserAvatar user={user} />
              {!collapsed && (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gray-900">{user.name}</p>
                    {user.role && <p className="truncate text-xs text-gray-500">{user.role}</p>}
                  </div>
                  <EllipsisIcon className="size-4 shrink-0 text-gray-400" />
                </>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent side={collapsed ? "right" : "top"} align="start" className="w-56 rounded-xl">
              <UserMenuItems />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </nav>

      {/* Celular */}
      <header className="jarvis-chrome sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-black/90 px-4 backdrop-blur lg:hidden">
        <Link href="/" aria-label="Tela inicial">
          <LogoMark />
        </Link>
        <nav className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto [scrollbar-width:none]">
          {ITEMS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "shrink-0 rounded-lg px-2 py-1.5 text-[13px] font-medium",
                isActive(pathname, href) ? "bg-xor-navy/10 text-xor-navy" : "text-gray-600",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <DropdownMenu>
          <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-xor-navy">
            <UserAvatar user={user} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-xl">
            <UserMenuItems />
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
    </>
  );
}
