import { beforeAll, describe, expect, it } from "vitest";
import { referrerOrigin, safeHttpUrl, sanitizeMultiline, sanitizeText } from "@/lib/security/sanitize";
import { decryptSecret, encryptSecret, hmac, sha256 } from "@/lib/security/crypto";

beforeAll(() => {
  process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-123456";
});

describe("sanitização", () => {
  it("remove HTML e scripts", () => {
    expect(sanitizeText('<script>alert(1)</script>Olá <b>mundo</b>')).toBe("Olá mundo");
    expect(sanitizeText("<img src=x onerror=alert(1)>texto")).toBe("texto");
  });
  it("preserva quebras de linha controladas", () => {
    expect(sanitizeMultiline("a\r\n\n\n\nb")).toBe("a\n\nb");
  });
  it("aceita só URLs http(s) sem credenciais", () => {
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("data:text/html,x")).toBeNull();
    expect(safeHttpUrl("https://user:pass@site.com")).toBeNull();
    expect(safeHttpUrl("https://site.com/a?b=1")).toBe("https://site.com/a?b=1");
  });
  it("reduz referrer ao domínio", () => {
    expect(referrerOrigin("https://www.google.com/search?q=email@x.com")).toBe("www.google.com");
  });
});

describe("criptografia", () => {
  it("cifra e decifra segredos (AES-GCM) e detecta adulteração", () => {
    const enc = encryptSecret("token-123");
    expect(enc).not.toContain("token-123");
    expect(decryptSecret(enc)).toBe("token-123");
    const parts = enc.split(".");
    parts[2] = parts[2]!.slice(0, -2) + (parts[2]!.endsWith("A") ? "BB" : "AA");
    expect(() => decryptSecret(parts.join("."))).toThrow();
  });
  it("hash e hmac determinísticos", () => {
    expect(sha256("a")).toHaveLength(64);
    expect(hmac("1.2.3.4", "ip")).toBe(hmac("1.2.3.4", "ip"));
    expect(hmac("1.2.3.4", "ip")).not.toBe(hmac("1.2.3.4", "outro"));
  });
});
