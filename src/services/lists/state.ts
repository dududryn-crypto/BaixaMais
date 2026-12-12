import type { CurationStatus, DealAvailability, DealStatus } from "@prisma/client";
import { centsToDecimalString, toCents } from "@/lib/utils/money";

/**
 * Regras puras (sem banco) do carrinho e da lista de desejos: situação de cada item,
 * variação de preço desde que foi salvo, totais e mesclagem visitante → conta.
 */

export type ItemState = "active" | "checking" | "unavailable" | "ended" | "expired";

export interface DealSnapshot {
  status: DealStatus;
  availability: DealAvailability;
  curationStatus: CurationStatus;
  publishedAt: Date | null;
  expiresAt: Date | null;
  endedAt: Date | null;
  promotionalPrice: string;
}

export const ITEM_STATE_LABEL: Record<ItemState, string> = {
  active: "Oferta ativa",
  checking: "Verificando preço",
  unavailable: "Indisponível no momento",
  ended: "Oferta encerrada",
  expired: "Oferta expirada",
};

export function itemState(d: DealSnapshot, now = new Date()): ItemState {
  if (d.expiresAt && d.expiresAt.getTime() <= now.getTime()) return "expired";
  if (d.endedAt || d.availability === "EXPIRED") return "ended";
  if (d.status !== "PUBLISHED" && d.status !== "SCHEDULED") return "unavailable";
  if (d.curationStatus === "REJECTED" || d.curationStatus === "SUSPENDED") return "unavailable";
  if (!d.publishedAt || d.publishedAt.getTime() > now.getTime()) return "unavailable";
  if (d.availability === "ACTIVE" || d.availability === "PRICE_CHANGED") return "active";
  if (d.availability === "CHECK_PENDING") return "checking";
  return "unavailable";
}

/** Item que ainda pode ser comprado (entra no total estimado) */
export function isBuyable(state: ItemState): boolean {
  return state === "active" || state === "checking";
}

export interface PriceChange {
  direction: "down" | "up" | "same";
  /** diferença absoluta (string decimal) */
  diff: string;
  /** variação percentual arredondada (positiva) */
  pct: number;
}

export function priceChange(savedPrice: string, currentPrice: string): PriceChange {
  const a = toCents(savedPrice) ?? 0;
  const b = toCents(currentPrice) ?? 0;
  if (a === b || a === 0) return { direction: "same", diff: "0.00", pct: 0 };
  const diff = Math.abs(b - a);
  return { direction: b < a ? "down" : "up", diff: centsToDecimalString(diff), pct: Math.round((diff / a) * 100) };
}

export interface TotalsInput {
  price: string;
  quantity: number;
  state: ItemState;
}

export function listTotals(items: TotalsInput[]) {
  let cents = 0;
  let units = 0;
  let excluded = 0;
  for (const i of items) {
    if (!isBuyable(i.state)) {
      excluded++;
      continue;
    }
    const q = Math.max(1, Math.min(MAX_QTY, Math.trunc(i.quantity)));
    cents += (toCents(i.price) ?? 0) * q;
    units += q;
  }
  return { subtotal: centsToDecimalString(cents), units, items: items.length, excluded };
}

export const MAX_QTY = 20;
export const MAX_ITEMS_PER_LIST = 200;

export function clampQty(n: unknown): number {
  const v = Math.trunc(Number(n));
  if (!Number.isFinite(v) || v < 1) return 1;
  return Math.min(MAX_QTY, v);
}

export interface MergeRow {
  id: string;
  dealId: string;
  quantity: number;
  priceAtAdd: string;
  createdAt: Date;
}

/**
 * Mescla os itens do visitante na conta. Itens que já existem na conta somam a quantidade
 * (limitada) e mantêm o preço salvo MAIS ANTIGO (é a referência que o usuário viu primeiro).
 */
export function planMerge(guest: MergeRow[], user: MergeRow[]) {
  const byDeal = new Map(user.map((u) => [u.dealId, u]));
  const updates: Array<{ id: string; quantity: number; priceAtAdd: string; createdAt: Date }> = [];
  const moves: string[] = [];
  const drops: string[] = [];
  for (const g of guest) {
    const u = byDeal.get(g.dealId);
    if (!u) {
      moves.push(g.id);
      continue;
    }
    const older = g.createdAt < u.createdAt ? g : u;
    updates.push({ id: u.id, quantity: Math.min(MAX_QTY, u.quantity + g.quantity), priceAtAdd: older.priceAtAdd, createdAt: older.createdAt });
    drops.push(g.id);
  }
  return { updates, moves, drops };
}

/**
 * Deve avisar sobre queda de preço? Só quando o novo preço é menor que o preço salvo
 * E menor que o último preço avisado (sem repetir), com queda mínima configurável.
 */
export function shouldNotifyDrop(opts: { priceAtAdd: string; lastNotifiedPrice: string | null; newPrice: string; minDropPct: number }): boolean {
  const saved = toCents(opts.priceAtAdd);
  const now = toCents(opts.newPrice);
  if (!saved || !now || now >= saved) return false;
  const pct = ((saved - now) / saved) * 100;
  if (pct < opts.minDropPct) return false;
  const last = toCents(opts.lastNotifiedPrice);
  return last === null || now < last;
}
