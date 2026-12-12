import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db/prisma";
import { liveDealWhere } from "@/services/products/deals";
import { siteConfig } from "@/config/site";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const [deals, categories] = await Promise.all([
    prisma.deal.findMany({ where: { AND: [liveDealWhere(), { isDemo: false }] }, select: { slug: true, updatedAt: true }, orderBy: { publishedAt: "desc" }, take: 5000 }),
    prisma.category.findMany({ where: { active: true }, select: { slug: true, updatedAt: true } }),
  ]);
  return [
    { url: `${base}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/ofertas`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${base}/categorias`, changeFrequency: "daily", priority: 0.6 },
    ...categories.map((c) => ({ url: `${base}/categorias/${c.slug}`, lastModified: c.updatedAt, changeFrequency: "daily" as const, priority: 0.7 })),
    ...deals.map((d) => ({ url: `${base}/ofertas/${d.slug}`, lastModified: d.updatedAt, changeFrequency: "daily" as const, priority: 0.8 })),
  ];
}
