import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, ExternalLink, Flame, Ticket } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { buildFeedWhere, getFeed, parseFeedParams } from "@/services/products/feed";
import { filtersToQuery } from "@/lib/feed/types";
import { storeProfile } from "@/lib/store-name";
import { currentVisitorHash } from "@/lib/security/visitor";
import { getSettings } from "@/services/settings/settings";
import { storeRatingSummary } from "@/services/stores/stores";
import { OfferCard } from "@/components/feed/offer-card";
import { LoadMore } from "@/components/feed/load-more";
import { StoreLogo } from "@/components/products/store-badge";
import { StoreRating } from "@/components/stores/store-rating";
import { FeaturedStores } from "@/components/stores/featured-stores";
import { WhatsAppStoreBanner } from "@/components/layout/whatsapp";
import { cn } from "@/lib/utils/format";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const MONTHS = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
function monthYear(d = new Date()) {
  const parts = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", month: "numeric", year: "numeric" }).formatToParts(d);
  const m = Number(parts.find((p) => p.type === "month")?.value ?? d.getMonth() + 1);
  const y = parts.find((p) => p.type === "year")?.value ?? String(d.getFullYear());
  return `${MONTHS[m - 1]} ${y}`;
}

async function loadStore(slug: string) {
  if (!/^[a-z0-9-]{2,60}$/.test(slug)) return null;
  const store = await prisma.store.findUnique({ where: { slug } });
  if (!store || !store.active) return null;
  const profile = storeProfile(slug);
  return { store, profile, fullName: profile?.fullName ?? store.name, domain: profile?.domain ?? (store.website ? new URL(store.website).hostname.replace(/^www\./, "") : null), website: profile?.website ?? store.website };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await loadStore((await params).slug);
  if (!found) return { title: "Loja não encontrada", robots: { index: false } };
  return {
    title: `Ofertas ${found.fullName} em ${monthYear()}`,
    description: `Ofertas e cupons ${found.fullName} conferidos pela equipe. ${found.profile?.summary ?? ""}`.trim(),
    alternates: { canonical: `/lojas/${found.store.slug}` },
  };
}

export default async function StorePage({ params, searchParams }: Props) {
  const { slug } = await params;
  const found = await loadStore(slug);
  if (!found) notFound();
  const { store, profile, fullName, domain, website } = found;
  const sp = await searchParams;
  const tab = sp.aba === "cupons" ? "cupons" : "ofertas";

  const filters = parseFeedParams(sp);
  filters.loja = store.slug;
  if (tab === "cupons") filters.cupom = true;

  const base = parseFeedParams({});
  const [page, offersCount, couponsCount, rating, settings] = await Promise.all([
    getFeed(filters),
    prisma.deal.count({ where: buildFeedWhere({ ...base, loja: store.slug }) }),
    prisma.deal.count({ where: buildFeedWhere({ ...base, loja: store.slug, cupom: true }) }),
    storeRatingSummary(store.id, await currentVisitorHash()),
    getSettings(),
  ]);
  const partner = Boolean(profile);
  const query = filtersToQuery({ loja: store.slug, ...(tab === "cupons" ? { cupom: true } : {}) });

  const tabLink = (key: "ofertas" | "cupons", label: string, count: number, Icon: typeof Ticket) => (
    <Link
      href={key === "ofertas" ? `/lojas/${store.slug}` : `/lojas/${store.slug}?aba=cupons`}
      aria-current={tab === key ? "page" : undefined}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-bold transition-colors",
        tab === key ? "border-brand-500 bg-brand-50 text-brand-800" : "border-line bg-white text-ink hover:border-brand-400",
      )}
    >
      <Icon className="size-4" aria-hidden /> {label} <span className="tabular font-semibold">({count})</span>
    </Link>
  );

  return (
    <div className="mx-auto max-w-7xl px-3 pb-14 pt-6 sm:px-6">
      {/* Cabeçalho da loja */}
      <header className="flex items-center gap-4">
        <StoreLogo name={store.name} slug={store.slug} size="lg" />
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-x-2 font-display text-2xl font-extrabold leading-tight text-ink sm:text-[1.9rem]">
            Ofertas {fullName} em {monthYear()}
            {partner && (
              <span title="Loja verificada: parceira da BaixaMais" className="inline-flex">
                <BadgeCheck className="size-6 fill-brand-500 text-white" aria-label="Loja verificada" />
              </span>
            )}
          </h1>
          {website && domain && (
            <a href={website} target="_blank" rel="noopener nofollow" className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted hover:text-brand-700">
              {domain} <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
        </div>
      </header>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0">
          <WhatsAppStoreBanner url={settings["community.whatsappGroupUrl"]} storeName={fullName} />

          <nav aria-label="Cupons e ofertas" className={cn("flex flex-wrap gap-2", settings["community.whatsappGroupUrl"] ? "mt-6" : "")}>
            {tabLink("cupons", "Cupons", couponsCount, Ticket)}
            {tabLink("ofertas", "Ofertas", offersCount, Flame)}
          </nav>

          {page.items.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-line bg-surface px-6 py-12 text-center">
              <p className="font-display text-lg font-bold text-ink">{tab === "cupons" ? "Nenhum cupom no ar agora" : "Nenhuma oferta no ar agora"}</p>
              <p className="mt-1 text-sm text-muted">Assim que publicarmos {tab === "cupons" ? "um cupom" : "uma oferta"} da {fullName}, ela aparece aqui.</p>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-3">
                {page.items.map((d) => (
                  <OfferCard key={d.id} deal={d} />
                ))}
              </div>
              {page.hasMore && (
                <LoadMore query={query} nextPage={page.page + 1} nextHref={`/lojas/${store.slug}?${tab === "cupons" ? "aba=cupons&" : ""}pagina=${page.page + 1}`} remaining={page.total - page.page * page.pageSize} />
              )}
            </>
          )}
        </div>

        {/* Lateral: avaliação, resumo, lojas */}
        <aside className="min-w-0 space-y-6">
          <section>
            <h2 className="font-display text-lg font-extrabold text-ink">Resumo de {fullName}</h2>
            <div className="mt-2">
              <StoreRating slug={store.slug} storeName={fullName} initial={rating} />
            </div>
          </section>
          <section className="border-t border-line pt-5">
            <h2 className="font-display text-lg font-extrabold text-ink">Sobre a {fullName}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">{profile?.summary ?? `Ofertas e cupons da ${fullName} selecionados pela equipe.`}</p>
            {website && domain && (
              <a href={website} target="_blank" rel="noopener nofollow" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
                {domain} <ExternalLink className="size-3.5" aria-hidden />
              </a>
            )}
          </section>
          <FeaturedStores variant="pills" exclude={store.slug} className="border-t border-line pt-5" />
        </aside>
      </div>
    </div>
  );
}
