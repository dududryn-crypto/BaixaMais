import type { CurationStatus, DataConfidence, DealAvailability } from "@prisma/client";

/**
 * Curadoria — partes determinísticas (sem banco, sem rede, sem IA), testáveis.
 * A pontuação de QUALIDADE (0–100) mede se os dados da oferta são confiáveis e completos.
 * A IA só pode tornar a decisão mais rígida (mandar para revisão/recusa), nunca aprovar sozinha.
 */

export type QualityWeights = {
  link: number;
  dataConfidence: number;
  priceVerified: number;
  availability: number;
  discount: number;
  history: number;
  source: number;
  coupon: number;
  completeness: number;
  uniqueness: number;
  media: number;
};

export type DiscountVerdict = "confirmed" | "unverified" | "false" | "none";
export type LinkState = "affiliate" | "manual_affiliate" | "original_allowed" | "missing";

export interface QualityInput {
  link: LinkState;
  priceConfidence: DataConfidence | null;
  /** Minutos desde a última confirmação do preço na loja (null = nunca) */
  priceAgeMinutes: number | null;
  maxPriceAgeMinutes: number;
  availability: DealAvailability;
  discount: DiscountVerdict;
  /** Desconto real vs. mediana histórica (%; positivo = mais barato que o normal) */
  realDiscountPercent: number | null;
  historyPoints: number;
  historySpanDays: number;
  /** A equipe conferiu a oferta na loja */
  sourceChecked: boolean;
  hasCoupon: boolean;
  completeness: { title: boolean; image: boolean; category: boolean; description: boolean };
  duplicateOf: string | null;
  imageCount: number;
}

export interface QualityFactor {
  key: keyof QualityWeights;
  label: string;
  /** 0–1 */
  value: number;
  weight: number;
  detail: string;
}

export const FACTOR_LABEL: Record<keyof QualityWeights, string> = {
  link: "Link de compra",
  dataConfidence: "Confiança dos dados",
  priceVerified: "Preço verificado",
  availability: "Disponibilidade",
  discount: "Qualidade do desconto",
  history: "Histórico de preços",
  source: "Conferência na loja",
  coupon: "Cupom",
  completeness: "Dados completos",
  uniqueness: "Sem duplicidade",
  media: "Imagens",
};

const AVAIL_VALUE: Partial<Record<DealAvailability, number>> = { ACTIVE: 1, PRICE_CHANGED: 0.8, CHECK_PENDING: 0.4, UNKNOWN: 0.2 };

export function qualityScore(i: QualityInput, w: QualityWeights): { score: number; factors: QualityFactor[] } {
  const f = (key: keyof QualityWeights, value: number, detail: string): QualityFactor => ({ key, label: FACTOR_LABEL[key], value: Math.max(0, Math.min(1, value)), weight: w[key], detail });
  const comp = Object.values(i.completeness).filter(Boolean).length / 4;
  const factors: QualityFactor[] = [
    f("link", { affiliate: 1, manual_affiliate: 0.85, original_allowed: 0.4, missing: 0 }[i.link], { affiliate: "Link de afiliado válido", manual_affiliate: "Link de afiliado informado manualmente", original_allowed: "Link original da loja (sem afiliado)", missing: "Sem link de compra válido" }[i.link]),
    f("dataConfidence", i.priceConfidence === "CONFIRMED" ? 1 : i.priceConfidence === "APPROXIMATE" ? 0.5 : 0, i.priceConfidence ? `Preço com confiança ${i.priceConfidence.toLowerCase()}` : "Preço ainda não conferido"),
    f(
      "priceVerified",
      i.priceAgeMinutes === null ? 0 : i.priceAgeMinutes <= i.maxPriceAgeMinutes ? 1 : i.priceAgeMinutes <= 24 * 60 ? 0.6 : 0.1,
      i.priceAgeMinutes === null ? "Preço nunca conferido na loja" : `Conferido há ${Math.round(i.priceAgeMinutes)} min`,
    ),
    f("availability", AVAIL_VALUE[i.availability] ?? 0, `Disponibilidade: ${i.availability}`),
    f(
      "discount",
      i.discount === "confirmed" ? Math.min(1, 0.6 + (i.realDiscountPercent ?? 0) / 50) : i.discount === "none" ? 0.5 : i.discount === "unverified" ? 0.25 : 0,
      { confirmed: `Desconto comprovado pelo histórico${i.realDiscountPercent !== null ? ` (${i.realDiscountPercent.toFixed(0)}% abaixo da mediana)` : ""}`, none: "Sem desconto anunciado", unverified: "Desconto anunciado sem comprovação", false: "Desconto anunciado não confere com o histórico" }[i.discount],
    ),
    f("history", i.historyPoints >= 3 && i.historySpanDays >= 7 ? 1 : i.historyPoints >= 2 ? 0.5 : i.historyPoints === 1 ? 0.2 : 0, `${i.historyPoints} registro(s) em ${Math.round(i.historySpanDays)} dia(s)`),
    f("source", i.sourceChecked ? 1 : 0.4, i.sourceChecked ? "Conferida na loja pela equipe" : "Ainda não conferida na loja"),
    f("coupon", i.hasCoupon ? 0.5 : 1, i.hasCoupon ? "Cupom informado, sem verificação automática disponível" : "Preço não depende de cupom"),
    f("completeness", comp, `${Math.round(comp * 4)}/4 campos (título, imagem, categoria, descrição)`),
    f("uniqueness", i.duplicateOf ? 0 : 1, i.duplicateOf ? "Já existe outra oferta ativa deste produto" : "Oferta única"),
    f("media", i.imageCount >= 3 ? 1 : i.imageCount >= 1 ? 0.6 : 0, `${i.imageCount} imagem(ns)`),
  ];
  const totalW = factors.reduce((n, x) => n + x.weight, 0);
  const score = totalW > 0 ? Math.round((100 * factors.reduce((n, x) => n + x.value * x.weight, 0)) / totalW) : 0;
  return { score, factors };
}

