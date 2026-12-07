import Link from "next/link";
import { prisma } from "@/lib/db/prisma";
import { requireAdmin } from "@/lib/auth/session";
import { storeProfile } from "@/lib/store-name";
import { Flash, PageHeader, Panel } from "@/components/admin/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { ImagePicker } from "@/components/admin/image-picker";
import { removeStoreLogoAction, saveStoreLogoAction } from "../actions";

export const metadata = { title: "Lojas" };

type Props = { searchParams: Promise<{ ok?: string; erro?: string; detail?: string; editar?: string }> };

export default async function StoresAdminPage({ searchParams }: Props) {
  await requireAdmin("ADMIN");
  const sp = await searchParams;
  const stores = await prisma.store.findMany({
    where: { slug: { not: "loja-demonstracao" } },
    orderBy: { name: "asc" },
    select: { id: true, name: true, slug: true, logoUrl: true, active: true, _count: { select: { deals: true } } },
  });
  const editing = stores.find((s) => s.slug === sp.editar);

  return (
    <div>
      <PageHeader title="Lojas" description="Envie o logo de cada loja. Ele aparece nos cards das ofertas, na página da oferta, no menu Lojas e na página de cada loja." />
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />

      {editing && (
        <Panel title={`Logo: ${storeProfile(editing.slug)?.fullName ?? editing.name}`} description="Use uma imagem quadrada ou redonda, com fundo branco ou transparente (PNG). Recomendado: 256 × 256 px." className="mb-6">
          <form action={saveStoreLogoAction} className="space-y-4">
            <input type="hidden" name="slug" value={editing.slug} />
            <ImagePicker name="logo" label="Logo da loja" hint="PNG, JPG ou WebP, até 6 MB. Cole com Ctrl+V, arraste ou escolha do computador." current={editing.logoUrl} />
            <div className="flex flex-wrap items-center gap-3">
              <SubmitButton pendingText="Salvando...">Salvar logo</SubmitButton>
              <Link href="/admin/lojas" className="text-sm font-semibold text-muted hover:text-ink">Cancelar</Link>
            </div>
          </form>
        </Panel>
      )}

      <Panel title="Lojas cadastradas">
        <ul className="divide-y divide-line-soft">
          {stores.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-4 py-3">
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full border border-line bg-white">
                {s.logoUrl ? <img src={s.logoUrl} alt="" className="h-full w-full object-contain p-1.5" /> : <span className="text-xs font-semibold text-muted">sem logo</span>}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{storeProfile(s.slug)?.fullName ?? s.name}</p>
                <p className="text-xs text-muted">
                  /lojas/{s.slug} · {s._count.deals} {s._count.deals === 1 ? "oferta" : "ofertas"}
                  {!s.active && " · desativada"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Link href={`/admin/lojas?editar=${s.slug}`} className="inline-flex h-9 items-center rounded-lg bg-brand-500 px-3.5 text-sm font-semibold text-white hover:bg-brand-600">
                  {s.logoUrl ? "Trocar logo" : "Enviar logo"}
                </Link>
                {s.logoUrl && (
                  <form action={removeStoreLogoAction}>
                    <input type="hidden" name="slug" value={s.slug} />
                    <button type="submit" className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-sm font-semibold text-ink-soft hover:border-bad hover:text-bad">
                      Remover
                    </button>
                  </form>
                )}
                <Link href={`/lojas/${s.slug}`} target="_blank" className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-sm font-semibold text-ink-soft hover:border-brand-400">
                  Ver página
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
