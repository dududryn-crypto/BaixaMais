import Link from "next/link";
import { Flame, Percent, Ticket, Truck, UserRound, LayoutDashboard } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { getFacets } from "@/services/products/feed";
import { getCurrentAdmin } from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/user-session";
import { unreadCount } from "@/services/lists/lists";
import { ListShortcuts } from "@/components/lists/save-buttons";
import { SearchBox } from "./search-box";
import { CategoryMegaMenu, MobileMenu, NavDropdown, StoreMenu, type QuickLink } from "./header-menus";

const QUICK: Array<QuickLink & { icon: typeof Flame }> = [
  { href: "/ofertas?ordem=em-alta", label: "Em alta", icon: Flame },
  { href: "/ofertas?ordem=maior-desconto", label: "Maior desconto", icon: Percent },
  { href: "/ofertas?cupom=1", label: "Com cupom", icon: Ticket },
  { href: "/ofertas?frete=1", label: "Frete grátis", icon: Truck },
];

/**
 * Cabeçalho BaixaMais: linha branca (marca, busca, lista de desejos, carrinho, conta) e
 * faixa azul de navegação (categorias, lojas, atalhos). Categorias e lojas vêm do banco.
 */
export async function SiteHeader() {
  const [facets, admin, user] = await Promise.all([
    getFacets().catch(() => ({ categories: [], stores: [], tags: [] })),
    getCurrentAdmin().catch(() => null),
    getCurrentUser().catch(() => null),
  ]);
  const unread = user ? await unreadCount(user.id).catch(() => 0) : 0;
  const categories = facets.categories.map((c) => ({ name: c.name, slug: c.slug, count: c.count, children: c.children.map((s) => ({ name: s.name, slug: s.slug, count: s.count })) }));
  const account: QuickLink = user ? { href: "/conta", label: "Minha conta" } : { href: "/entrar", label: "Entrar" };
  const chips = [...categories].sort((a, b) => b.count - a.count).filter((c) => c.count > 0).slice(0, 6);
  const firstName = user?.name.split(/\s+/)[0] ?? "";

  return (
    <header className="surface-header sticky top-0 z-40 shadow-[0_10px_30px_-20px_rgb(11_18_51/0.7)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 sm:gap-5 sm:px-6">
        <MobileMenu
          categories={categories}
          stores={facets.stores}
          quick={[{ href: "/ofertas", label: "Todas as ofertas" }, ...QUICK.map(({ href, label }) => ({ href, label })), { href: "/lista-de-desejos", label: "Lista de desejos" }, { href: "/carrinho", label: "Carrinho" }]}
          account={account}
        />
        <Logo tone="dark" />
        <div className="hidden flex-1 md:block md:max-w-2xl">
          <SearchBox />
        </div>
        <nav aria-label="Sua conta" className="ml-auto flex items-center gap-0.5 sm:gap-1">
          <ListShortcuts />
          {admin && (
            <Link href="/admin" className="hidden size-10 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex" title={`Painel (${admin.name})`} aria-label="Painel administrativo">
              <LayoutDashboard className="size-5" aria-hidden />
            </Link>
          )}
          <Link
            href={account.href}
            className="relative ml-1 inline-flex h-10 items-center gap-2 rounded-full bg-brand-500 pl-1 pr-1 text-sm font-semibold text-white transition-colors hover:bg-brand-500 sm:pr-4"
            title={user ? `Conectado como ${user.name}` : "Entrar ou criar conta"}
          >
            <span className="grid size-8 place-items-center rounded-full bg-brand-900 text-white">
              {user ? <span className="font-display text-sm font-bold">{firstName.slice(0, 1).toUpperCase()}</span> : <UserRound className="size-4" aria-hidden />}
            </span>
            <span className="hidden sm:inline">{user ? firstName : "Entrar"}</span>
            {unread > 0 && (
              <span className="tabular absolute -right-0.5 -top-0.5 inline-flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-accent-400 px-1 text-[0.65rem] font-bold text-ink ring-2 ring-brand-900" aria-label={`${unread} avisos novos`}>
                {unread}
              </span>
            )}
          </Link>
        </nav>
      </div>

      <div className="px-3 pb-3 md:hidden">
        <SearchBox />
      </div>

      <div className="hidden border-t border-white/10 lg:block">
        <nav aria-label="Navegação de ofertas" className="mx-auto flex h-11 max-w-7xl items-center gap-1 px-6">
          <NavDropdown label="Categorias" wide onBrand>
            <CategoryMegaMenu categories={categories} />
          </NavDropdown>
          <NavDropdown label="Lojas" medium onBrand>
            <StoreMenu stores={facets.stores} />
          </NavDropdown>
          <span className="mx-2 h-5 w-px bg-white/15" aria-hidden />
          {QUICK.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white">
              <Icon className="size-4 text-accent-400" aria-hidden /> {label}
            </Link>
          ))}
          {chips.length > 0 && <span className="mx-2 h-5 w-px bg-white/15" aria-hidden />}
          <ul className="flex min-w-0 items-center gap-1 overflow-hidden">
            {chips.map((c) => (
              <li key={c.slug}>
                <Link href={`/categorias/${c.slug}`} className="block whitespace-nowrap rounded-full px-3 py-1.5 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
