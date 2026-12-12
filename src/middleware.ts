import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIES } from "@/lib/auth/constants";

/**
 * Primeira barreira (Edge): sem cookie de sessão, nenhuma rota /admin é servida.
 * A validação real (token no banco, expiração, papel) acontece no servidor em
 * requireAdmin()/getAdminForApi() — o middleware sozinho não é considerado suficiente.
 */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasCookie = SESSION_COOKIES.some((n) => Boolean(req.cookies.get(n)?.value));

  if (pathname.startsWith("/admin") && !pathname.startsWith("/admin/login") && !hasCookie) {
    const url = req.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (pathname.startsWith("/api/admin") && !hasCookie) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const res = NextResponse.next();
  if (pathname.startsWith("/admin") || pathname.startsWith("/api/admin")) {
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return res;
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
