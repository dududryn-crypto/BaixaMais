import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { siteConfig } from "@/config/site";

const LINKS = "text-brand-100/80 transition-colors hover:text-white";

export function SiteFooter() {
  return (
    <footer className="surface-deep-right mt-12">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1.3fr]">
        <div className="space-y-3">
          <Logo tone="dark" />
          <p className="max-w-sm text-sm leading-relaxed text-brand-100/80">
            Acompanhamos o preço de cada produto ao longo do tempo para mostrar só descontos que existem de verdade, com link direto para a loja.
          </p>
        </div>
        <nav aria-label="Ofertas" className="text-sm">
          <p className="font-display font-bold">Ofertas</p>
          <ul className="mt-3 space-y-2">
            <li><Link className={LINKS} href="/ofertas">Todas as ofertas</Link></li>
            <li><Link className={LINKS} href="/ofertas?ordem=em-alta">Em alta</Link></li>
            <li><Link className={LINKS} href="/ofertas?cupom=1">Com cupom</Link></li>
            <li><Link className={LINKS} href="/categorias">Categorias</Link></li>
            <li><Link className={LINKS} href="/lista-de-desejos">Lista de desejos</Link></li>
            <li><Link className={LINKS} href="/carrinho">Carrinho</Link></li>
          </ul>
        </nav>
        <nav aria-label="Institucional" className="text-sm">
          <p className="font-display font-bold">{siteConfig.name}</p>
          <ul className="mt-3 space-y-2">
            <li><Link className={LINKS} href="/sobre">Sobre</Link></li>
            <li><Link className={LINKS} href="/contato">Contato</Link></li>
            <li><Link className={LINKS} href="/privacidade">Política de privacidade</Link></li>
            <li><Link className={LINKS} href="/termos">Termos de uso</Link></li>
          </ul>
        </nav>
        <div className="text-sm">
          <p className="font-display font-bold">Publicidade afiliada</p>
          <p className="mt-3 leading-relaxed text-brand-100/70">{siteConfig.affiliateDisclosure}</p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-7xl px-4 py-4 text-xs text-brand-100/60 sm:px-6">
          © {new Date().getFullYear()} {siteConfig.name}. Marcas e nomes de lojas pertencem aos respectivos donos.
        </p>
      </div>
    </footer>
  );
}
