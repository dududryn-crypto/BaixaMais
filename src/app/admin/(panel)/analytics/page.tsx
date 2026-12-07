import { redirect } from "next/navigation";

/** O conteúdo foi unido ao Dashboard. */
export default function AnalyticsPage(): never {
  redirect("/admin/dashboard");
}
