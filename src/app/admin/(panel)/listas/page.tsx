import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listMetrics } from "@/services/lists/lists";
import { PageHeader, Panel, Stat } from "@/components/admin/ui";
import { formatBRL } from "@/lib/utils/money";
import { formatNumber } from "@/lib/utils/format";
import { EmptyState } from "@/components/ui/primitives";

export const metadata = { title: "Carrinho e lista de desejos" };
export const dynamic = "force-dynamic";

/** Métricas agregadas — nenhuma informação individual de usuário é exibida aqui. */
export default async function ListsAdminPage() {
  await requireAdmin("EDITOR");
  const m = await listMetrics();
  const Top = ({ rows }: { rows: typeof m.topWishlist }) =>
    rows.length ? (
      <ol className="divide-y divide-line-soft">
        {rows.map((r, i) => (
          <li key={r.deal!.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="tabular w-5 text-right text-muted">{i + 1}</span>
            <Link href={`/admin/ofertas/${r.deal!.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-brand-700">{r.deal!.title}</Link>
            <span className="tabular text-muted">{formatBRL(r.deal!.promotionalPrice.toString())}</span>
            <span className="tabular w-12 text-right font-bold">{r.count}</span>
          </li>
        ))}
      </ol>
    ) : (
      <EmptyState title="Ainda sem dados">Os números aparecem quando visitantes começarem a salvar ofertas.</EmptyState>
    );
  return (
    <>
      <PageHeader title="Carrinho e lista de desejos" description="Totais agregados de visitantes e contas. Nomes, e-mails e listas individuais não são exibidos." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Contas de clientes" value={formatNumber(m.users)} />
        <Stat label="Itens em listas de desejos" value={formatNumber(m.wishlist.items)} hint={`${formatNumber(m.wishlist.accounts)} contas com lista`} />
        <Stat label="Itens em carrinhos" value={formatNumber(m.cart.items)} hint={`${formatNumber(m.cart.units)} unidades`} />
        <Stat label="Avisos de queda (30 dias)" value={formatNumber(m.priceDropNotices30d)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Mais salvos na lista de desejos">
          <Top rows={m.topWishlist} />
        </Panel>
        <Panel title="Mais adicionados ao carrinho">
          <Top rows={m.topCart} />
        </Panel>
      </div>
    </>
  );
}
