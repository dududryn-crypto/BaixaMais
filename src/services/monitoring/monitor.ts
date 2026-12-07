import type { DealAvailability } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { audit } from "@/services/audit/audit";

export const AVAILABILITY_LABEL: Record<DealAvailability, string> = {
  ACTIVE: "ativa",
  PRICE_CHANGED: "preço alterado",
  OUT_OF_STOCK: "sem estoque",
  UNAVAILABLE: "indisponível",
  EXPIRED: "encerrada",
  PAUSED: "pausada na loja",
  CHECK_PENDING: "em verificação",
  UNKNOWN: "não verificada",
  ERROR: "erro de verificação",
};

/** Expira ofertas cujo prazo (expiresAt) passou. */
export async function expireDueDeals(now = new Date()): Promise<number> {
  const due = await prisma.deal.findMany({
    where: { expiresAt: { lte: now }, availability: { not: "EXPIRED" }, status: { in: ["PUBLISHED", "SCHEDULED"] } },
    select: { id: true, availability: true, title: true },
  });
  for (const d of due) {
    await prisma.$transaction([
      // prazo vencido não é reativado automaticamente
      prisma.deal.update({
        where: { id: d.id },
        data: { availability: "EXPIRED", endedAt: now, endedReason: "Prazo de validade da oferta atingido.", autoReactivate: false },
      }),
      prisma.dealStatusHistory.create({
        data: { dealId: d.id, fromAvailability: d.availability, toAvailability: "EXPIRED", reason: "Prazo de validade da oferta atingido.", actor: "system" },
      }),
    ]);
    await audit("DEAL_ENDED", "INFO", "Oferta encerrada: prazo de validade atingido.", { dealId: d.id });
  }
  return due.length;
}
