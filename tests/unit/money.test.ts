import { describe, expect, it } from "vitest";
import { centsToDecimalString, discountPercent, formatBRL, parseMoneyInput, toCents } from "@/lib/utils/money";

describe("money", () => {
  it("converte para centavos sem erro de ponto flutuante", () => {
    expect(toCents("0.1")).toBe(10);
    expect(toCents("1299.90")).toBe(129990);
    expect(toCents("19.995")).toBe(2000);
    expect(toCents(0.3)).toBe(30);
    expect(toCents("abc")).toBeNull();
    expect(toCents(null)).toBeNull();
  });
  it("formata string decimal a partir de centavos", () => {
    expect(centsToDecimalString(129990)).toBe("1299.90");
    expect(centsToDecimalString(5)).toBe("0.05");
  });
  it("aceita formatos brasileiros na entrada", () => {
    expect(parseMoneyInput("1.299,90")).toBe("1299.90");
    expect(parseMoneyInput("R$ 49,9")).toBe("49.90");
    expect(parseMoneyInput("1299.9")).toBe("1299.90");
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("-5")).toBeNull();
  });
  it("calcula desconto apenas quando o preço anterior é maior", () => {
    expect(discountPercent("100", "75")).toBe(25);
    expect(discountPercent("100", "100")).toBeNull();
    expect(discountPercent("100", "120")).toBeNull();
    expect(discountPercent(null, "10")).toBeNull();
    expect(discountPercent("3899.00", "3299.00")).toBe(15.39);
  });
  it("formata em reais", () => {
    expect(formatBRL("1299.9").replace(/\s/g, " ")).toBe("R$ 1.299,90");
    expect(formatBRL(null)).toBe("—");
  });
});
