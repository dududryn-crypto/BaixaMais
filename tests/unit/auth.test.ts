import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword, passwordPolicy, verifyPassword } from "@/lib/auth/password";
import { authenticate, type LoginAdminRecord } from "@/lib/auth/login";
import { MemoryRateLimitStore } from "@/lib/security/rate-limit";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-123456";
});

describe("senhas", () => {
  it("gera hash scrypt com sal e verifica", async () => {
    const h1 = await hashPassword("SenhaForte12345");
    const h2 = await hashPassword("SenhaForte12345");
    expect(h1).not.toBe(h2);
    expect(h1.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("SenhaForte12345", h1)).toBe(true);
    expect(await verifyPassword("senhaforte12345", h1)).toBe(false);
    expect(await verifyPassword("x", "formato-invalido")).toBe(false);
  });
  it("aplica política mínima", () => {
    expect(passwordPolicy.test("curta1")).toBe(false);
    expect(passwordPolicy.test("somenteletrasaqui")).toBe(false);
    expect(passwordPolicy.test("letras-e-numeros-123")).toBe(true);
  });
});

describe("login", () => {
  let admin: LoginAdminRecord;
  beforeAll(async () => {
    admin = { id: "adm1", passwordHash: await hashPassword("CorretaSenha123"), active: true };
  });
  const deps = (store: MemoryRateLimitStore, record: LoginAdminRecord | null = admin) => ({
    findAdminByEmail: vi.fn(async (email: string) => (email === "a@b.com" ? record : null)),
    onSuccess: vi.fn(async () => undefined),
    store,
  });

  it("autentica com credenciais corretas e cria sessão", async () => {
    const d = deps(new MemoryRateLimitStore());
    const r = await authenticate({ email: " A@B.com ", password: "CorretaSenha123" }, "ip1", d);
    expect(r.ok).toBe(true);
    expect(d.onSuccess).toHaveBeenCalledWith("adm1");
  });
  it("mensagem genérica para e-mail inexistente e senha errada", async () => {
    const store = new MemoryRateLimitStore();
    const a = await authenticate({ email: "x@y.com", password: "qualquer" }, "ip2", deps(store));
    const b = await authenticate({ email: "a@b.com", password: "errada" }, "ip2", deps(store));
    expect(a).toEqual({ ok: false, reason: "invalid_credentials" });
    expect(b).toEqual({ ok: false, reason: "invalid_credentials" });
  });
  it("recusa admin inativo", async () => {
    const r = await authenticate({ email: "a@b.com", password: "CorretaSenha123" }, "ip3", deps(new MemoryRateLimitStore(), { ...admin, active: false }));
    expect(r.ok).toBe(false);
  });
  it("bloqueia após tentativas excessivas no mesmo e-mail", async () => {
    const store = new MemoryRateLimitStore();
    for (let i = 0; i < 5; i++) await authenticate({ email: "a@b.com", password: "errada" }, `ip-${i}`, deps(store));
    const r = await authenticate({ email: "a@b.com", password: "CorretaSenha123" }, "ip-novo", deps(store));
    expect(r).toMatchObject({ ok: false, reason: "rate_limited" });
  });
  it("valida entrada", async () => {
    const r = await authenticate({ email: "nao-e-email", password: "" }, "ip4", deps(new MemoryRateLimitStore()));
    expect(r).toEqual({ ok: false, reason: "invalid_input" });
  });
});

describe("rate limit em memória", () => {
  it("expira a janela", async () => {
    let now = 0;
    const store = new MemoryRateLimitStore(() => now);
    const { rateLimit } = await import("@/lib/security/rate-limit");
    expect((await rateLimit("k", 2, 60, store)).allowed).toBe(true);
    expect((await rateLimit("k", 2, 60, store)).allowed).toBe(true);
    expect((await rateLimit("k", 2, 60, store)).allowed).toBe(false);
    now = 61_000;
    expect((await rateLimit("k", 2, 60, store)).allowed).toBe(true);
  });
});
