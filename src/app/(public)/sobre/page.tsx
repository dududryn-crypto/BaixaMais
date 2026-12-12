import type { Metadata } from "next";
import { ProsePage } from "@/components/layout/prose-page";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Sobre" };

export default function AboutPage() {
  return (
    <ProsePage title={`Sobre o ${siteConfig.name}`}>
      <p>Publicamos promoções de lojas online e acompanhamos o preço de cada produto ao longo do tempo. A ideia é simples: um desconto só é bom se o preço de hoje for menor do que o produto costuma custar.</p>
      <h2>Como escolhemos as ofertas</h2>
      <ul>
        <li>Nossa equipe confere o preço e a disponibilidade na loja antes de publicar.</li>
        <li>Cada mudança de preço registrada entra no histórico exibido na página da oferta.</li>
        <li>Quando percebemos que o produto esgotou ou o preço subiu, tiramos a oferta das listas.</li>
        <li>Não afirmamos “menor preço” sem histórico que comprove.</li>
      </ul>
      <h2>Como o site se mantém</h2>
      <p>{siteConfig.affiliateDisclosure}</p>
    </ProsePage>
  );
}
