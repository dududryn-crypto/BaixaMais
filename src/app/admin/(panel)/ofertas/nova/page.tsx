import { prisma } from "@/lib/db/prisma";
import { PageHeader, Panel } from "@/components/admin/ui";
import { DealForm } from "@/components/admin/deal-form";
import { Notice } from "@/components/ui/primitives";
import { ensureCaptureCategory } from "@/services/whatsapp/capture-category";
import { titleFromText } from "@/services/whatsapp/capture-rules";

export const metadata = { title: "Nova oferta" };

type Props = { searchParams: Promise<{ link?: string; captura?: string }> };

export default async function NewDealPage({ searchParams }: Props) {
  const sp = await searchParams;
  const all = await prisma.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, parentId: true } });
  const categories = all.filter((c) => !c.parentId);
  const subcategories = all.filter((c) => c.parentId).map((c) => ({ id: c.id, name: c.name, parentId: c.parentId, parentName: categories.find((p) => p.id === c.parentId)?.name ?? "" }));
  const link = typeof sp.link === "string" && /^https?:\/\//.test(sp.link) ? sp.link.slice(0, 2000) : "";
  // Vindo da Central de Ofertas WhatsApp: reaproveita o que a captura já tem
  const capture =
    typeof sp.captura === "string" && /^[a-z0-9]{10,40}$/.test(sp.captura)
      ? await prisma.whatsappCapture.findUnique({ where: { id: sp.captura }, select: { id: true, title: true, price: true, originalPrice: true, couponCode: true, normalizedUrl: true, resolvedUrl: true, originalUrl: true, imageUrl: true, features: true, categoryId: true, subcategoryId: true, aiUsed: true, sources: { select: { text: true }, orderBy: { receivedAt: "asc" }, take: 1 } } })
      : null;
  // Sem IA, o nome vem da leitura da mensagem: relê com a regra atual (corrige capturas antigas com título errado)
  let capTitle = capture?.title ?? null;
  const srcText = capture?.sources[0]?.text;
  if (capture && !capture.aiUsed && srcText) {
    const fixed = titleFromText(srcText);
    if (fixed && fixed !== capTitle) {
      capTitle = fixed;
      await prisma.whatsappCapture.update({ where: { id: capture.id }, data: { title: fixed } }).catch(() => null);
    }
  }
  // Captura sem categoria (antiga ou a IA não respondeu): a IA escolhe agora pelo nome do produto
  const autoCat = capture && !capture.categoryId ? await ensureCaptureCategory(capture.id, capTitle) : null;
  const fmt = (d: { toString(): string } | null) => (d ? Number(d.toString()).toFixed(2).replace(".", ",") : undefined);
  // Link https vai no campo de link; foto do grupo (/media/...) vai como imagem atual (salva junto com a oferta)
  const capImage = capture?.imageUrl && /^https:\/\//.test(capture.imageUrl) ? capture.imageUrl : undefined;
  const capPhoto = capture?.imageUrl ?? undefined;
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
                  title: capTitle ?? undefined,
                  promotionalPrice: fmt(capture.price),
                  originalPrice: fmt(capture.originalPrice),
                  couponCode: capture.couponCode ?? undefined,
                  originalLink: capture.normalizedUrl ?? capture.resolvedUrl ?? capture.originalUrl ?? link,
                  imageUrl: capImage,
                  currentImage: capPhoto,
                  categoryId: capture.categoryId ?? autoCat?.categoryId ?? undefined,
                  subcategoryId: capture.subcategoryId ?? autoCat?.subcategoryId ?? undefined,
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
