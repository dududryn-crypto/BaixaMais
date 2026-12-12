"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Bell,
  FolderTree,
  Gauge,
  LogOut,
  Menu,
  Settings,
  Tag,
  ScrollText,
  MessageSquare,
  ShieldCheck,
  GalleryHorizontal,
  Store,
  Heart,
  MessagesSquare,
  X,
} from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils/format";

const NAV = [
  { href: "/admin/dashboard", label: "Dashboard", icon: Gauge },
  { href: "/admin/ofertas", label: "Ofertas", icon: Tag },
  { href: "/admin/whatsapp", label: "Central WhatsApp", icon: MessagesSquare },
  { href: "/admin/curadoria", label: "Curadoria", icon: ShieldCheck },
  { href: "/admin/lojas", label: "Lojas", icon: Store },
  { href: "/admin/categorias", label: "Categorias", icon: FolderTree },
  { href: "/admin/banners", label: "Banners", icon: GalleryHorizontal },
  { href: "/admin/comentarios", label: "Comentários", icon: MessageSquare },
  { href: "/admin/listas", label: "Carrinho e desejos", icon: Heart },
  { href: "/admin/alertas", label: "Alertas", icon: Bell },
  { href: "/admin/logs", label: "Logs", icon: ScrollText },
  { href: "/admin/configuracoes", label: "Configurações", icon: Settings },
];

export function AdminSidebar({ adminName, alerts, logout }: { adminName: string; alerts: number; logout: () => Promise<void> }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav aria-label="Painel" className="flex flex-1 flex-col gap-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-white text-brand-900 shadow-sm" : "text-brand-100/75 hover:bg-white/10 hover:text-white",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            <span className="flex-1">{label}</span>
            {href === "/admin/alertas" && alerts > 0 && (
              <span className="rounded-full bg-accent-400 px-1.5 text-[0.7rem] font-bold text-ink">{alerts > 99 ? "99+" : alerts}</span>
            )}
          </Link>
        );
      })}
      <form action={logout} className="mt-auto pt-4">
        <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-100/60 hover:bg-white/10 hover:text-white">
          <LogOut className="size-4" aria-hidden /> Sair
        </button>
      </form>
    </nav>
  );

  return (
    <>
      <div className="flex items-center justify-between surface-header border-b border-white/10 px-4 py-3 lg:hidden">
        <Logo tone="dark" href="/admin/dashboard" />
        <button onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded-lg p-2 text-white hover:bg-console-2">
          <Menu className="size-5" />
        </button>
      </div>
      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        className={cn(
          "surface-deep fixed inset-y-0 left-0 z-50 flex w-64 flex-col px-3 py-5 transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="mb-6 flex items-center justify-between px-2">
          <Logo tone="dark" href="/admin/dashboard" />
          <button onClick={() => setOpen(false)} aria-label="Fechar menu" className="rounded-lg p-1.5 text-slate-400 hover:text-white lg:hidden">
            <X className="size-5" />
          </button>
        </div>
        {nav}
        <p className="mt-4 truncate border-t border-console-line px-3 pt-4 text-xs text-slate-500">Conectado como {adminName}</p>
      </aside>
    </>
  );
}