/** Comprovação do desconto: nunca confia só no "de" informado pela loja ou pela mensagem. */
export function discountVerdict(p: {
  statedDiscount: number | null;
  historySufficient: boolean;
  vsMedianPercent: number | null;
  falseDiscountSuspected: boolean;
}): { verdict: DiscountVerdict; realDiscountPercent: number | null } {
  const real = p.historySufficient && p.vsMedianPercent !== null ? -p.vsMedianPercent : null;
  if (p.falseDiscountSuspected) return { verdict: "false", realDiscountPercent: real };
  if (real !== null && real >= 5) return { verdict: "confirmed", realDiscountPercent: real };
  if (p.statedDiscount !== null && p.statedDiscount >= 1) return { verdict: real !== null && real < 1 ? "false" : "unverified", realDiscountPercent: real };
  return { verdict: "none", realDiscountPercent: real };
}

export type AiVerdict = "approve" | "review" | "reject" | "suspend";
export const AI_FLAGS = [
  "inconsistent_data",
  "possible_price_error",
  "doubtful_discount",
  "no_real_offer",
  "possibly_fake",
  "insufficient_data",
] as const;
export type AiFlag = (typeof AI_FLAGS)[number];

export const AI_FLAG_LABEL: Record<AiFlag, string> = {
  inconsistent_data: "dados inconsistentes",
  possible_price_error: "possível erro de preço",
  doubtful_discount: "desconto duvidoso",
  no_real_offer: "sem oferta real (preço normal)",
  possibly_fake: "possível oferta falsa",
  insufficient_data: "dados insuficientes",
};

export interface DecisionInput {
  score: number;
  approveMin: number;
  rejectBelow: number;
  priceValid: boolean;
  availability: DealAvailability;
  duplicateOf: string | null;
  discount: DiscountVerdict;
  allowUnverifiedDiscount: boolean;
  link: LinkState;
  linkPolicy: "BLOCK" | "REVIEW" | "ORIGINAL";
  priceConfidence: DataConfidence | null;
  ai: { verdict: AiVerdict; flags: AiFlag[] } | null;
  aiRequired: boolean;
}

export interface Decision {
  decision: CurationStatus;
  reasons: string[];
  /** false = esconder "de"/percentual (desconto não comprovado) */
  showDiscount: boolean;
}

const ENDED: DealAvailability[] = ["OUT_OF_STOCK", "UNAVAILABLE", "EXPIRED", "PAUSED"];

