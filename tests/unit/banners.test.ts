import { describe, expect, it } from "vitest";
import { bannerState, detectImageType, normalizeBannerLink } from "@/services/banners/banners";

describe("banners", () => {
  it("reconhece o tipo real da imagem pelos bytes", () => {
    expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(detectImageType(new TextEncoder().encode("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("webp");
    expect(detectImageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
  it("aceita só caminho interno ou https", () => {
    expect(normalizeBannerLink("/ofertas?cupom=1")).toBe("/ofertas?cupom=1");
    expect(normalizeBannerLink("https://www.amazon.com.br/dp/B0C1234567?tag=x-20")).toBe("https://www.amazon.com.br/dp/B0C1234567?tag=x-20");
    expect(normalizeBannerLink("javascript:alert(1)")).toBeNull();
    expect(normalizeBannerLink("//evil.com")).toBeNull();
    expect(normalizeBannerLink("http://site.com")).toBeNull();
    expect(normalizeBannerLink("/../admin")).toBeNull();
  });
  it("calcula a situação pelo período", () => {
    const now = new Date("2026-11-22T12:00:00Z");
    expect(bannerState({ active: true, startsAt: null, endsAt: null }, now)).toBe("active");
    expect(bannerState({ active: true, startsAt: new Date("2026-11-23T00:00:00Z"), endsAt: null }, now)).toBe("scheduled");
    expect(bannerState({ active: true, startsAt: null, endsAt: new Date("2026-11-21T00:00:00Z") }, now)).toBe("expired");
    expect(bannerState({ active: false, startsAt: null, endsAt: null }, now)).toBe("inactive");
  });
});
