import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { aiStatus, runAiTask } from "@/services/ai/ai-runtime";

/**
 * Categoria e subcategoria das capturas da Central WhatsApp.
 * 1) a IA escolhe pelo nome do produto (só texto, sem foto);
 * 2) se a IA não responder ou errar o slug, tenta casar pelo nome das categorias cadastradas.
 * Sempre devolve ids de categorias que existem (nunca inventa categoria).
 */

export type CatRow = { id: string; slug: string; name: string; parentId: string | null };

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function findOne(list: CatRow[], raw: string | null | undefined, wantSub: boolean): CatRow | undefined {
  if (!raw) return undefined;
  const parts = raw.split(">").map((p) => p.trim()).filter(Boolean);
  const last = (parts[parts.length - 1] ?? raw).replace(/\([^)]*\)/g, "").trim();
  const key = norm(last);
  if (!key) return undefined;
  const asSlug = key.replace(/ /g, "-");
  const pool = list.filter((c) => (wantSub ? Boolean(c.parentId) : !c.parentId));
  return (
    pool.find((c) => c.slug === last) ??
    pool.find((c) => c.slug === asSlug) ??
    pool.find((c) => norm(c.name) === key) ??
    pool.find((c) => norm(c.slug) === key)
  );
}

/** Confere o que a IA respondeu contra a lista real (aceita slug, nome ou "pai > filho"). */
export function resolveCategory(list: CatRow[], catRaw: string | null | undefined, subRaw: string | null | undefined) {
  let cat = findOne(list, catRaw, false);
  let sub = findOne(list, subRaw, true) ?? (!subRaw && catRaw?.includes(">") ? findOne(list, catRaw, true) : undefined);
  if (!cat && !sub && catRaw) sub = findOne(list, catRaw, true); // IA mandou a subcategoria no campo da categoria
  if (!cat && catRaw?.includes(">")) cat = findOne(list, catRaw.split(">")[0], false);
  // Subcategoria é mais específica: se não bater com a categoria, vale a categoria-mãe dela
  if (sub && (!cat || sub.parentId !== cat.id)) cat = list.find((c) => c.id === sub!.parentId) ?? cat;
  return { categoryId: cat?.id ?? null, subcategoryId: sub?.id ?? null };
}

const STOP = new Set(["para", "com", "sem", "kit", "outros", "outras", "geral", "acessorios", "produtos", "itens"]);
const stem = (w: string) => (w.length > 4 ? w.replace(/s$/, "") : w);
const words = (s: string) => norm(s).split(" ").filter((w) => w.length >= 4 && !STOP.has(w)).map(stem);
const close = (a: string, b: string) => (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 1;

/** Sem IA: procura no nome do produto as palavras do nome das categorias/subcategorias. */
export function guessCategoryByName(title: string, list: CatRow[]) {
  const t = words(title);
  if (!t.length) return { categoryId: null, subcategoryId: null };
  let best: { row: CatRow; score: number } | null = null;
  for (const row of list) {
    const w = words(row.name);
    if (!w.length) continue;
    const hits = w.filter((cw) => t.some((tw) => close(tw, cw))).length;
    if (!hits) continue;
    const score = hits * 10 + (row.parentId ? 5 : 0) + hits / w.length; // subcategoria ganha por ser mais específica
    if (!best || score > best.score) best = { row, score };
  }
  if (!best) return { categoryId: null, subcategoryId: null };
  return best.row.parentId ? { categoryId: best.row.parentId, subcategoryId: best.row.id } : { categoryId: best.row.id, subcategoryId: null };
}

export async function loadCategoryRows(): Promise<CatRow[]> {
  return prisma.category.findMany({
    where: { active: true },
    select: { id: true, slug: true, name: true, parentId: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    take: 400,
  });
}

const outSchema = z.object({ categorySlug: z.string().max(120).nullable(), subcategorySlug: z.string().max(120).nullable() });
const OUT_JSON = {
  name: "categoria_produto",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["categorySlug", "subcategorySlug"],
    properties: { categorySlug: { type: ["string", "null"] }, subcategorySlug: { type: ["string", "null"] } },
  },
};

/** Pergunta só a categoria para a IA, mandando apenas o nome do produto (poucos tokens). */
export async function classifyTitle(title: string, list: CatRow[]) {
  const empty = { categoryId: null as string | null, subcategoryId: null as string | null };
  if (!title.trim() || !list.length) return empty;
  const st = await aiStatus().catch(() => null);
  if (st?.enabled && st.configured) {
    const parents = list.filter((c) => !c.parentId);
    const lines = parents.map((p) => {
      const subs = list.filter((c) => c.parentId === p.id).map((c) => `${c.slug} (${c.name})`);
      return `- ${p.slug} (${p.name})${subs.length ? `: ${subs.join(", ")}` : ""}`;
    });
    try {
      const { getSettings } = await import("@/services/settings/settings");
      const nano = (await getSettings())["whatsapp.aiModel"];
      const r = await runAiTask({
        model: nano,
        task: "CLASSIFICATION",
        system:
          "Você classifica produtos de e-commerce em categorias de um site de ofertas. Escolha a categoria e a subcategoria que melhor descrevem o produto pelo nome. Use exatamente os slugs da lista (o texto antes dos parênteses). A subcategoria tem que ser da categoria escolhida. Se nenhuma servir, use null. Responda só o JSON.",
        prompt: `CATEGORIAS (categoria: subcategorias):\n${lines.join("\n")}\n\nPRODUTO: ${title.replace(/[\r\n]+/g, " ").slice(0, 200)}`,
        schema: outSchema,
        jsonSchema: OUT_JSON,
        maxTokens: 120,
      });
      const res = resolveCategory(list, r.data.categorySlug, r.data.subcategorySlug);
      if (res.categoryId) return res;
    } catch (e) {
      console.warn("[whatsapp] IA não classificou a categoria:", (e as Error).message);
    }
  }
  return guessCategoryByName(title, list);
}

/** Captura sem categoria: classifica agora e grava, para o cadastro já abrir preenchido. */
export async function ensureCaptureCategory(captureId: string, title: string | null) {
  const empty = { categoryId: null as string | null, subcategoryId: null as string | null };
  if (!title) return empty;
  try {
    const list = await loadCategoryRows();
    const res = await classifyTitle(title, list);
    if (res.categoryId) {
      await prisma.whatsappCapture
        .updateMany({ where: { id: captureId, categoryId: null }, data: { categoryId: res.categoryId, subcategoryId: res.subcategoryId } })
        .catch(() => null);
    }
    return res;
  } catch (e) {
    console.warn("[whatsapp] falha ao definir categoria da captura:", (e as Error).message);
    return empty;
  }
}
