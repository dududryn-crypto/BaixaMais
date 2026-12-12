import { describe, expect, it } from "vitest";
import { assertSafeUrl, isAllowedHost, isPrivateAddress, safeFetchBytes } from "@/lib/security/url-safety";
import { redactText, redactValue } from "@/lib/security/redact";

const publicDns = async () => [{ address: "18.230.10.10" }];
const privateDns = async () => [{ address: "10.0.0.5" }];

describe("proteção contra SSRF", () => {
  it("identifica endereços internos", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
    expect(isPrivateAddress("8.8.8.8")).toBe(false);
    expect(isPrivateAddress("2800:3f0:4001::200e")).toBe(false);
  });

  it("aceita só https em hosts permitidos e que resolvem para IP público", async () => {
    expect(isAllowedHost("http2.mlstatic.com", ["mlstatic.com"])).toBe(true);
    expect(isAllowedHost("mlstatic.com.evil.io", ["mlstatic.com"])).toBe(false);
    await expect(assertSafeUrl("https://http2.mlstatic.com/a.webp", ["mlstatic.com"], publicDns)).resolves.toBeTruthy();
    await expect(assertSafeUrl("http://http2.mlstatic.com/a.webp", ["mlstatic.com"], publicDns)).rejects.toThrow();
    await expect(assertSafeUrl("https://127.0.0.1/a.webp", ["mlstatic.com"], publicDns)).rejects.toThrow();
    await expect(assertSafeUrl("https://localhost/a.webp", ["mlstatic.com"], publicDns)).rejects.toThrow();
    await expect(assertSafeUrl("https://evil.mlstatic.com/a", ["mlstatic.com"], privateDns)).rejects.toThrow();
    await expect(assertSafeUrl("https://x.mlstatic.com:8080/a", ["mlstatic.com"], publicDns)).rejects.toThrow();
  });

  it("revalida redirecionamentos e limita tamanho e tipo", async () => {
    const redirectOut = async () => new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest" } });
    await expect(safeFetchBytes("https://a.mlstatic.com/x", { allowedSuffixes: ["mlstatic.com"], maxBytes: 100, timeoutMs: 1000, resolver: publicDns, fetchImpl: redirectOut })).rejects.toThrow();

    const big = async () => new Response(new Uint8Array(500), { status: 200, headers: { "content-type": "image/png" } });
    await expect(safeFetchBytes("https://a.mlstatic.com/x", { allowedSuffixes: ["mlstatic.com"], maxBytes: 100, timeoutMs: 1000, resolver: publicDns, fetchImpl: big })).rejects.toThrow();

    const html = async () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } });
    await expect(
      safeFetchBytes("https://a.mlstatic.com/x", { allowedSuffixes: ["mlstatic.com"], maxBytes: 100, timeoutMs: 1000, accept: /^image\//, resolver: publicDns, fetchImpl: html }),
    ).rejects.toThrow();

    const img = async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "image/webp" } });
    const r = await safeFetchBytes("https://a.mlstatic.com/x", { allowedSuffixes: ["mlstatic.com"], maxBytes: 100, timeoutMs: 1000, accept: /^image\//, resolver: publicDns, fetchImpl: img });
    expect(r.bytes.length).toBe(3);
    expect(r.contentType).toBe("image/webp");
  });
});

describe("redação de segredos nos logs", () => {
  it("remove chaves, tokens e senhas", () => {
    expect(redactText("erro com sk-proj-abcdefghijklmnop123")).not.toContain("abcdefghijklmnop");
    expect(redactText("Authorization: Bearer abc.def.ghi123456")).toContain("Bearer ***");
    expect(redactText("postgresql://user:segredo@host/db")).toBe("postgresql://user:***@host/db");
    expect(redactText("https://x/cb?code=TG-12345678&state=1")).not.toContain("TG-12345678");
    const v = redactValue({ apiKey: "x", nested: { password: "y", ok: "z" } }) as { apiKey: string; nested: { password: string; ok: string } };
    expect(v.apiKey).toBe("***");
    expect(v.nested.password).toBe("***");
    expect(v.nested.ok).toBe("z");
  });
});
