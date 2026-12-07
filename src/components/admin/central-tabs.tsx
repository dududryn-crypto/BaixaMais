import Link from "next/link";
import { cn } from "@/lib/utils/format";

const TABS = [
  { href: "/admin/whatsapp", label: "Ofertas capturadas" },
  { href: "/admin/whatsapp/painel", label: "Indicadores e assistente" },
  { href: "/admin/whatsapp/grupos", label: "Grupos monitorados" },
];

export function CentralTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Central de Ofertas WhatsApp" className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={active === t.href ? "page" : undefined}
          className={cn("whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-colors", active === t.href ? "bg-brand-900 text-white" : "text-ink-soft hover:bg-brand-50 hover:text-brand-800")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
