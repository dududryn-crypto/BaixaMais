import { redirect } from "next/navigation";

/** Tela removida: comissões não são mais registradas no painel. */
export default function ConversionsPage(): never {
  redirect("/admin/dashboard");
}
