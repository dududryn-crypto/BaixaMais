import { describe, expect, it } from "vitest";
import { clampQty, itemState, listTotals, planMerge, priceChange, shouldNotifyDrop, type DealSnapshot } from "@/services/lists/state";

const now = new Date("2026-11-23T12:00:00Z");
const base: DealSnapshot = {
  status: "PUBLISHED",
  availability: "ACTIVE",
  curationStatus: "APPROVED",
  publishedAt: new Date("2026-11-20T00:00:00Z"),
  expiresAt: null,
  endedAt: null,
  promotionalPrice: "100.00",
};

describe("carrinho e lista de desejos — situação do item", () => {
  it("oferta publicada e disponível é ativa", () => {
    expect(itemState(base, now)).toBe("active");
    expect(itemState({ ...base, availability: "PRICE_CHANGED" }, now)).toBe("active");
    expect(itemState({ ...base, availability: "CHECK_PENDING" }, now)).toBe("checking");
  });
  it("identifica expiradas, encerradas e indisponíveis", () => {
    expect(itemState({ ...base, expiresAt: new Date("2026-11-22T00:00:00Z") }, now)).toBe("expired");
    expect(itemState({ ...base, endedAt: new Date("2026-11-22T00:00:00Z"), availability: "OUT_OF_STOCK" }, now)).toBe("ended");
    expect(itemState({ ...base, availability: "OUT_OF_STOCK" }, now)).toBe("unavailable");
    expect(itemState({ ...base, curationStatus: "SUSPENDED" }, now)).toBe("unavailable");
    expect(itemState({ ...base, status: "PAUSED" }, now)).toBe("unavailable");
    expect(itemState({ ...base, availability: "ERROR" }, now)).toBe("unavailable");
  });
});

describe("variação de preço desde que foi salvo", () => {
  it("detecta queda, alta e estabilidade", () => {
    expect(priceChange("100.00", "80.00")).toMatchObject({ direction: "down", diff: "20.00", pct: 20 });
    expect(priceChange("100.00", "110.50")).toMatchObject({ direction: "up", diff: "10.50", pct: 11 });
    expect(priceChange("99.90", "99.90")).toMatchObject({ direction: "same" });
  });
});

describe("totais do carrinho", () => {
  it("soma só itens compráveis, respeitando a quantidade", () => {
    const t = listTotals([
      { price: "10.00", quantity: 2, state: "active" },
      { price: "5.55", quantity: 1, state: "checking" },
      { price: "999.00", quantity: 1, state: "ended" },
      { price: "50.00", quantity: 3, state: "unavailable" },
    ]);
    expect(t.subtotal).toBe("25.55");
    expect(t.units).toBe(3);
    expect(t.excluded).toBe(2);
  });
  it("limita a quantidade", () => {
    expect(clampQty(0)).toBe(1);
    expect(clampQty("abc")).toBe(1);
    expect(clampQty(3.7)).toBe(3);
    expect(clampQty(500)).toBe(20);
  });
});

describe("migração do visitante para a conta", () => {
  it("move itens novos, soma repetidos e mantém o preço salvo mais antigo", () => {
    const guest = [
      { id: "g1", dealId: "d1", quantity: 2, priceAtAdd: "90.00", createdAt: new Date("2026-11-01") },
      { id: "g2", dealId: "d2", quantity: 1, priceAtAdd: "50.00", createdAt: new Date("2026-11-10") },
    ];
    const user = [{ id: "u1", dealId: "d1", quantity: 19, priceAtAdd: "95.00", createdAt: new Date("2026-11-05") }];
    const plan = planMerge(guest, user);
    expect(plan.moves).toEqual(["g2"]);
    expect(plan.drops).toEqual(["g1"]);
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]).toMatchObject({ id: "u1", quantity: 20, priceAtAdd: "90.00" });
  });
});

describe("aviso de queda de preço", () => {
  it("avisa só quando cai abaixo do salvo e do último aviso, com queda mínima", () => {
    expect(shouldNotifyDrop({ priceAtAdd: "100.00", lastNotifiedPrice: null, newPrice: "94.00", minDropPct: 5 })).toBe(true);
    expect(shouldNotifyDrop({ priceAtAdd: "100.00", lastNotifiedPrice: null, newPrice: "97.00", minDropPct: 5 })).toBe(false);
    expect(shouldNotifyDrop({ priceAtAdd: "100.00", lastNotifiedPrice: "90.00", newPrice: "92.00", minDropPct: 5 })).toBe(false);
    expect(shouldNotifyDrop({ priceAtAdd: "100.00", lastNotifiedPrice: "90.00", newPrice: "85.00", minDropPct: 5 })).toBe(true);
    expect(shouldNotifyDrop({ priceAtAdd: "100.00", lastNotifiedPrice: null, newPrice: "120.00", minDropPct: 5 })).toBe(false);
  });
});
