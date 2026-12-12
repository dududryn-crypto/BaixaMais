import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/session";
import { unreadAlertCount } from "@/services/monitoring/alerts";
import { AdminSidebar } from "@/components/admin/sidebar";
import { logoutAction } from "../login/actions";
import { checkDatabase } from "@/lib/db/health";
import { DatabaseUnavailable } from "@/components/layout/service-unavailable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Painel", template: "%s | Painel" }, robots: { index: false, follow: false } };

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const db = await checkDatabase();
  if (!db.ok) return <DatabaseUnavailable reason={db.reason} hint={db.hint} />;
  const admin = await requireAdmin();
  const alerts = await unreadAlertCount();
  return (
    <div className="min-h-dvh bg-[#f7f6f3] lg:flex">
      <AdminSidebar adminName={admin.name} alerts={alerts} logout={logoutAction} />
      <div className="min-w-0 flex-1">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">{children}</div>
      </div>
    </div>
  );
}
