import type { Metadata } from "next";
import { ProsePage } from "@/components/layout/prose-page";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "Política de privacidade" };

export default function PrivacyPage() {
  return (
    <ProsePage title="Política de privacidade">
      <p>Esta política explica quais dados o {siteConfig.name} trata, em conformidade com a Lei Geral de Proteção de Dados (Lei 13.709/2018). Revise o texto com sua assessoria jurídica antes de publicar.</p>
      <h2>O que coletamos</h2>
      <ul>
        <li>Visualizações de páginas de oferta e cliques no botão “Ir para a loja”, para medir o desempenho de cada oferta.</li>
        <li>Um identificador aleatório de sessão guardado em cookie próprio, que não identifica você. Ele expira em até 30 dias; se você salvar itens no carrinho ou na lista de desejos sem conta, ele é renovado por até 180 dias para manter esses itens.</li>
        <li>Se você criar uma conta: nome, e-mail, senha (guardada só como hash irreversível), os itens que salvou no carrinho e na lista de desejos, com o preço do momento em que salvou, e os avisos de preço enviados a você dentro do site.</li>
        <li>O domínio do site de origem da visita (por exemplo, google.com), sem o endereço completo.</li>
      </ul>
      <h2>O que não coletamos</h2>
      <ul>
        <li>Não armazenamos endereço IP nem dados de compra. As compras acontecem no site de cada loja.</li>
        <li>Visitantes sem conta não informam nome nem e-mail.</li>
      </ul>
      <h2>Lojas parceiras</h2>
      <p>Ao clicar em “Ir para a loja”, você é levado ao site da loja, que tem sua própria política de privacidade e pode usar cookies para atribuir a compra ao nosso programa de afiliados.</p>
      <h2>Seus direitos</h2>
      <p>Você pode apagar os cookies do navegador a qualquer momento. Quem tem conta pode excluí-la na página Minha conta: nome, e-mail, carrinho, lista de desejos e avisos são apagados na hora. Para dúvidas, use a página de contato.</p>
    </ProsePage>
  );
}
