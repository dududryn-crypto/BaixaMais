/**
 * Nome exibido. NEXT_PUBLIC_SITE_NAME ainda pode sobrescrever, mas o valor antigo
 * ("Faísca Ofertas", que vinha no .env gerado antes do rebranding) é ignorado —
 * assim o rebranding vale sem precisar editar o .env.
 */
const envName = process.env.NEXT_PUBLIC_SITE_NAME?.trim();
const siteName = envName && !/fa[ií]sca/i.test(envName) ? envName : "BaixaMais";

export const siteConfig = {
  name: siteName,
  tagline: "Preço baixo de verdade, conferido e com histórico.",
  description:
    "BaixaMais: descontos e produtos com preço reduzido na Amazon, Shopee, Mercado Livre e outras lojas, com histórico de preços, verificação de desconto real e link direto para a loja.",
  shortDescription: "Ofertas conferidas, com histórico de preço.",
  themeColor: "#172554",
  locale: "pt_BR",
  url: (process.env.APP_URL || "http://localhost:3210").replace(/\/$/, ""),
  affiliateDisclosure:
    "Alguns links desta página são links de afiliado. Se você comprar por eles, podemos receber uma comissão da loja, sem custo adicional para você. Preços e disponibilidade são definidos pela loja e podem mudar a qualquer momento.",
  nav: [
    { href: "/ofertas", label: "Ofertas recentes" },
    { href: "/categorias", label: "Categorias" },
    { href: "/busca", label: "Buscar" },
  ],
  keywords: ["ofertas", "promoções", "descontos", "cupons", "preço baixo", "Amazon", "Shopee", "Mercado Livre", "histórico de preços"],
} as const;

export const PAGE_SIZE = 24;
