import { Prisma, type SavedListKind } from "@prisma/client";
import { storeDisplayName } from "@/lib/store-name";
import { prisma } from "@/lib/db/prisma";
import { audit } from "@/services/audit/audit";
import { PLATFORM_LABEL } from "@/services/integrations/registry";
import { getSettings } from "@/services/settings/settings";
import { formatBRL } from "@/lib/utils/money";
import {
  clampQty,
  isBuyable,
  itemState,
  listTotals,
  MAX_ITEMS_PER_LIST,
  planMerge,
  priceChange,
  shouldNotifyDrop,
  type ItemState,
  type PriceChange,
} from "./state";

/**
 * Carrinho e lista de desejos. Um único serviço para os dois (mesmo modelo SavedItem):
 * - dono = conta logada (userId) ou visitante (HMAC da sessão anônima, sem dado pessoal);
 * - ao entrar na conta, os itens do visitante são mesclados (nada se perde);
 * - preço e disponibilidade vêm SEMPRE da oferta (atualizada pela equipe).
 * Não há checkout: a compra acontece na loja, pelo mesmo link do botão "Pegar".
 */

export type Owner = { userId: string; visitorHash?: never } | { visitorHash: string; userId?: never };

export class ListError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
    this.name = "ListError";
  }
}

function ownerWhere(o: Owner): Prisma.SavedItemWhereInput {
  return o.userId ? { userId: o.userId } : { visitorHash: o.visitorHash, userId: null };
}

const itemInclude = {
  deal: {
    select: {
      id: true,
      slug: true,
      title: true,
      promotionalPrice: true,
      originalPrice: true,
      showDiscount: true,
      affiliateLink: true,
      originalLink: true,
      originalLinkAllowed: true,
      isDemo: true,
      status: true,
      availability: true,
      curationStatus: true,
      publishedAt: true,
      expiresAt: true,
      endedAt: true,
      couponCode: true,
      freeShipping: true,
      store: { select: { name: true } },
      product: { select: { imageUrl: true, platform: true } },
    },
  },
} satisfies Prisma.SavedItemInclude;

type ItemRow = Prisma.SavedItemGetPayload<{ include: typeof itemInclude }>;

export interface ListItemView {
  id: string;
  dealId: string;
  slug: string;
  title: string;
  imageUrl: string | null;
  storeName: string;
  quantity: number;
  price: string;
  originalPrice: string | null;
  priceAtAdd: string;
  lowestPrice: string | null;
  change: PriceChange;
  state: ItemState;
  buyable: boolean;
  /** Link de compra (afiliado ou original permitido) — null quando não pode ser comprado */
  buyLink: string | null;
  couponCode: string | null;
  freeShipping: boolean | null;
  addedAt: string;
}

function toView(r: ItemRow, now = new Date()): ListItemView {
  const d = r.deal;
  const state = itemState(
    {
      status: d.status,
      availability: d.availability,
      curationStatus: d.curationStatus,
      publishedAt: d.publishedAt,
      expiresAt: d.expiresAt,
      endedAt: d.endedAt,
      promotionalPrice: d.promotionalPrice.toString(),
    },
    now,
  );
  const buyable = isBuyable(state);
  const link = d.isDemo ? null : (d.affiliateLink ?? (d.originalLinkAllowed ? d.originalLink : null));
  const price = d.promotionalPrice.toString();
  return {
    id: r.id,
    dealId: d.id,
    slug: d.slug,
    title: d.title,
    imageUrl: d.product.imageUrl,
    storeName: storeDisplayName({ originalLink: d.originalLink, affiliateLink: d.affiliateLink, storeName: d.store?.name, fallback: PLATFORM_LABEL[d.product.platform] }),
    quantity: r.quantity,
    price,
    originalPrice: d.showDiscount && d.originalPrice ? d.originalPrice.toString() : null,
    priceAtAdd: r.priceAtAdd.toString(),
    lowestPrice: r.lowestPrice?.toString() ?? null,
    change: priceChange(r.priceAtAdd.toString(), price),
    state,
    buyable,
    buyLink: buyable ? link : null,
    couponCode: buyable ? d.couponCode : null,
    freeShipping: d.freeShipping,
    addedAt: r.createdAt.toISOString(),
  };
}

