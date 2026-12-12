import { prisma } from "@/lib/db/prisma";

export interface StoreRatingSummary {
  average: number | null;
  count: number;
  mine: number | null;
}

/** Média e total de avaliações reais da loja (e a do visitante atual, se houver). */
export async function storeRatingSummary(storeId: string, visitorHash: string | null): Promise<StoreRatingSummary> {
  const [agg, mine] = await Promise.all([
    prisma.storeRating.aggregate({ where: { storeId }, _avg: { stars: true }, _count: { _all: true } }),
    visitorHash ? prisma.storeRating.findUnique({ where: { storeId_visitorHash: { storeId, visitorHash } }, select: { stars: true } }) : null,
  ]);
  return { average: agg._avg.stars ?? null, count: agg._count._all, mine: mine?.stars ?? null };
}

export async function rateStore(slug: string, visitorHash: string, stars: number): Promise<StoreRatingSummary> {
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, active: true } });
  if (!store || !store.active) throw new Error("Loja não encontrada.");
  await prisma.storeRating.upsert({
    where: { storeId_visitorHash: { storeId: store.id, visitorHash } },
    create: { storeId: store.id, visitorHash, stars },
    update: { stars },
  });
  return storeRatingSummary(store.id, visitorHash);
}
