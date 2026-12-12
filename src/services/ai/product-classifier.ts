import { z } from "zod";
import { slugify } from "@/lib/utils/slug";
import { runAiTask, FACTS_ONLY_RULES } from "./ai-runtime";

export interface CategoryOption {
  id: string;
  name: string;
  slug: string;
  externalCategoryId: string | null;
}

/**
 * Classificação determinística primeiro (categoria externa mapeada ou palavras-chave);
 * a IA só é chamada quando a regra não resolve. A IA escolhe apenas entre categorias existentes.
 */
const KEYWORDS: Record<string, string[]> = {
  eletronicos: ["smartphone", "celular", "fone", "headphone", "smart tv", "televis", "caixa de som", "smartwatch", "tablet"],
  informatica: ["notebook", "ssd", "monitor", "teclado", "mouse", "placa de video", "processador", "memória ram", "roteador", "impressora"],
  games: ["playstation", "xbox", "nintendo", "console", "controle", "jogo ", "gamer"],
  casa: ["panela", "colchão", "travesseiro", "luminária", "organizador", "jogo de cama", "toalha", "cortina"],
  eletrodomesticos: ["geladeira", "fogão", "micro-ondas", "microondas", "air fryer", "fritadeira", "lava", "aspirador", "liquidificador", "cafeteira", "ar condicionado"],
};

export function classifyByRules(title: string, externalCategoryId: string | null, options: CategoryOption[]): CategoryOption | null {
  if (externalCategoryId) {
    const byExternal = options.find((o) => o.externalCategoryId === externalCategoryId);
    if (byExternal) return byExternal;
  }
  const t = ` ${title.toLowerCase()} `;
  for (const opt of options) {
    const words = KEYWORDS[opt.slug] ?? KEYWORDS[slugify(opt.name)] ?? [];
    if (words.some((w) => t.includes(w))) return opt;
  }
  return null;
}

const outSchema = z.object({ category: z.string().nullable(), tags: z.array(z.string().max(40)).max(8), similarTerms: z.array(z.string().max(60)).max(5) });

export async function classifyProduct(title: string, description: string | null, externalCategoryId: string | null, options: CategoryOption[]) {
  const rule = classifyByRules(title, externalCategoryId, options);
  if (rule) return { category: rule, tags: [] as string[], similarTerms: [] as string[], source: "rules" as const };

  const res = await runAiTask({
    task: "CLASSIFICATION",
    system: `Você classifica produtos de e-commerce.\n${FACTS_ONLY_RULES}`,
    prompt: `DADOS:\n- Título: ${title}\n- Descrição: ${description?.slice(0, 1500) ?? "desconhecida"}\n- Categorias permitidas: ${options.map((o) => o.name).join(", ")}\n\nResponda {"category": "nome exato de uma categoria permitida ou null", "tags": ["até 8 tags curtas"], "similarTerms": ["termos de busca para encontrar produtos equivalentes"]}`,
    schema: outSchema,
    maxTokens: 300,
  });
  const match = options.find((o) => o.name === res.data.category) ?? null;
  return { category: match, tags: res.data.tags, similarTerms: res.data.similarTerms, source: "ai" as const };
}
