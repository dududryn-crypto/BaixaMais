import Link from "next/link";
import type { Banner, BannerPlacement } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireAdmin } from "@/lib/auth/session";
import { PLACEMENT_INFO, bannerState, type BannerState } from "@/services/banners/banners";
import { mediaUrl } from "@/services/images/image-store";
import { toLocalInput } from "@/lib/validation/schemas";
import { Flash, PageHeader, Panel } from "@/components/admin/ui";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import { deleteBannerAction, saveBannerAction, toggleBannerAction } from "../actions";

export const metadata = { title: "Banners" };

const STATE: Record<BannerState, { label: string; tone: "good" | "info" | "neutral" | "warn" }> = {
  active: { label: "No ar", tone: "good" },
  scheduled: { label: "Agendado", tone: "info" },
  expired: { label: "Encerrado", tone: "warn" },
  inactive: { label: "Desativado", tone: "neutral" },
};

type Props = { searchParams: Promise<{ ok?: string; erro?: string; detail?: string; editar?: string; nova?: string }> };

function BannerForm({ b, placement }: { b?: Banner; placement?: BannerPlacement }) {
  return (
    <form action={saveBannerAction} className="space-y-4">
      {b && <input type="hidden" name="id" value={b.id} />}
      <label className="block text-sm">
        <span className="mb-1.5 block font-semibold">Título</span>
        <input name="title" required maxLength={100} defaultValue={b?.title ?? ""} placeholder="Ex.: Semana do frete grátis" className="field" />
      </label>
      <label className="block text-sm">
        <span className="mb-1.5 block font-semibold">Onde aparece</span>
        <select name="placement" defaultValue={b?.placement ?? placement ?? "HOME_CAROUSEL"} className="field">
          {(Object.keys(PLACEMENT_INFO) as BannerPlacement[]).map((p) => (
            <option key={p} value={p}>{PLACEMENT_INFO[p].label} — {PLACEMENT_INFO[p].size}</option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1.5 block font-semibold">Link</span>
        <input name="linkUrl" required maxLength={1000} defaultValue={b?.linkUrl ?? ""} placeholder="/ofertas?cupom=1, /categorias/eletronicos ou https://..." className="field" />
        <span className="mt-1 block text-xs text-muted">Página do site ou endereço https (link de afiliado, por exemplo).</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">Imagem {b ? "(envie para trocar)" : ""}</span>
          <input name="image" type="file" accept="image/jpeg,image/png,image/webp" required={!b} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-semibold file:text-brand-700" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">Imagem para celular (opcional)</span>
          <input name="imageMobile" type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-semibold" />
          {b?.imageMobilePath && (
            <span className="mt-1 flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" name="removeMobile" className="accent-brand-500" /> Remover a versão de celular</span>
          )}
        </label>
      </div>
      <p className="-mt-2 text-xs text-muted">JPG, PNG ou WebP, até 3 MB. O formato do arquivo é conferido no servidor.</p>
      <label className="block text-sm">
        <span className="mb-1.5 block font-semibold">Descrição da imagem</span>
        <input name="alt" maxLength={160} defaultValue={b?.alt ?? ""} placeholder="O que a imagem mostra (para leitores de tela)" className="field" />
      </label>
      <label className="block text-sm">
        <span className="mb-1.5 block font-semibold">Observação interna (opcional)</span>
        <input name="subtitle" maxLength={160} defaultValue={b?.subtitle ?? ""} className="field" />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">Início</span>
          <input name="startsAt" type="datetime-local" defaultValue={toLocalInput(b?.startsAt)} className="field" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">Fim</span>
          <input name="endsAt" type="datetime-local" defaultValue={toLocalInput(b?.endsAt)} className="field" />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-semibold">Ordem</span>
          <input name="sortOrder" type="number" min={0} max={999} defaultValue={b?.sortOrder ?? 0} className="field tabular" />
        </label>
      </div>
      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="active" defaultChecked={b?.active ?? true} className="size-4 accent-brand-500" /> Ativo</label>
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="sponsored" defaultChecked={b?.sponsored ?? false} className="size-4 accent-brand-500" /> Mostrar “Publicidade”</label>
      </div>
      <SubmitButton pendingText="Enviando...">{b ? "Salvar banner" : "Adicionar banner"}</SubmitButton>
    </form>
  );
}

export default async function BannersPage({ searchParams }: Props) {
  await requireAdmin("ADMIN");
  const sp = await searchParams;
  const banners = await prisma.banner.findMany({ orderBy: [{ placement: "asc" }, { sortOrder: "asc" }, { createdAt: "desc" }] });
  const editing = banners.find((b) => b.id === sp.editar);
  const now = new Date();
  const groups = (Object.keys(PLACEMENT_INFO) as BannerPlacement[]).map((p) => ({ p, items: banners.filter((b) => b.placement === p) }));

  return (
    <>
      <PageHeader title="Banners" description="Carrossel e faixas de destaque do site. Agende início e fim, troque a ordem e acompanhe os cliques." />
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="space-y-6">
          {groups.map(({ p, items }) => (
            <Panel key={p} title={PLACEMENT_INFO[p].label} description={`${PLACEMENT_INFO[p].hint}. Tamanho recomendado: ${PLACEMENT_INFO[p].size}.`}>
              {items.length === 0 ? (
                <EmptyState title="Nenhum banner nesta posição" action={<Link href={`/admin/banners?nova=${p}#form`} className="text-sm font-semibold text-brand-700 hover:underline">Adicionar</Link>} />
              ) : (
                <ul className="space-y-3">
                  {items.map((b) => {
                    const st = STATE[bannerState(b, now)];
                    return (
                      <li key={b.id} className="flex flex-col gap-3 rounded-xl border border-line p-3 sm:flex-row">
                        <img src={mediaUrl(b.imagePath)} alt="" className="aspect-[4/1] w-full rounded-lg bg-slate-100 object-cover sm:w-56" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">{b.title}</span>
                            <Badge tone={st.tone}>{st.label}</Badge>
                            {b.sponsored && <Badge>Publicidade</Badge>}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-muted" title={b.linkUrl}>{b.linkUrl}</p>
                          <p className="tabular mt-1 text-xs text-muted">
                            Ordem {b.sortOrder} · {formatNumber(b.clickCount)} cliques
                            {b.startsAt ? ` · de ${formatDateTime(b.startsAt)}` : ""}
                            {b.endsAt ? ` até ${formatDateTime(b.endsAt)}` : ""}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Link href={`/admin/banners?editar=${b.id}#form`} className="text-sm font-semibold text-brand-700 hover:underline">Editar</Link>
                            <form action={toggleBannerAction}><input type="hidden" name="id" value={b.id} /><SubmitButton size="sm" variant="secondary" pendingText="...">{b.active ? "Desativar" : "Ativar"}</SubmitButton></form>
                            <form action={deleteBannerAction}><input type="hidden" name="id" value={b.id} /><SubmitButton size="sm" variant="ghost" confirm={`Excluir o banner “${b.title}”?`} pendingText="...">Excluir</SubmitButton></form>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          ))}
        </div>
        <div id="form">
          <Panel title={editing ? `Editar: ${editing.title}` : "Novo banner"}>
            <BannerForm key={editing?.id ?? sp.nova ?? "new"} b={editing} placement={(Object.keys(PLACEMENT_INFO) as BannerPlacement[]).find((x) => x === sp.nova)} />
            {editing && <Link href="/admin/banners" className="mt-3 inline-block text-sm text-muted hover:underline">Cancelar edição</Link>}
          </Panel>
        </div>
      </div>
    </>
  );
}
