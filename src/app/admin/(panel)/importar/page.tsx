// Removido: dependia de API de loja. O cadastro agora é manual. Cópia do original em backups/apis-de-lojas-2026-12-06.zip
import { redirect } from "next/navigation";

export default function RemovedPage(): never {
  redirect("/admin/ofertas/nova");
}
