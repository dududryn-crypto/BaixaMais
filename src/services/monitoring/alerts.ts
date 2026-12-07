import type { AlertSeverity } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export async function createAlert(a: { type: string; severity: AlertSeverity; title: string; message: string; dealId?: string }) {
  // Evita alertas repetidos iguais não lidos para a mesma oferta
  const existing = await prisma.adminAlert.findFirst({
    where: { type: a.type, dealId: a.dealId ?? null, readAt: null, title: a.title },
    select: { id: true },
  });
  if (existing) return existing;
  return prisma.adminAlert.create({
    data: { type: a.type, severity: a.severity, title: a.title.slice(0, 200), message: a.message.slice(0, 1000), dealId: a.dealId ?? null },
  });
}

export async function unreadAlertCount() {
  return prisma.adminAlert.count({ where: { readAt: null } });
}
