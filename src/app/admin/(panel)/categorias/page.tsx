import Link from "next/link";
import { prisma } from "@/lib/db/prisma";
import { PageHeader, Panel, Flash } from "@/components/admin/ui";
import { CategoryForm } from "@/components/admin/forms";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { deleteCategoryAction } from "../actions";

export const metadata = { title: "Categorias" };

type Props = { searchParams: Promise<{ editar?: string; ok?: string; erro?: string; detail?: string }> };

export default async function CategoriesAdminPage({ searchParams }: Props) {
  const sp = await searchParams;
  const all = await prisma.category.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { products: true, subProducts: true } } },
  });
  // Exibe cada categoria principal seguida das suas subcategorias
  const parents = all.filter((c) => !c.parentId);
  const categories = parents.flatMap((p) => [p, ...all.filter((c) => c.parentId === p.id)]);
  const orphans = all.filter((c) => c.parentId && !parents.some((p) => p.id === c.parentId));
  categories.push(...orphans);
  const editing = sp.editar ? all.find((c) => c.id === sp.editar) : undefined;
  return (
    <>
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />
      <PageHeader title="Categorias" description="Organizam o site público e orientam a classificação da IA." />
      <Panel title={editing ? `Editar: ${editing.name}` : "Nova categoria"} className="mb-6">
        <CategoryForm key={editing?.id ?? "new"} defaults={editing} parents={parents.map((p) => ({ id: p.id, name: p.name }))} />
      </Panel>
      {categories.length === 0 ? (
        <EmptyState title="Nenhuma categoria" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-slate-50 text-left text-xs text-muted">
              <tr><th className="px-4 py-3 font-medium">Nome</th><th className="px-3 py-3 font-medium">Slug</th><th className="px-3 py-3 font-medium">Mercado Livre</th><th className="px-3 py-3 font-medium">Produtos</th><th className="px-3 py-3 font-medium">Ações</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {categories.map((c) => (
                <tr key={c.id}>
                  <td className={`px-4 py-3 ${c.parentId ? "pl-10 text-ink-soft" : "font-semibold"}`}>
                    {c.parentId ? "› " : ""}
                    {c.name} {!c.active && <Badge>Inativa</Badge>}
                  </td>
                  <td className="px-3 py-3 text-muted">/{c.slug}</td>
                  <td className="px-3 py-3">{c.externalCategoryId ?? "—"}</td>
                  <td className="tabular px-3 py-3">{c.parentId ? c._count.subProducts : c._count.products}</td>
                  <td className="px-3 py-3">
                    <div className="flex gap-1">
                      <Link href={`/admin/categorias?editar=${c.id}`} className="inline-flex h-8 items-center rounded-lg px-3 text-[0.8rem] font-semibold hover:bg-brand-50">Editar</Link>
                      <form action={deleteCategoryAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <SubmitButton variant="danger" size="sm" confirm={`Excluir "${c.name}"? Os produtos ficam sem categoria.`}>Excluir</SubmitButton>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
