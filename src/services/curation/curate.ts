import { Prisma, type CurationStatus, type DataConfidence } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { sanitizeText } from "@/lib/security/sanitize";
import { discountPercent, formatBRL, toCents } from "@/lib/utils/money";
import { audit } from "@/services/audit/audit";
import { getSettings } from "@/services/settings/settings";
import { analyzePriceHistory } from "@/services/ai/price-analyzer";
import { scoreDeal } from "@/services/ai/deal-scorer";
import { AiError } from "@/services/ai/ai-provider";
import { FACTS_ONLY_RULES, runAiTask } from "@/services/ai/ai-runtime";
import { liveDealWhere } from "@/services/products/deals";
import { validateAffiliateStructure } from "@/services/affiliate/structure";
import { AI_FLAGS, decideCuration, discountVerdict, qualityScore, type AiFlag, type AiVerdict, type LinkState } from "./rules";

/**
 * Curadoria de uma oferta: reúne fatos reais (preço, histórico, verificações, link),
 * calcula a pontuação de qualidade e decide por regras. A IA é consultada só quando
 * pedido (botão no painel) e só pode tornar a decisão mais rígida.
 */

const aiSchema = z.object({
  verdict: z.enum(["approve", "review", "reject", "suspend"]),
  flags: z.array(z.enum(AI_FLAGS)).max(6),
  summary: z.string().min(5).max(600),
});

const aiJsonSchema = {
  name: "curadoria_oferta",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["verdict", "flags", "summary"],
    properties: {
      verdict: { type: "string", enum: ["approve", "review", "reject", "suspend"] },
      flags: { type: "array", items: { type: "string", enum: [...AI_FLAGS] } },
      summary: { type: "string" },
    },
  },
};

export interface CurationResult {
  decision: CurationStatus;
  score: number;
  reasons: string[];
  aiVerdict: AiVerdict | null;
  aiFlags: AiFlag[];
  aiSummary: string | null;
  reviewId: string;
}

type CurationMeta = { reasons: string[]; basePrice?: string; suspendCode?: string };

export function readMeta(v: Prisma.JsonValue | null): CurationMeta {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    return {
      reasons: Array.isArray(o.reasons) ? o.reasons.filter((r): r is string => typeof r === "string") : [],
      basePrice: typeof o.basePrice === "string" ? o.basePrice : undefined,
      suspendCode: typeof o.suspendCode === "string" ? o.suspendCode : undefined,
    };
  }
  return { reasons: [] };
}