export async function getList(owner: Owner, kind: SavedListKind) {
  const rows = await prisma.savedItem.findMany({ where: { ...ownerWhere(owner), kind }, include: itemInclude, orderBy: { createdAt: "desc" }, take: MAX_ITEMS_PER_LIST });
  const items = rows.map((r) => toView(r));
  const totals = listTotals(items.map((i) => ({ price: i.price, quantity: i.quantity, state: i.state })));
  // Economia em relação ao "de" da loja (só itens compráveis com desconto comprovado)
  return { items, totals, priceDrops: items.filter((i) => i.change.direction === "down").length, issues: items.filter((i) => !i.buyable).length };
}

/** Estado leve para os botões do site (ids salvos + contadores) */
export async function getListState(owner: Owner | null) {
  if (!owner) return { cart: [] as string[], wishlist: [] as string[], cartUnits: 0 };
  const rows = await prisma.savedItem.findMany({ where: ownerWhere(owner), select: { kind: true, dealId: true, quantity: true }, take: MAX_ITEMS_PER_LIST * 2 });
  const cart = rows.filter((r) => r.kind === "CART");
  return { cart: cart.map((r) => r.dealId), wishlist: rows.filter((r) => r.kind === "WISHLIST").map((r) => r.dealId), cartUnits: cart.reduce((n, r) => n + r.quantity, 0) };
}

async function assertDealSavable(dealId: string) {
  const deal = await prisma.deal.findUnique({ where: { id: dealId }, select: { id: true, status: true, publishedAt: true, promotionalPrice: true } });
  // Só ofertas que já foram publicadas podem ser salvas (rascunhos não existem para o público)
  if (!deal || !deal.publishedAt || deal.status === "DRAFT") throw new ListError("Oferta não encontrada.", 404);
  return deal;
}

export async function addItem(owner: Owner, kind: SavedListKind, dealId: string, quantity = 1) {
  const deal = await assertDealSavable(dealId);
  const where = ownerWhere(owner);
  const existing = await prisma.savedItem.findFirst({ where: { ...where, kind, dealId } });
  if (existing) {
    if (kind === "CART") await prisma.savedItem.update({ where: { id: existing.id }, data: { quantity: clampQty(existing.quantity + quantity) } });
    return { added: false };
  }
  const count = await prisma.savedItem.count({ where: { ...where, kind } });
  if (count >= MAX_ITEMS_PER_LIST) throw new ListError(`Limite de ${MAX_ITEMS_PER_LIST} itens atingido. Remova alguns para adicionar novos.`);
  try {
    await prisma.savedItem.create({
      data: {
        kind,
        userId: owner.userId ?? null,
        visitorHash: owner.userId ? null : owner.visitorHash,
        dealId,
        quantity: kind === "CART" ? clampQty(quantity) : 1,
        priceAtAdd: deal.promotionalPrice,
        lowestPrice: deal.promotionalPrice,
      },
    });
  } catch (e) {
    // Clique duplo simultâneo: a restrição única já garante um só item
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { added: false };
    throw e;
  }
  return { added: true };
}

export async function removeItem(owner: Owner, kind: SavedListKind, dealId: string) {
  const r = await prisma.savedItem.deleteMany({ where: { ...ownerWhere(owner), kind, dealId } });
  return { removed: r.count > 0 };
}

export async function setQuantity(owner: Owner, dealId: string, quantity: number) {
  const r = await prisma.savedItem.updateMany({ where: { ...ownerWhere(owner), kind: "CART", dealId }, data: { quantity: clampQty(quantity) } });
  if (!r.count) throw new ListError("Item não está no carrinho.", 404);
  return { quantity: clampQty(quantity) };
}

