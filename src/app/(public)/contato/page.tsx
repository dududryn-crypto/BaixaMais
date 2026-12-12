import type { Metadata } from "next";
import { ProsePage } from "@/components/layout/prose-page";

export const metadata: Metadata = { title: "Contato" };

export default function ContactPage() {
  const email = process.env.CONTACT_EMAIL;
  return (
    <ProsePage title="Contato">
      <p>Encontrou um preço errado, uma oferta encerrada que ainda aparece ou quer falar com a equipe?</p>
      {email ? (
        <p>
          Escreva para <a href={`mailto:${email}`}>{email}</a>. Informe o link da oferta para agilizar a verificação.
        </p>
      ) : (
        <p>O canal de contato ainda não foi configurado pelo administrador.</p>
      )}
    </ProsePage>
  );
}