export async function curateDeal(dealId: string, opts: { actor: string; useAi?: boolean }): Promise<CurationResult> {
  const s = await getSettings();
  const deal = await prisma.deal.findUniqueOrThrow({
    where: { id: dealId },
    include: {
      product: { include: { images: { select: { id: true } } } },
      store: true,
      statusHistory: { orderBy: { createdAt: "desc" }, take: 10, select: { reason: true, createdAt: true } },
    },
  });
  const now = new Date();
  const history = await prisma.priceHistory.findMany({
    where: { productId: deal.productId, recordedAt: { gte: new Date(now.getTime() - 180 * 86_400_000) } },
    orderBy: { recordedAt: "asc" },
    select: { price: true, recordedAt: true, promotionalPrice: true },
  });
  const price = deal.promotionalPrice.toString();
  const stats = analyzePriceHistory(history.map((h) => ({ price: h.price.toString(), recordedAt: h.recordedAt, isPromotional: h.promotionalPrice !== null })), price);
  // Cadastro manual: o preço vale quando a equipe o conferiu na loja
  const lastConfidence: DataConfidence | null = deal.priceConfirmedAt ? "CONFIRMED" : null;
  const stated = discountPercent(deal.originalPrice?.toString() ?? null, price);
  const scored = scoreDeal({
    currentPrice: price,
    referencePrice: deal.originalPrice?.toString() ?? null,
    referenceConfidence: deal.originalPrice ? "APPROXIMATE" : "UNAVAILABLE",
    stats,
    availability: deal.availability,
    availabilityConfidence: deal.priceConfirmedAt ? "CONFIRMED" : "UNAVAILABLE",
    soldQuantity: null,
    listing: { picturesCount: deal.product.images.length, hasDescription: Boolean(deal.description), condition: deal.product.condition },
    relevant: true,
  });
  const disc = discountVerdict({ statedDiscount: stated, historySufficient: stats.sufficient, vsMedianPercent: stats.vsMedianPercent, falseDiscountSuspected: scored.falseDiscountSuspected });

  // Link de compra
  let link: LinkState = "missing";
  if (deal.affiliateLink) {
    link = validateAffiliateStructure(deal.product.platform, deal.affiliateLink).valid ? "affiliate" : "missing";
  } else if (s["affiliate.fallback"] === "ORIGINAL") {
    link = "original_allowed";
  }

  // Duplicidade: outra oferta ativa do mesmo produto
  const dup = await prisma.deal.findFirst({ where: { AND: [liveDealWhere(now), { productId: deal.productId, id: { not: deal.id } }] }, select: { slug: true } });

  const { score, factors } = qualityScore(
    {
      link,
      priceConfidence: lastConfidence,
      priceAgeMinutes: deal.priceConfirmedAt ? (now.getTime() - deal.priceConfirmedAt.getTime()) / 60_000 : null,
      maxPriceAgeMinutes: s["publish.maxPriceAgeMinutes"],
      availability: deal.availability,
      discount: disc.verdict,
      realDiscountPercent: disc.realDiscountPercent,
      historyPoints: stats.points,
      historySpanDays: stats.spanDays,
      sourceChecked: Boolean(deal.priceConfirmedAt),
      hasCoupon: Boolean(deal.couponCode),
      completeness: { title: deal.title.length >= 10, image: Boolean(deal.product.imageUrl), category: Boolean(deal.product.categoryId), description: Boolean(deal.description) },
      duplicateOf: dup?.slug ?? null,
      imageCount: deal.product.images.length || (deal.product.imageUrl ? 1 : 0),
    },
    s["curation.weights"],
  );

  // IA (opcional): recebe somente fatos já verificados
  let ai: { verdict: AiVerdict; flags: AiFlag[]; summary: string } | null = null;
  const wantAi = (opts.useAi ?? false) && s["curation.useAi"];
  if (wantAi) {
    const failures = deal.consecutiveCheckFailures;
    try {
      const r = await runAiTask({
        task: "DEAL_ANALYSIS",
        system: `Você é o curador de um site de ofertas. Decide se uma oferta merece ser publicada, com base SOMENTE nos fatos verificados abaixo.
${FACTS_ONLY_RULES}
- "approve" só se os fatos mostrarem uma oferta real e consistente. Na dúvida, "review".
- Marque "insufficient_data" quando faltarem dados para decidir. Não aprove por suposição.
- Preço anterior informado pela loja NÃO comprova desconto; o histórico registrado por nós é a referência.`,
        prompt: `DADOS:
- Produto: ${deal.title}
- Loja: ${deal.store?.name ?? deal.product.platform}
- Domínio do link: ${(() => { try { return new URL(deal.originalLink).hostname; } catch { return "desconhecido"; } })()}
- Preço atual: ${formatBRL(price)} (confiança: ${lastConfidence ?? "desconhecida"})
- Preço anterior informado pela loja: ${deal.originalPrice ? formatBRL(deal.originalPrice.toString()) : "desconhecido"}
- Desconto anunciado: ${stated !== null ? `${stated.toFixed(0)}%` : "nenhum"}
- Histórico registrado: ${stats.points} pontos em ${stats.spanDays} dias; mínimo ${stats.min ? formatBRL(stats.min) : "desconhecido"}; mediana ${stats.median ? formatBRL(stats.median) : "desconhecida"}; preço atual vs. mediana: ${stats.vsMedianPercent !== null ? `${stats.vsMedianPercent.toFixed(1)}%` : "desconhecido"}
- Anomalia de preço detectada por regra: ${stats.anomaly.reason ?? "não"}
- Avaliação de desconto por regra: ${disc.verdict}
- Cupom: ${deal.couponCode ? "informado (não verificável automaticamente)" : "nenhum"}
- Frete grátis: ${deal.freeShipping === null ? "desconhecido" : deal.freeShipping ? "sim, segundo a loja" : "não"}
- Disponibilidade: ${deal.availability}; falhas de verificação seguidas: ${failures}
- Últimos eventos de verificação: ${deal.statusHistory.map((h) => h.reason).slice(0, 5).join(" | ") || "nenhum"}
- Pontuação de qualidade por regras: ${score}/100

Responda: {"verdict": "approve|review|reject|suspend", "flags": [${AI_FLAGS.map((f) => `"${f}"`).join(", ")}], "summary": "até 3 frases"}`,
        schema: aiSchema,
        jsonSchema: aiJsonSchema,
        maxTokens: 400,
      });
      ai = { verdict: r.data.verdict, flags: [...new Set(r.data.flags)], summary: sanitizeText(r.data.summary, 600) };
    } catch (e) {
      if (!(e instanceof AiError) || (e.kind !== "disabled" && e.kind !== "not_configured")) {
        await audit("AI", "WARN", `Curadoria sem IA: ${(e as Error).message}`, { dealId });
      }
    }
  }

  const d = decideCuration({
    score,
    approveMin: s["curation.approveMin"],
    rejectBelow: s["curation.rejectBelow"],
    priceValid: (toCents(price) ?? 0) > 0,
    availability: deal.availability,
    duplicateOf: dup?.slug ?? null,
    discount: disc.verdict,
    allowUnverifiedDiscount: s["curation.allowUnverifiedDiscount"],
    link,
    linkPolicy: s["affiliate.fallback"],
    priceConfidence: lastConfidence,
    ai: ai ? { verdict: ai.verdict, flags: ai.flags } : null,
    aiRequired: wantAi,
  });

  const meta: CurationMeta = { reasons: d.reasons, basePrice: d.decision === "APPROVED" ? price : readMeta(deal.curationReasons).basePrice ?? price };
  const review = await prisma.$transaction(async (tx) => {
    const row = await tx.curationReview.create({
      data: {
        dealId,
        score,
        factors: factors as unknown as Prisma.InputJsonValue,
        discountVerdict: disc.verdict,
        aiVerdict: ai?.verdict ?? null,
        aiFlags: ai?.flags ?? [],
        aiSummary: ai?.summary ?? null,
        decision: d.decision,
        reasons: d.reasons,
        actor: opts.actor,
      },
    });
    await tx.deal.update({
      where: { id: dealId },
      data: {
        curationStatus: d.decision,
        curationScore: score,
        curationReasons: meta as unknown as Prisma.InputJsonValue,
        curatedAt: now,
        showDiscount: d.showDiscount,
        originalLinkAllowed: link === "original_allowed",
        ...(d.decision === "APPROVED" ? { suspendedReason: null, suspendedAt: null, suspendedBy: null } : {}),
      },
    });
    if (deal.curationStatus !== d.decision) {
      await tx.dealStatusHistory.create({
        data: { dealId, reason: `Curadoria: ${d.decision} (${score}/100). ${d.reasons.join(" ")}`.slice(0, 1000), actor: opts.actor, details: { reviewId: row.id, ai: ai?.verdict ?? null } },
      });
    }
    return row;
  });
  await audit("CURATION", d.decision === "APPROVED" ? "INFO" : "WARN", `Curadoria ${d.decision} (${score}/100): ${d.reasons.join(" ")}`, { dealId, productId: deal.productId, context: { ai: ai?.verdict, flags: ai?.flags } });
  return { decision: d.decision, score, reasons: d.reasons, aiVerdict: ai?.verdict ?? null, aiFlags: ai?.flags ?? [], aiSummary: ai?.summary ?? null, reviewId: review.id };
}