/** Move entre carrinho e lista de desejos mantendo o preço de referência salvo */
export async function moveItem(owner: Owner, from: SavedListKind, dealId: string) {
  const to: SavedListKind = from === "CART" ? "WISHLIST" : "CART";
  const where = ownerWhere(owner);
  const src = await prisma.savedItem.findFirst({ where: { ...where, kind: from, dealId } });
  if (!src) throw new ListError("Item não encontrado.", 404);
  const dest = await prisma.savedItem.findFirst({ where: { ...where, kind: to, dealId } });
  await prisma.$transaction([
    ...(dest
      ? [prisma.savedItem.update({ where: { id: dest.id }, data: { priceAtAdd: src.createdAt < dest.createdAt ? src.priceAtAdd : dest.priceAtAdd } })]
      : [prisma.savedItem.update({ where: { id: src.id }, data: { kind: to, quantity: to === "CART" ? clampQty(src.quantity) : 1 } })]),
    ...(dest ? [prisma.savedItem.delete({ where: { id: src.id } })] : []),
  ]);
  return { to };
}

/** Ao entrar/cadastrar: traz os itens do visitante para a conta (sem duplicar). */
export async function mergeVisitorIntoUser(visitorHash: string, userId: string) {
  const guest = await prisma.savedItem.findMany({ where: { visitorHash, userId: null } });
  if (!guest.length) return { merged: 0 };
  const userItems = await prisma.savedItem.findMany({ where: { userId, dealId: { in: guest.map((g) => g.dealId) } } });
  let merged = 0;
  for (const kind of ["CART", "WISHLIST"] as const) {
    const g = guest.filter((x) => x.kind === kind).map((x) => ({ id: x.id, dealId: x.dealId, quantity: x.quantity, priceAtAdd: x.priceAtAdd.toString(), createdAt: x.createdAt }));
    const u = userItems.filter((x) => x.kind === kind).map((x) => ({ id: x.id, dealId: x.dealId, quantity: x.quantity, priceAtAdd: x.priceAtAdd.toString(), createdAt: x.createdAt }));
    const plan = planMerge(g, u);
    await prisma.$transaction([
      ...plan.updates.map((up) =>
        prisma.savedItem.update({ where: { id: up.id }, data: { quantity: kind === "CART" ? up.quantity : 1, priceAtAdd: new Prisma.Decimal(up.priceAtAdd), createdAt: up.createdAt } }),
      ),
      ...(plan.moves.length ? [prisma.savedItem.updateMany({ where: { id: { in: plan.moves } }, data: { userId, visitorHash: null } })] : []),
      ...(plan.drops.length ? [prisma.savedItem.deleteMany({ where: { id: { in: plan.drops } } })] : []),
    ]);
    merged += plan.moves.length + plan.updates.length;
  }
  return { merged };
}

/**
 * Chamado quando a equipe muda o preço de uma oferta no ar.
 * Atualiza o menor preço visto e, em queda, cria avisos para contas que salvaram o item.
 * Não consulta a loja: usa apenas a leitura que o monitor já fez.
 */
export async function onDealPriceChanged(dealId: string, newPrice: string) {
  const settings = await getSettings();
  const minDrop = settings["lists.minDropPct"];
  const price = new Prisma.Decimal(newPrice);
  await prisma.savedItem.updateMany({ where: { dealId, OR: [{ lowestPrice: null }, { lowestPrice: { gt: price } }] }, data: { lowestPrice: price } });

  const candidates = await prisma.savedItem.findMany({
    where: { dealId, userId: { not: null }, user: { active: true, notifyPriceDrops: true } },
    select: { id: true, userId: true, kind: true, priceAtAdd: true, lastNotifiedPrice: true, deal: { select: { title: true } } },
  });
  const notify = candidates.filter((c) =>
    shouldNotifyDrop({ priceAtAdd: c.priceAtAdd.toString(), lastNotifiedPrice: c.lastNotifiedPrice?.toString() ?? null, newPrice, minDropPct: minDrop }),
  );
  if (!notify.length) return { notified: 0 };
  // Um aviso por conta, mesmo que o item esteja nas duas listas
  const byUser = new Map<string, (typeof notify)[number]>();
  for (const n of notify) if (!byUser.has(n.userId!)) byUser.set(n.userId!, n);
  await prisma.$transaction([
    ...[...byUser.values()].map((n) => {
      const ch = priceChange(n.priceAtAdd.toString(), newPrice);
      return prisma.userNotification.create({
        data: {
          userId: n.userId!,
          dealId,
          type: "price_drop",
          title: `Baixou ${ch.pct}%: ${n.deal.title}`.slice(0, 200),
          message: `Você salvou por ${formatBRL(n.priceAtAdd.toString())}; agora está ${formatBRL(newPrice)}.`,
        },
      });
    }),
    prisma.savedItem.updateMany({ where: { id: { in: notify.map((n) => n.id) } }, data: { lastNotifiedPrice: price } }),
  ]);
  await audit("USER_LISTS", "INFO", `Queda de preço avisada a ${byUser.size} conta(s).`, { dealId, context: { newPrice } });
  return { notified: byUser.size };
}

