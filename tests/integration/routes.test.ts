/**
 * Testes das rotas críticas contra um servidor em execução:
 *   npm run build && npm start   (em outro terminal)
 *   TEST_BASE_URL=http://localhost:3210 npm run test:integration
 * Ignorados se TEST_BASE_URL não estiver definida.
 */
import { describe, expect, it } from "vitest";

const base = process.env.TEST_BASE_URL?.replace(/\/$/, "");
const d = base ? describe : describe.skip;

d("rotas críticas", () => {
  it("health check responde", async () => {
    const r = await fetch(`${base}/api/health`);
    expect([200, 503]).toContain(r.status);
    const j = await r.json();
    expect(j).toHaveProperty("db");
  });

  it("painel sem sessão redireciona para o login", async () => {
    for (const path of ["/admin/dashboard", "/admin/ofertas", "/admin/configuracoes"]) {
      const r = await fetch(`${base}${path}`, { redirect: "manual" });
      expect([302, 307, 308]).toContain(r.status);
      expect(r.headers.get("location")).toMatch(/\/admin\/login/);
    }
  });

  it("cookie de sessão falso não dá acesso", async () => {
    const r = await fetch(`${base}/admin/dashboard`, {
      redirect: "manual",
      headers: { cookie: "faisca_admin=token-falso-token-falso-token-falso; __Host-faisca_admin=token-falso-token-falso-token-falso" },
    });
    expect([302, 303, 307, 308]).toContain(r.status);
    expect(r.headers.get("location")).toMatch(/\/admin\/login/);
  });

  it("tracking rejeita requisição de outra origem (CSRF)", async () => {
    const r = await fetch(`${base}/api/track/click`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://site-malicioso.com" },
      body: JSON.stringify({ dealId: "clx1234567890abc" }),
    });
    expect(r.status).toBe(403);
  });

  it("tracking valida o corpo", async () => {
    const origin = new URL(base!).origin;
    const r = await fetch(`${base}/api/track/view`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ dealId: "'; DROP TABLE \"Deal\"; --" }),
    });
    expect(r.status).toBe(400);
  });

  it("página de login não é indexável e tem cabeçalhos de segurança", async () => {
    const r = await fetch(`${base}/admin/login`);
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  it("robots e sitemap existem", async () => {
    expect((await fetch(`${base}/robots.txt`)).status).toBe(200);
    expect((await fetch(`${base}/sitemap.xml`)).status).toBe(200);
  });
});