/** Retira a oferta do site sem apagar nada. code: price | link | manual | data */
export async function suspendDeal(dealId: string, reason: string, actor: string, code = "manual") {
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, select: { curationStatus: true, curationReasons: true } });
  const meta = { ...readMeta(deal.curationReasons), suspendCode: code };
  await prisma.$transaction([
    prisma.deal.update({ where: { id: dealId }, data: { curationStatus: "SUSPENDED", suspendedReason: reason.slice(0, 500), suspendedAt: new Date(), suspendedBy: actor, curationReasons: meta as unknown as Prisma.InputJsonValue } }),
    prisma.dealStatusHistory.create({ data: { dealId, reason: `Suspensa: ${reason}`.slice(0, 1000), actor, details: { code, from: deal.curationStatus } } }),
  ]);
  await audit("CURATION", "WARN", `Oferta suspensa (${code}): ${reason}`, { dealId, context: { actor } });
}

/** Aprovação/recusa manual pelo administrador (registrada no histórico). */
export async function setCurationManually(dealId: string, decision: "APPROVED" | "REJECTED", actor: string, note?: string) {
  const deal = await prisma.deal.findUniqueOrThrow({ where: { id: dealId }, select: { curationStatus: true, curationReasons: true, promotionalPrice: true, curationScore: true } });
  const reason = note?.trim() ? sanitizeText(note, 300) : decision === "APPROVED" ? "Aprovada manualmente." : "Recusada manualmente.";
  const meta = { ...readMeta(deal.curationReasons), reasons: [reason], ...(decision === "APPROVED" ? { basePrice: deal.promotionalPrice.toString(), suspendCode: undefined } : {}) };
  await prisma.$transaction([
    prisma.deal.update({
      where: { id: dealId },
      data: { curationStatus: decision, curatedAt: new Date(), curationReasons: meta as unknown as Prisma.InputJsonValue, ...(decision === "APPROVED" ? { suspendedReason: null, suspendedAt: null, suspendedBy: null } : {}) },
    }),
    prisma.curationReview.create({ data: { dealId, score: deal.curationScore ?? 0, factors: [], discountVerdict: "manual", decision, reasons: [reason], actor } }),
    prisma.dealStatusHistory.create({ data: { dealId, reason: `Curadoria manual: ${decision}. ${reason}`, actor, details: { from: deal.curationStatus } } }),
  ]);
  await audit("CURATION", "INFO", `Curadoria manual: ${decision}. ${reason}`, { dealId, context: { actor } });
}
