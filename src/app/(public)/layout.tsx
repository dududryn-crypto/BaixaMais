import { SiteHeader } from "@/components/layout/site-header";
import { TopBarBanner } from "@/components/banners/top-bar";
import { SiteFooter } from "@/components/layout/site-footer";
import { Toaster } from "@/components/lists/save-buttons";
import { DatabaseUnavailable } from "@/components/layout/service-unavailable";
import { checkDatabase } from "@/lib/db/health";
import { getSettings } from "@/services/settings/settings";
import { WhatsAppBubble } from "@/components/layout/whatsapp";

// Nada do site público é pré-renderizado no build: evita acessar o banco durante `next build`
export const dynamic = "force-dynamic";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const db = await checkDatabase();
  if (!db.ok) return <DatabaseUnavailable reason={db.reason} hint={db.hint} />;
  const settings = await getSettings().catch(() => null);
  const groupUrl = settings?.["community.whatsappGroupUrl"] ?? "";
  return (
    <>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        Ir para o conteúdo
      </a>
      <TopBarBanner />
      <SiteHeader />
      <main id="conteudo">{children}</main>
      <SiteFooter />
      <Toaster />
      {settings?.["community.whatsappBubble"] && <WhatsAppBubble url={groupUrl} />}
    </>
  );
}
