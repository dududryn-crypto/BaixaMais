import { prisma } from "@/lib/db/prisma";
import { PageHeader, Panel } from "@/components/admin/ui";
import { DealForm } from "@/components/admin/deal-form";
import { Notice } from "@/components/ui/primitives";

export const metadata = { title: "Nova oferta" };

type Props = { searchParams: Promise<{ link?: string; captura?: string }> };

export default async function NewDealPage({ searchParams }: Props) {
  const sp = await searchParams;
  const all = await prisma.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, parentId: true } });
  const categories = all.filter((c) => !c.parentId);
  const subcategories = all.filter((c) => c.parentId).map((c) => ({ id: c.id, name: c.name, parentName: categories.find((p) => p.id === c.parentId)?.name ?? "" }));
  const link = typeof sp.link === "string" && /^https?:\/\//.test(sp.link) ? sp.link.slice(0, 2000) : "";
  // Vindo da Central de Ofertas WhatsApp: reaproveita o que a captura já tem
  const capture =
    typeof sp.captura === "string" && /^[a-z0-9]{10,40}$/.test(sp.captura)
      ? await prisma.whatsappCapture.findUnique({ where: { id: sp.captura }, select: { id: true, title: true, price: true, originalPrice: true, couponCode: true, normalizedUrl: true, resolvedUrl: true, originalUrl: true, imageUrl: true, features: true } })
      : null;
  const fmt = (d: { toString(): string } | null) => (d ? Number(d.toString()).toFixed(2).replace(".", ",") : undefined);
  const capImage = capture?.imageUrl && /^https:\/\//.test(capture.imageUrl) ? capture.imageUrl : undefined;
  return (
    <>
      <PageHeader title="Cadastrar oferta" description="Confira preço e disponibilidade na loja antes de salvar." />
      {capture && (
        <div className="mb-4">
          <Notice tone="info">Dados preenchidos a partir da Central de Ofertas WhatsApp. Confira na loja antes de salvar; ao salvar, a captura fica marcada como Adicionada.</Notice>
        </div>
      )}
      <Panel>
        <DealForm
          defaults={
            capture
              ? {
                  captureId: capture.id,
                  title: capture.title ?? undefined,
                  promotionalPrice: fmt(capture.price),
                  originalPrice: fmt(capture.originalPrice),
                  couponCode: capture.couponCode ?? undefined,
                  originalLink: capture.normalizedUrl ?? capture.resolvedUrl ?? capture.originalUrl ?? link,
                  imageUrl: capImage,
                  highlights: Array.isArray(capture.features) ? (capture.features as unknown[]).filter((f): f is string => typeof f === "string").join("\n") : undefined,
                }
              : { originalLink: link }
          }
          categories={categories}
          subcategories={subcategories}
        />
      </Panel>
    </>
  );
}
