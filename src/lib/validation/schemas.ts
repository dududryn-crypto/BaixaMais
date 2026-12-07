import { z } from "zod";
import { parseMoneyInput } from "@/lib/utils/money";
import { safeHttpUrl } from "@/lib/security/sanitize";

const money = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = parseMoneyInput(v);
    if (p === null) ctx.addIssue({ code: "custom", message: "Valor inválido" });
    return p ?? "0";
  });

const optionalMoney = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const p = parseMoneyInput(v);
    if (p === null) ctx.addIssue({ code: "custom", message: "Valor inválido" });
    return p;
  });

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => safeHttpUrl(v) !== null, "URL inválida (use http/https)");

const optionalUrl = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || safeHttpUrl(v) !== null, "URL inválida");

/**
 * Campos datetime-local chegam sem fuso ("2026-11-20T10:00"). Interpretamos no horário
 * de Brasília (UTC-3, sem horário de verão desde 2019), independentemente do fuso da VPS.
 */
export function parseLocalDateTime(v: string): Date | null {
  const withTz = /([zZ]|[+-]\d{2}:?\d{2})$/.test(v) ? v : `${v.length === 16 ? `${v}:00` : v}-03:00`;
  const d = new Date(withTz);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Date -> valor para input datetime-local, no horário de Brasília. */
export function toLocalInput(d: Date | null | undefined): string {
  if (!d) return "";
  return new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 16);
}

const optionalDate = z
  .string()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = parseLocalDateTime(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "Data inválida" });
      return null;
    }
    return d;
  });

export const dealFormSchema = z
  .object({
    title: z.string().trim().min(5, "Mínimo de 5 caracteres").max(160),
    description: z.string().max(10000).optional().default(""),
    summary: z.string().max(400).optional().default(""),
    highlights: z.string().max(2000).optional().default(""),
    tags: z.string().max(500).optional().default(""),
    promotionalPrice: money,
    originalPrice: optionalMoney,
    affiliateLink: optionalUrl,
    originalLink: httpUrl,
    imageUrl: optionalUrl,
    categoryId: z.string().max(40).optional().transform((v) => v || null),
    subcategoryId: z.string().max(40).optional().transform((v) => v || null),
    featured: z.union([z.literal("on"), z.literal("true"), z.literal("")]).optional().transform((v) => v === "on" || v === "true"),
    couponCode: z
      .string()
      .trim()
      .max(40)
      .regex(/^[A-Za-z0-9_-]*$/, "Cupom: use letras, números, hífen ou sublinhado")
      .optional()
      .transform((v) => (v ? v.toUpperCase() : null)),
    couponDescription: z.string().trim().max(200).optional().transform((v) => v || null),
    expiresAt: optionalDate,
    publishedAt: optionalDate,
  })
  .superRefine((d, ctx) => {
    if (d.originalPrice && Number(d.originalPrice) <= Number(d.promotionalPrice)) {
      ctx.addIssue({ code: "custom", path: ["originalPrice"], message: "O preço anterior deve ser maior que o atual" });
    }
    if (Number(d.promotionalPrice) <= 0) {
      ctx.addIssue({ code: "custom", path: ["promotionalPrice"], message: "Informe o preço atual" });
    }
  });
export type DealFormInput = z.infer<typeof dealFormSchema>;

export const categoryFormSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-z0-9-]*$/, "Use apenas letras minúsculas, números e hífens")
    .optional()
    .default(""),
  description: z.string().trim().max(500).optional().default(""),
  imageUrl: optionalUrl,
  externalCategoryId: z
    .string()
    .trim()
    .max(30)
    .regex(/^([A-Z]{3}\d+)?$/, "Formato esperado: MLB1234")
    .optional()
    .transform((v) => v || null),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  parentId: z.string().max(40).optional().transform((v) => v || null),
  active: z.union([z.literal("on"), z.literal("")]).optional().transform((v) => v === "on"),
});

export const trackSchema = z.object({
  dealId: z.string().min(10).max(40).regex(/^[a-z0-9]+$/),
  source: z.string().max(40).regex(/^[a-z0-9_-]*$/i).optional(),
});

/** Converte FormData em objeto simples (somente strings). */
export function formToObject(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  return out;
}

export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.map(String).join(".") || "_form";
    out[k] ??= i.message;
  }
  return out;
}
