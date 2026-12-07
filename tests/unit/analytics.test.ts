import { describe, expect, it } from "vitest";
import { ctr, fillDays } from "@/services/analytics/reports";
import { isProbablyBot, normalizeSource } from "@/services/analytics/tracking";

describe("analytics", () => {
  it("CTR com proteção contra divisão por zero", () => {
    expect(ctr(5, 100)).toBe(5);
    expect(ctr(1, 3)).toBe(33.33);
    expect(ctr(5, 0)).toBeNull();
  });
  it("preenche dias sem eventos com zero", () => {
    const now = new Date("2026-11-18T15:00:00Z");
    const out = fillDays(3, now, [{ day: "2026-11-17", n: 4n }], [{ day: "2026-11-18", n: 2 }]);
    expect(out).toEqual([
      { day: "2026-11-16", views: 0, clicks: 0 },
      { day: "2026-11-17", views: 4, clicks: 0 },
      { day: "2026-11-18", views: 0, clicks: 2 },
    ]);
  });
  it("classifica origem sem guardar URL completa", () => {
    expect(normalizeSource(null, "https://www.google.com.br/search?q=x")).toBe("google");
    expect(normalizeSource("Telegram", null)).toBe("telegram");
    expect(normalizeSource(null, null)).toBe("direto");
    expect(normalizeSource("<script>", null)).toBe("direto");
  });
  it("ignora robôs", () => {
    expect(isProbablyBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isProbablyBot(null)).toBe(true);
    expect(isProbablyBot("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130")).toBe(false);
  });
});