export function decideCuration(i: DecisionInput): Decision {
  const reasons: string[] = [];
  let showDiscount = true;

  // Bloqueios objetivos
  if (!i.priceValid) return { decision: "REJECTED", reasons: ["Preço inválido."], showDiscount: false };
  if (i.duplicateOf) return { decision: "REJECTED", reasons: [`Duplicada: já existe uma oferta ativa deste produto (${i.duplicateOf}).`], showDiscount };
  if (ENDED.includes(i.availability)) return { decision: "REJECTED", reasons: ["Produto indisponível na loja (esgotado, encerrado ou removido)."], showDiscount };

  let review = false;
  if (i.priceConfidence === null || i.priceConfidence === "UNAVAILABLE" || i.priceConfidence === "STALE") {
    review = true;
    reasons.push("Preço ainda não conferido pela equipe.");
  }
  if (i.discount === "false") {
    showDiscount = false;
    reasons.push("O desconto anunciado não confere com o histórico de preços.");
    if (!i.allowUnverifiedDiscount) review = true;
  } else if (i.discount === "unverified") {
    showDiscount = false;
    reasons.push("Desconto anunciado sem evidência suficiente: o percentual não será exibido.");
    if (!i.allowUnverifiedDiscount) review = true;
  }
  if (i.link === "missing") {
    reasons.push(i.linkPolicy === "BLOCK" ? "Sem link de afiliado (regra: bloquear)." : "Sem link de afiliado: aguardando o link do portal da loja.");
    if (i.linkPolicy === "BLOCK") return { decision: "REJECTED", reasons, showDiscount };
    review = true;
  }

  // IA: só endurece a decisão
  if (i.ai) {
    if (i.ai.flags.length) reasons.push(`IA apontou: ${i.ai.flags.map((f) => AI_FLAG_LABEL[f]).join(", ")}.`);
    if (i.ai.verdict === "reject" && i.score < i.approveMin) return { decision: "REJECTED", reasons: [...reasons, "IA e pontuação indicam recusa."], showDiscount };
    if (i.ai.verdict !== "approve" || i.ai.flags.length) review = true;
  } else if (i.aiRequired) {
    reasons.push("Análise da IA indisponível: decisão só por regras.");
  }

  if (i.score < i.rejectBelow) return { decision: "REJECTED", reasons: [...reasons, `Pontuação de qualidade ${i.score} abaixo do mínimo (${i.rejectBelow}).`], showDiscount };
  if (review) return { decision: "REVIEW", reasons, showDiscount };
  if (i.score < i.approveMin) return { decision: "REVIEW", reasons: [...reasons, `Pontuação ${i.score} abaixo da aprovação automática (${i.approveMin}).`], showDiscount };
  return { decision: "APPROVED", reasons: reasons.length ? reasons : ["Todas as regras atendidas."], showDiscount };
}

/** Aumento de preço que torna a oferta publicada incompatível. */
export function priceIncreaseExceeds(basePrice: number, current: number, maxPct: number): boolean {
  if (!(basePrice > 0) || !(current > 0)) return false;
  return ((current - basePrice) / basePrice) * 100 > maxPct;
}

/** Rótulos de situação usados no painel (derivados dos três eixos: editorial, loja, curadoria). */
export type OfferState = "active" | "paused" | "expired" | "sold_out" | "invalid" | "pending_review" | "rejected" | "suspended" | "archived" | "draft";

export function offerState(d: { status: string; availability: DealAvailability; curationStatus: CurationStatus }): OfferState {
  if (d.curationStatus === "REJECTED") return "rejected";
  if (d.curationStatus === "SUSPENDED") return "suspended";
  if (d.status === "UNPUBLISHED") return "archived";
  if (d.status === "PAUSED" || d.availability === "PAUSED") return "paused";
  if (d.availability === "EXPIRED") return "expired";
  if (d.availability === "OUT_OF_STOCK") return "sold_out";
  if (d.availability === "UNAVAILABLE" || d.availability === "ERROR") return "invalid";
  if (d.curationStatus === "REVIEW") return "pending_review";
  if (d.status === "DRAFT") return "draft";
  return "active";
}

export const OFFER_STATE_LABEL: Record<OfferState, string> = {
  active: "Ativa",
  paused: "Pausada",
  expired: "Expirada",
  sold_out: "Esgotada",
  invalid: "Inválida",
  pending_review: "Em revisão",
  rejected: "Recusada",
  suspended: "Suspensa",
  archived: "Arquivada",
  draft: "Rascunho",
};
