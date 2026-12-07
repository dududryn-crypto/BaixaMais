import type { AuditCategory, AuditLevel, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { redactText, redactValue } from "@/lib/security/redact";

/**
 * Log de auditoria persistente (tabela AuditLog), visível em /admin/logs.
 * Nunca lança exceção: uma falha ao registrar log não pode derrubar a operação.
 * Todo texto e contexto passa por redação de segredos antes de ser salvo.
 */
export async function audit(
  category: AuditCategory,
  level: AuditLevel,
  message: string,
  ref: { dealId?: string | null; productId?: string | null; context?: Record<string, unknown> } = {},
): Promise<void> {
  const msg = redactText(message).slice(0, 2000);
  const line = `[audit:${category}:${level}] ${msg}`;
  if (level === "ERROR") console.error(line);
  else if (level === "WARN") console.warn(line);
  try {
    await prisma.auditLog.create({
      data: {
        category,
        level,
        message: msg,
        dealId: ref.dealId ?? null,
        productId: ref.productId ?? null,
        context: ref.context ? (redactValue(ref.context) as Prisma.InputJsonValue) : undefined,
      },
    });
  } catch (e) {
    console.error("[audit] falha ao registrar log:", (e as Error).message);
  }
}

export function errorInfo(e: unknown): Record<string, unknown> {
  const err = e as { name?: string; message?: string; kind?: string; status?: number };
  return { name: err?.name, kind: err?.kind, status: err?.status, message: redactText(String(err?.message ?? e)).slice(0, 500) };
}
