import { describe, expect, it } from "vitest";
import { extractJson } from "@/services/ai/ai-provider";
import { estimateCostUsd } from "@/services/ai/ai-runtime";
import { finalizeEditorial } from "@/services/ai/description-generator";
import { classifyByRules } from "@/services/ai/product-classifier";

const facts = {
  productTitle: "Fone X",
  storeName: "Loja",
  sourceDescription: "Fone com bluetooth 5.3",
  condition: "new",
  categoryOptions: ["Eletrônicos", "Games"],
  priceFacts: [],
  stats: null,
};

describe("camada de IA", () => {
  it("extrai JSON de resposta com texto ou bloco de código", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Claro! {"a":2} fim')).toEqual({ a: 2 });
    expect(() => extractJson("sem json")).toThrow();
  });
  it("custo só é estimado com preços configurados", () => {
    expect(estimateCostUsd(1_000_000, 0, null, 5)).toBeNull();
    expect(estimateCostUsd(1_000_000, 500_000, 3, 15)).toBe(10.5);
  });
  it("editorial: remove afirmações enganosas, HTML e categorias inventadas", () => {
    const d = finalizeEditorial(
      {
        title: "<b>Menor preço da história</b> Fone X",
        description: "Fone com bluetooth. Últimas unidades por R$ 99,90!",
        summary: "Frete grátis e só hoje.",
        category: "Categoria Inventada",
        tags: ["Fone", "fone", "bluetooth"],
        highlights: ["Bluetooth 5.3"],
      },
      facts,
    );
    expect(d.title).toBe("Fone X");
    expect(d.description).not.toMatch(/R\$|[úu]ltimas unidades/i);
    expect(d.summary).not.toMatch(/frete gr[áa]tis|s[óo] hoje/i);
    expect(d.category).toBeNull();
    expect(d.tags).toEqual(["fone", "bluetooth"]);
    expect(d.removedClaims.length).toBeGreaterThan(0);
  });
  it("classificação por regras usa a categoria externa ou palavras-chave", () => {
    const opts = [
      { id: "1", name: "Informática", slug: "informatica", externalCategoryId: "MLB1648" },
      { id: "2", name: "Games", slug: "games", externalCategoryId: "MLB1144" },
    ];
    expect(classifyByRules("Qualquer", "MLB1648", opts)?.id).toBe("1");
    expect(classifyByRules("Controle Xbox Series", null, opts)?.id).toBe("2");
    expect(classifyByRules("Vaso de planta", null, opts)).toBeNull();
  });
});
