import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { liveDealWhere } from "@/services/products/deals";

export function ctr(clicks: number, views: number): number | null {
  if (views <= 0) return null;
  return Math.round((clicks / views) * 10000) / 100;
}

export interface DailyPoint {
  day: string; // YYYY-MM-DD
  views: number;
  clicks: number;
}

/** Série diária (fuso America/Sao_Paulo) preenchendo dias sem eventos com zero. */
export async function dailySeries(days: number, now = new Date()): Promise<DailyPoint[]> {
  const since = new Date(now.getTime() - days * 86_400_000);
  // SQL parametrizado (tagged template) — sem concatenação de strings
  const views = await prisma.$queryRaw<Array<{ day: string; n: bigint }>>(Prisma.sql`
    SELECT to_char(date_trunc('day', "viewedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS day, COUNT(*)::bigint AS n
    FROM "PageView" WHERE "viewedAt" >= ${since} GROUP BY 1`);
  const clicks = await prisma.$queryRaw<Array<{ day: string; n: bigint }>>(Prisma.sql`
    SELECT to_char(date_trunc('day', "clickedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo'), 'YYYY-MM-DD') AS day, COUNT(*)::bigint AS n
    FROM "ClickEvent" WHERE "clickedAt" >= ${since} GROUP BY 1`);
  return fillDays(days, now, views, clicks);
}

export function fillDays(
  days: number,
  now: Date,
  views: Array<{ day: string; n: bigint | number }>,
  clicks: Array<{ day: string; n: bigint | number }>,
): DailyPoint[] {
  const vm = new Map(views.map((v) => [v.day, Number(v.n)]));
  const cm = new Map(clicks.map((c) => [c.day, Number(c.n)]));
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
  const out: DailyPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = fmt.format(new Date(now.getTime() - i * 86_400_000));
    out.push({ day, views: vm.get(day) ?? 0, clicks: cm.get(day) ?? 0 });
  }
  return out;
}

export async function dashboardMetrics() {
  const now = new Date();
  const [live, latest, alerts] = await Promise.all([
    prisma.deal.count({ where: { ...liveDealWhere(now), isDemo: false } }),
    prisma.deal.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, title: true, status: true, availability: true, promotionalPrice: true, viewCount: true, clickCount: true, createdAt: true, isDemo: true },
    }),
    prisma.adminAlert.findMany({ where: { readAt: null }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  return {
    live,
    latest,
    alerts,
  };
}

export async function topDeals(days: number, take = 10) {
  const since = new Date(Date.now() - days * 86_400_000);
  const [views, clicks] = await Promise.all([
    prisma.pageView.groupBy({ by: ["dealId"], where: { viewedAt: { gte: since } }, _count: { _all: true } }),
    prisma.clickEvent.groupBy({ by: ["dealId"], where: { clickedAt: { gte: since } }, _count: { _all: true } }),
  ]);
  const map = new Map<string, { views: number; clicks: number }>();
  for (const v of views) map.set(v.dealId, { views: v._count._all, clicks: 0 });
  for (const c of clicks) map.set(c.dealId, { views: map.get(c.dealId)?.views ?? 0, clicks: c._count._all });
  const ids = [...map.entries()].sort((a, b) => b[1].clicks - a[1].clicks || b[1].views - a[1].views).slice(0, take).map(([id]) => id);
  const deals = await prisma.deal.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, slug: true } });
  return ids
    .map((id) => {
      const d = deals.find((x) => x.id === id);
      const m = map.get(id)!;
      return d ? { ...d, ...m, ctr: ctr(m.clicks, m.views) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

export async function sourceBreakdown(days: number) {
  const since = new Date(Date.now() - days * 86_400_000);
  const rows = await prisma.pageView.groupBy({
    by: ["source"],
    where: { viewedAt: { gte: since } },
    _count: { _all: true },
    orderBy: { _count: { source: "desc" } },
  });
  return rows.map((r) => ({ source: r.source ?? "desconhecido", views: r._count._all }));
}
