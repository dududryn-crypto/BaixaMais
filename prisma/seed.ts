/**
 * Seed inicial.
 * - Administrador inicial a partir de ADMIN_EMAIL/ADMIN_PASSWORD (nunca fixo no código).
 * - Loja Mercado Livre e categorias base.
 * - Ofertas de DEMONSTRAÇÃO apenas se SEED_DEMO=true (marcadas isDemo e exibidas com selo).
 * Idempotente: pode ser executado várias vezes.
 */
import "../src/lib/load-env"; // deve ser o primeiro import
import { PrismaClient, Prisma } from "@prisma/client";
import { hashPassword, passwordPolicy } from "../src/lib/auth/password";
import { discountPercent } from "../src/lib/utils/money";
import { slugify } from "../src/lib/utils/slug";

const prisma = new PrismaClient();

type SeedCategory = { name: string; slug: string; externalCategoryId?: string; sortOrder: number; description?: string; children?: string[] };

/**
 * Árvore inicial de categorias (2 níveis). Só cria o que não existe (por slug);
 * nunca altera categorias já cadastradas ou editadas no painel.
 * Códigos MLB: confira em GET https://api.mercadolibre.com/sites/MLB/categories
 */
const CATEGORIES: SeedCategory[] = [
  { name: "Eletrônicos", slug: "eletronicos", externalCategoryId: "MLB1000", sortOrder: 1, description: "Áudio, TV, vídeo e acessórios.", children: ["Áudio", "TV e Vídeo", "Smartwatches e Wearables", "Câmeras e Drones", "Acessórios Eletrônicos"] },
  { name: "Informática", slug: "informatica", externalCategoryId: "MLB1648", sortOrder: 2, description: "Notebooks, componentes, periféricos e redes.", children: ["Notebooks", "Componentes", "Periféricos", "Armazenamento", "Monitores", "Redes"] },
  { name: "Celulares", slug: "celulares", externalCategoryId: "MLB1051", sortOrder: 3, description: "Smartphones e acessórios.", children: ["Smartphones", "Acessórios para Celular", "Tablets"] },
  { name: "Games", slug: "games", externalCategoryId: "MLB1144", sortOrder: 4, description: "Consoles, jogos e acessórios.", children: ["Consoles", "Jogos", "Acessórios Gamer"] },
  { name: "Casa", slug: "casa", externalCategoryId: "MLB1574", sortOrder: 5, description: "Móveis, decoração, cama, mesa e banho.", children: ["Móveis", "Decoração", "Cama, Mesa e Banho", "Organização", "Iluminação"] },
  { name: "Eletrodomésticos", slug: "eletrodomesticos", externalCategoryId: "MLB5726", sortOrder: 6, description: "Cozinha, limpeza e climatização.", children: ["Cozinha", "Limpeza", "Climatização", "Lavanderia"] },
  { name: "Moda", slug: "moda", externalCategoryId: "MLB1430", sortOrder: 7, children: ["Moda Masculina", "Moda Feminina", "Calçados", "Bolsas e Acessórios", "Relógios"] },
  { name: "Beleza", slug: "beleza", externalCategoryId: "MLB1246", sortOrder: 8, children: ["Maquiagem", "Cuidados com a Pele", "Cabelos", "Perfumes"] },
  { name: "Saúde", slug: "saude", externalCategoryId: "MLB264586", sortOrder: 9, children: ["Suplementos", "Cuidados Pessoais", "Equipamentos de Saúde"] },
  { name: "Esporte", slug: "esporte", externalCategoryId: "MLB1276", sortOrder: 10, children: ["Fitness e Musculação", "Ciclismo", "Camping e Aventura", "Esportes Coletivos"] },
  { name: "Automotivo", slug: "automotivo", externalCategoryId: "MLB5672", sortOrder: 11, children: ["Acessórios Automotivos", "Peças", "Som Automotivo", "Ferramentas Automotivas"] },
  { name: "Ferramentas", slug: "ferramentas", externalCategoryId: "MLB263532", sortOrder: 12, children: ["Ferramentas Elétricas", "Ferramentas Manuais", "Jardim"] },
  { name: "Infantil", slug: "infantil", externalCategoryId: "MLB1132", sortOrder: 13, children: ["Brinquedos", "Bebês"] },
  { name: "Mercado", slug: "mercado", externalCategoryId: "MLB1403", sortOrder: 14, children: ["Bebidas", "Alimentos", "Limpeza Doméstica"] },
  { name: "Outros", slug: "outros", sortOrder: 99 },
];

