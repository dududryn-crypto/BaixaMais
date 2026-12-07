/**
 * Testes de integridade do banco. Rodam contra um banco DESCARTÁVEL:
 *   TEST_DATABASE_URL=postgresql://.../faisca_test npx prisma migrate deploy
 *   TEST_DATABASE_URL=... npm run test:integration
 * São ignorados se TEST_DATABASE_URL não estiver definida.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient, Prisma } from "@prisma/client";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("integridade do banco", () => {
  const prisma = new PrismaClient({ datasourceUrl: url });
  const suffix = Date.now().toString(36);
  let productId = "";

  beforeAll(async () => {
    const p = await prisma.product.create({
      data: { title: "Teste", slug: `teste-${suffix}`, platform: "MERCADO_LIVRE", externalProductId: `MLBTEST${suffix}` },
    });
    productId = p.id;
  });
  afterAll(async () => {
    await prisma.deal.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.$disconnect();
  });

  it("impede produto duplicado por loja + ID externo", async () => {
    await expect(
      prisma.product.create({ data: { title: "Dup", slug: `dup-${suffix}`, platform: "MERCADO_LIVRE", externalProductId: `MLBTEST${suffix}` } }),
    ).rejects.toThrow();
  });

  it("armazena preços como Decimal exato", async () => {
    const deal = await prisma.deal.create({
      data: { productId, slug: `deal-${suffix}`, title: "Teste", promotionalPrice: new Prisma.Decimal("0.30"), originalLink: "https://x.com" },
    });
    const sum = deal.promotionalPrice.plus(new Prisma.Decimal("0.10"));
    expect(sum.toString()).toBe("0.4");
  });

  it("não permite apagar produto com oferta (Restrict)", async () => {
    await expect(prisma.product.delete({ where: { id: productId } })).rejects.toThrow();
  });

  it("apagar oferta remove eventos em cascata", async () => {
    const deal = await prisma.deal.findUniqueOrThrow({ where: { slug: `deal-${suffix}` } });
    await prisma.clickEvent.create({ data: { dealId: deal.id } });
    await prisma.pageView.create({ data: { dealId: deal.id } });
    await prisma.deal.delete({ where: { id: deal.id } });
    expect(await prisma.clickEvent.count({ where: { dealId: deal.id } })).toBe(0);
    expect(await prisma.pageView.count({ where: { dealId: deal.id } })).toBe(0);
  });

  it("conversão é única por plataforma + pedido", async () => {
    const data = { platform: "MERCADO_LIVRE" as const, externalOrderId: `ord-${suffix}`, commissionAmount: new Prisma.Decimal("1"), saleAmount: new Prisma.Decimal("10"), convertedAt: new Date() };
    await prisma.conversion.create({ data });
    await expect(prisma.conversion.create({ data })).rejects.toThrow();
    await prisma.conversion.deleteMany({ where: { externalOrderId: `ord-${suffix}` } });
  });
});