/** Oferta voltou a ficar disponível: avisa quem tem o item na lista de desejos */
export async function onDealBackInStock(dealId: string) {
  const items = await prisma.savedItem.findMany({
    where: { dealId, kind: "WISHLIST", userId: { not: null }, user: { active: true, notifyPriceDrops: true } },
    select: { userId: true, deal: { select: { title: true, promotionalPrice: true } } },
    distinct: ["userId"],
  });
  if (!items.length) return { notified: 0 };
  await prisma.userNotification.createMany({
    data: items.map((i) => ({
      userId: i.userId!,
      dealId,
      type: "back_in_stock",
      title: `Disponível de novo: ${i.deal.title}`.slice(0, 200),
      message: `A oferta voltou por ${formatBRL(i.deal.promotionalPrice.toString())}.`,
    })),
  });
  return { notified: items.length };
}

export async function listNotifications(userId: string, take = 30) {
  return prisma.userNotification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, type: true, title: true, message: true, readAt: true, createdAt: true, deal: { select: { slug: true } } },
  });
}

export async function unreadCount(userId: string) {
  return prisma.userNotification.count({ where: { userId, readAt: null } });
}

export async function markAllRead(userId: string) {
  await prisma.userNotification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
}

/** Remove itens de visitantes inativos (sem conta) — chamado pela manutenção periódica */
export async function purgeStaleVisitorItems(days = 90) {
  const r = await prisma.savedItem.deleteMany({ where: { userId: null, updatedAt: { lt: new Date(Date.now() - days * 86_400_000) } } });
  return r.count;
}

/** Métricas agregadas para o painel — sem nenhum dado pessoal */
export async function listMetrics() {
  const [byKind, owners, topWish, topCart, notifs, users] = await Promise.all([
    prisma.savedItem.groupBy({ by: ["kind"], _count: { _all: true }, _sum: { quantity: true } }),
    prisma.savedItem.groupBy({ by: ["kind", "userId"], where: { userId: { not: null } }, _count: { _all: true } }),
    prisma.savedItem.groupBy({ by: ["dealId"], where: { kind: "WISHLIST" }, _count: { _all: true }, orderBy: { _count: { dealId: "desc" } }, take: 10 }),
    prisma.savedItem.groupBy({ by: ["dealId"], where: { kind: "CART" }, _count: { _all: true }, orderBy: { _count: { dealId: "desc" } }, take: 10 }),
    prisma.userNotification.count({ where: { type: "price_drop", createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } }),
    prisma.user.count(),
  ]);
  const ids = [...new Set([...topWish, ...topCart].map((t) => t.dealId))];
  const deals = await prisma.deal.findMany({ where: { id: { in: ids } }, select: { id: true, title: true, slug: true, promotionalPrice: true } });
  const dealMap = new Map(deals.map((d) => [d.id, d]));
  const k = (kind: SavedListKind) => byKind.find((b) => b.kind === kind);
  const mapTop = (rows: typeof topWish) => rows.map((r) => ({ count: r._count._all, deal: dealMap.get(r.dealId) ?? null })).filter((r) => r.deal);
  return {
    users,
    cart: { items: k("CART")?._count._all ?? 0, units: k("CART")?._sum.quantity ?? 0, accounts: owners.filter((o) => o.kind === "CART").length },
    wishlist: { items: k("WISHLIST")?._count._all ?? 0, accounts: owners.filter((o) => o.kind === "WISHLIST").length },
    topWishlist: mapTop(topWish),
    topCart: mapTop(topCart),
    priceDropNotices30d: notifs,
  };
}
