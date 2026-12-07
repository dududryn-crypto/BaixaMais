import type { Metadata } from "next";
import { ProsePage } from "@/components/layout/prose-page";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Termos de uso" };

export default function TermsPage() {
  return (
    <ProsePage title="Termos de uso">
      <p>Ao usar o {siteConfig.name}, você concorda com estes termos. Revise o texto com sua assessoria jurídica antes de publicar.</p>
      <h2>Natureza do serviço</h2>
      <p>Somos um site de divulgação de ofertas. Não vendemos produtos: a compra, o pagamento, a entrega e o atendimento são feitos pela loja.</p>
      <h2>Preços e disponibilidade</h2>
      <p>Os preços são conferidos manualmente pela equipe no horário indicado em cada oferta, mas podem mudar a qualquer momento. Vale sempre o preço exibido na loja no momento da compra.</p>
      <h2>Links de afiliado</h2>
      <p>{siteConfig.affiliateDisclosure}</p>
      <h2>Ofertas de demonstração</h2>
      <p>Conteúdos marcados como “Demonstração” não são ofertas reais e servem apenas para ilustrar o funcionamento do site.</p>
    </ProsePage>
  );
}