const DEMOS = [
  { title: "Fone de ouvido sem fio com cancelamento de ruído (demonstração)", cat: "eletronicos", img: "/images/demo-fone.svg", price: "349.90", original: "499.90", featured: true },
  { title: "Notebook 15,6\" 16 GB RAM SSD 512 GB (demonstração)", cat: "informatica", img: "/images/demo-notebook.svg", price: "3299.00", original: "3899.00", featured: true },
  { title: "Fritadeira elétrica sem óleo 5 litros (demonstração)", cat: "eletrodomesticos", img: "/images/demo-airfryer.svg", price: "299.90", original: null, featured: false },
  { title: "Controle sem fio para console (demonstração)", cat: "games", img: "/images/demo-controle.svg", price: "279.90", original: "349.90", featured: true },
];

async function seedAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.log("ADMIN_EMAIL/ADMIN_PASSWORD não definidos — administrador inicial não criado.");
    return;
  }
  if (!passwordPolicy.test(password)) {
    throw new Error(`ADMIN_PASSWORD fraca. ${passwordPolicy.describe}`);
  }
  const existing = await prisma.admin.findUnique({ where: { email } });
  if (existing) {
    console.log(`Administrador ${email} já existe — senha NÃO alterada.`);
    return;
  }
  await prisma.admin.create({
    data: { email, name: process.env.ADMIN_NAME || "Administrador", passwordHash: await hashPassword(password), role: "OWNER" },
  });
  console.log(`Administrador ${email} criado (perfil OWNER).`);
}

async function seedBase() {
  await prisma.store.upsert({
    where: { slug: "mercado-livre" },
    create: { name: "Mercado Livre", slug: "mercado-livre", platform: "MERCADO_LIVRE", website: "https://www.mercadolivre.com.br" },
    update: {},
  });
  let created = 0;
  for (const c of CATEGORIES) {
    const { children = [], ...data } = c;
    const exists = await prisma.category.findUnique({ where: { slug: c.slug } });
    const parent = exists ?? (await prisma.category.create({ data }));
    if (!exists) created++;
    for (const [i, name] of children.entries()) {
      const slug = `${c.slug}-${slugify(name)}`;
      if (await prisma.category.findUnique({ where: { slug } })) continue;
      await prisma.category.create({ data: { name, slug, parentId: parent.id, sortOrder: i + 1 } });
      created++;
    }
  }
  console.log(`Loja garantida; ${created} categorias/subcategorias novas criadas (existentes não foram alteradas).`);
}

async function seedDemo() {
  if (process.env.SEED_DEMO !== "true") return;
  // Loja fictícia: ofertas de demonstração nunca usam o nome de uma loja real
  const demoStore = await prisma.store.upsert({
    where: { slug: "loja-demonstracao" },
    create: { name: "Loja de demonstração", slug: "loja-demonstracao", platform: "OTHER" },
    update: {},
  });
  const storeId = demoStore.id;
  const appUrl = (process.env.APP_URL || "http://localhost:3210").replace(/\/$/, "");
  let i = 0;
  for (const d of DEMOS) {
    i++;
    const externalId = `DEMO-${i}`;
    const category = await prisma.category.findUnique({ where: { slug: d.cat } });
    const product = await prisma.product.upsert({
      where: { platform_externalProductId: { platform: "OTHER", externalProductId: externalId } },
      create: { title: d.title, slug: `demonstracao-${i}`, platform: "OTHER", externalProductId: externalId, imageUrl: d.img, categoryId: category?.id, storeId },
      update: {},
    });
    const exists = await prisma.deal.findUnique({ where: { slug: `demonstracao-${i}` } });
    if (exists) continue;
    const disc = discountPercent(d.original, d.price);
    await prisma.deal.create({
      data: {
        productId: product.id,
        storeId,
        slug: `demonstracao-${i}`,
        title: d.title,
        summary: "Oferta fictícia, criada só para demonstrar o layout. Não representa um produto ou preço real.",
        description: "Este é um conteúdo de demonstração. Produto, preço e loja não são reais e não há link de compra.",
        highlights: ["Conteúdo de demonstração", "Sem link de compra"],
        promotionalPrice: new Prisma.Decimal(d.price),
        originalPrice: d.original ? new Prisma.Decimal(d.original) : null,
        discountPercentage: disc === null ? null : new Prisma.Decimal(disc.toFixed(2)),
        originalLink: `${appUrl}/sobre`,
        status: "PUBLISHED",
        availability: "ACTIVE",
        featured: d.featured,
        isDemo: true,
        publishedAt: new Date(Date.now() - i * 3600_000),
      },
    });
  }
  console.log(`${DEMOS.length} ofertas de DEMONSTRAÇÃO garantidas (SEED_DEMO=true).`);
}

async function main() {
  await seedAdmin();
  await seedBase();
  await seedDemo();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
