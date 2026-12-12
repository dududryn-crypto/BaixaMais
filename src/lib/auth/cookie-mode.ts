import { headers } from "next/headers";

/** A requisição atual chegou por https? (proxy reverso informa em x-forwarded-proto) */
export async function isHttpsRequest(): Promise<boolean> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (proto) return proto === "https";
  const origin = h.get("origin") ?? h.get("referer") ?? "";
  if (origin.startsWith("https://")) return true;
  if (origin.startsWith("http://")) return false;
  return (process.env.APP_URL ?? "").startsWith("https://");
}

type CookieJar = Awaited<ReturnType<typeof import("next/headers").cookies>>;

/**
 * Apaga um cookie de sessão de verdade. Cookies "__Host-" só são aceitos com Secure — inclusive
 * para APAGAR. O delete() comum manda sem Secure e o navegador ignora, deixando um cookie velho
 * (de outra versão/banco) preso para sempre, que fazia o painel voltar para o login.
 */
export function clearSessionCookie(jar: CookieJar, name: string): void {
  jar.set(name, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "lax", secure: name.startsWith("__Host-") });
}
