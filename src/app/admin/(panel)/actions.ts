"use server";

import { STORE_HINTS } from "@/services/whatsapp/capture-rules";
import { revalidatePath } from "next/cache";
import { audit } from "@/services/audit/audit";
import { curateDeal, setCurationManually, suspendDeal } from "@/services/curation/curate";
import { reprocessInbound } from "@/services/whatsapp/inbound";
import { BannerImageError, normalizeBannerLink, storeBannerImage } from "@/services/banners/banners";
import { moderateComment, staffReply } from "@/services/community/community";
import { redirect } from "next/navigation";
import type { AdminRole } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { requireAdmin } from "@/lib/auth/session";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { sanitizeText } from "@/lib/security/sanitize";
import { slugify, uniqueSlug } from "@/lib/utils/slug";
import {
  categoryFormSchema,
  dealFormSchema,
  fieldErrors,
  formToObject,
  parseLocalDateTime,
} from "@/lib/validation/schemas";
import { applyDealAction, createManualDeal, deleteDeal, updateDealFromForm, type DealAction } from "@/services/products/deals";
import { syncSchedulers } from "@/lib/queue/schedulers";
import { setSettings, settingsSchema, type AllSettings, type SettingKey } from "@/services/settings/settings";
import { analyzeProduct } from "@/services/ai/product-analyzer";
import { AiError } from "@/services/ai/ai-provider";

/** Toda ação: sessão válida no banco + papel mínimo + limite de requisições. */
async function guard(minRole: AdminRole = "EDITOR") {
  const admin = await requireAdmin(minRole);
  const rl = await rateLimit(`admin:${admin.id}`, LIMITS.adminMutation.limit, LIMITS.adminMutation.window);
  if (!rl.allowed) redirect("/admin/dashboard?erro=limite");
  return admin;
}

const idSchema = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v : "";
  if (!/^[a-z0-9]{10,40}$/.test(s)) throw new Error("Identificador inválido.");
  return s;
};

function back(path: string, params: Record<string, string>): never {
  const qs = new URLSearchParams(params).toString();
  redirect(qs ? `${path}?${qs}` : path);
}

// ---------------------------------------------------------------------------
// Ofertas
// ---------------------------------------------------------------------------

export type DealFormState = { errors?: Record<string, string>; message?: string } | undefined;

export async function saveDealAction(_prev: DealFormState, formData: FormData): Promise<DealFormState> {
  const admin = await guard("EDITOR");
  const raw = formToObject(formData);
  const parsed = dealFormSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), message: "Revise os campos destacados." };

  // Imagem enviada do computador / colada: grava no servidor e usa como imagem do produto
  let input = parsed.data;
  const file = formData.get("imageFile");
  if (file instanceof File && file.size > 0) {
    try {
      const { storeImageBytes } = await import("@/services/banners/banners");
      const { mediaUrl } = await import("@/services/images/image-store");
      const rel = await storeImageBytes(new Uint8Array(await file.arrayBuffer()));
      input = { ...input, imageUrl: mediaUrl(rel) };
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "Não foi possível salvar a imagem.";
      return { errors: { imageFile: msg }, message: "Revise os campos destacados." };
    }
  }

  // Veio da Central WhatsApp sem imagem nova: usa a foto que chegou no grupo
  if (!input.imageUrl && !raw.id && typeof raw.captureId === "string" && /^[a-z0-9]{10,40}$/.test(raw.captureId)) {
    const cap = await prisma.whatsappCapture.findUnique({ where: { id: raw.captureId }, select: { imageUrl: true } });
    if (cap?.imageUrl && /^\/media\/images\/[a-f0-9]{2}\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(cap.imageUrl)) input = { ...input, imageUrl: cap.imageUrl };
  }

  const id = raw.id;
  let dealId: string;
  if (id) {
    dealId = idSchema(id);
    await updateDealFromForm(dealId, input, admin.id);
  } else {
    const deal = await createManualDeal(input, admin.id);
    dealId = deal.id;
    // Cadastro aberto a partir da Central de Ofertas WhatsApp: vincula a captura à oferta criada
    const captureId = typeof raw.captureId === "string" && /^[a-z0-9]{10,40}$/.test(raw.captureId) ? raw.captureId : null;
    if (captureId) {
      const { linkCaptureToDeal } = await import("@/services/whatsapp/capture");
      await linkCaptureToDeal(captureId, dealId, admin.id).catch(() => undefined);
    }
  }
  revalidatePath("/", "layout");
  redirect(`/admin/ofertas/${dealId}?ok=${id ? "salvo" : "criada"}`);
}

const ACTIONS: DealAction[] = ["publish", "unpublish", "pause", "resume", "schedule", "feature", "unfeature"];
const ACTION_OK: Record<DealAction, string> = {
  publish: "publicada",
  unpublish: "despublicada",
  pause: "pausada",
  resume: "retomada",
  schedule: "agendada",
  feature: "destacada",
  unfeature: "destacada",
};

export async function dealStatusAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("id"));
  const action = String(formData.get("action")) as DealAction;
  if (!ACTIONS.includes(action)) throw new Error("Ação inválida.");
  const when = formData.get("scheduleAt");
  const scheduleAt = typeof when === "string" && when ? parseLocalDateTime(when) : null;
  const res = await applyDealAction(id, action, admin.id, scheduleAt);
  revalidatePath("/", "layout");
  const ret = String(formData.get("returnTo") || `/admin/ofertas/${id}`);
  const safeReturn = ret.startsWith("/admin/") ? ret : `/admin/ofertas/${id}`;
  if (!res.ok) back(safeReturn, { erro: "acao", detail: res.errors.join(" ") });
  back(safeReturn, { ok: ACTION_OK[action], ...(res.warnings.length ? { detail: res.warnings.join(" ") } : {}) });
}

export async function deleteDealAction(formData: FormData) {
  await guard("ADMIN");
  const id = idSchema(formData.get("id"));
  await deleteDeal(id);
  revalidatePath("/", "layout");
  back("/admin/ofertas", { ok: "excluida" });
}

/** Reprocessar análise da IA (ignora o cache e reescreve os textos). */
export async function prepareEditorialAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("id"));
  let detail = "";
  try {
    const r = await analyzeProduct(id, { force: true, actor: admin.id });
    detail = r.status === "rules_only" ? `IA não executada: ${r.error}. Categoria aplicada por regras.` : `Modelo: ${r.model}.`;
  } catch (e) {
    const msg = e instanceof AiError ? e.message : "Falha ao analisar com IA.";
    back(`/admin/ofertas/${id}`, { erro: "acao", detail: msg });
  }
  revalidatePath("/", "layout");
  back(`/admin/ofertas/${id}`, { ok: "editorial", detail });
}

/** A equipe conferiu na loja que o preço e o estoque continuam valendo. */
export async function confirmPriceAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("id"));
  const now = new Date();
  await prisma.$transaction([
    prisma.deal.update({ where: { id }, data: { priceConfirmedAt: now, lastCheckedAt: now } }),
    prisma.dealStatusHistory.create({ data: { dealId: id, reason: "Preço conferido na loja pela equipe.", actor: admin.id } }),
  ]);
  revalidatePath("/", "layout");
  back(`/admin/ofertas/${id}`, { ok: "salvo", detail: "Preço marcado como conferido agora." });
}

// ---------------------------------------------------------------------------
// Categorias
// ---------------------------------------------------------------------------

export type SimpleFormState = { errors?: Record<string, string>; message?: string; ok?: boolean } | undefined;

export async function saveCategoryAction(_prev: SimpleFormState, formData: FormData): Promise<SimpleFormState> {
  await guard("ADMIN");
  const raw = formToObject(formData);
  const parsed = categoryFormSchema.safeParse(raw);
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const id = raw.id ? idSchema(raw.id) : null;
  if (d.parentId) {
    const parent = await prisma.category.findUnique({ where: { id: d.parentId }, select: { parentId: true } });
    if (!parent || parent.parentId) return { errors: { parentId: "Escolha uma categoria principal como pai (máximo de 2 níveis)." } };
    if (id && (await prisma.category.count({ where: { parentId: id } })) > 0) {
      return { errors: { parentId: "Esta categoria tem subcategorias e não pode virar subcategoria." } };
    }
  }
  const desired = d.slug || slugify(d.name);
  const slug = await uniqueSlug(desired, async (s) => Boolean(await prisma.category.findFirst({ where: { slug: s, ...(id ? { id: { not: id } } : {}) } })));
  const data = {
    name: sanitizeText(d.name, 80),
    slug,
    description: sanitizeText(d.description, 500) || null,
    imageUrl: d.imageUrl,
    externalCategoryId: d.externalCategoryId,
    sortOrder: d.sortOrder,
    active: d.active,
    parentId: d.parentId && d.parentId !== id ? d.parentId : null,
  };
  if (id) await prisma.category.update({ where: { id }, data });
  else await prisma.category.create({ data });
  revalidatePath("/", "layout");
  redirect("/admin/categorias?ok=salvo");
}

export async function deleteCategoryAction(formData: FormData) {
  await guard("ADMIN");
  const id = idSchema(formData.get("id"));
  // Produtos ficam sem categoria (onDelete: SetNull)
  await prisma.category.delete({ where: { id } });
  revalidatePath("/", "layout");
  back("/admin/categorias", { ok: "salvo" });
}

// ---------------------------------------------------------------------------
// Configurações e alertas
// ---------------------------------------------------------------------------

export async function saveSettingsAction(_prev: SimpleFormState, formData: FormData): Promise<SimpleFormState> {
  await guard("OWNER");
  const raw = formToObject(formData);
  const values: Partial<Record<SettingKey, unknown>> = {};
  const errors: Record<string, string> = {};
  for (const key of Object.keys(settingsSchema) as SettingKey[]) {
    if (!(key in raw) && !formData.has(`${key}__present`)) continue;
    const v = raw[key];
    const schema = settingsSchema[key];
    let candidate: unknown = v;
    const def = schema.parse(undefined);
    if (typeof def === "boolean") candidate = v === "on";
    else if (typeof def === "number" || key.endsWith("CostPerMTokUsd")) candidate = v === "" || v === undefined ? (key.endsWith("CostPerMTokUsd") ? null : undefined) : Number(String(v).replace(",", "."));
    else if (Array.isArray(def)) candidate = formData.getAll(key).map(String).filter(Boolean);
    const parsed = schema.safeParse(candidate);
    if (!parsed.success) errors[key] = parsed.error.issues[0]?.message ?? "Valor inválido";
    else values[key] = parsed.data;
  }
  if (Object.keys(errors).length) return { errors, message: "Revise os campos destacados." };

  // Ativar publicação automática exige confirmação explícita
  if (values["publish.mode"] === "AUTO" && raw["confirmAuto"] !== "on") {
    return { errors: { "publish.mode": "Marque a confirmação para ativar a publicação automática." } };
  }
  await setSettings(values as Partial<AllSettings>);
  await syncSchedulers().catch((e) => console.warn("[settings] agendamentos não sincronizados (Redis indisponível?):", e.message));
  return { ok: true, message: "Configurações salvas." };
}

export async function markAlertsReadAction(formData: FormData) {
  await guard("EDITOR");
  const id = formData.get("id");
  if (typeof id === "string" && id) await prisma.adminAlert.update({ where: { id: idSchema(id) }, data: { readAt: new Date() } });
  else await prisma.adminAlert.updateMany({ where: { readAt: null }, data: { readAt: new Date() } });
  back("/admin/alertas", {});
}

// ---------------------------------------------------------------------------
// Comunidade: moderação de comentários
// ---------------------------------------------------------------------------

export async function moderateCommentAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(String(formData.get("id") ?? ""));
  const decision = formData.get("decision") === "APPROVED" ? "APPROVED" : "REJECTED";
  await moderateComment(id, decision, admin.id);
  revalidatePath("/admin/comentarios");
  revalidatePath("/", "layout");
}

export async function staffReplyAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const dealId = idSchema(String(formData.get("dealId") ?? ""));
  const parentRaw = String(formData.get("parentId") ?? "");
  const parentId = parentRaw ? idSchema(parentRaw) : null;
  await staffReply(dealId, parentId, String(formData.get("body") ?? ""), admin.name);
  revalidatePath("/admin/comentarios");
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Curadoria
// ---------------------------------------------------------------------------

function dealReturn(formData: FormData, id: string) {
  return String(formData.get("returnTo") ?? "") === "curadoria" ? "/admin/curadoria" : `/admin/ofertas/${id}`;
}

export async function curateDealAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("dealId"));
  const r = await curateDeal(id, { actor: admin.id, useAi: formData.get("ai") === "1" });
  revalidatePath("/", "layout");
  back(dealReturn(formData, id), { ok: "curadoria", detail: `${r.decision} (${r.score}/100). ${r.reasons.join(" ")}${r.aiSummary ? ` IA: ${r.aiSummary}` : ""}` });
}

export async function suspendDealAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("dealId"));
  const reason = sanitizeText(String(formData.get("reason") ?? ""), 300) || "Suspensa manualmente pelo administrador.";
  await suspendDeal(id, reason, admin.id, "manual");
  revalidatePath("/", "layout");
  back(dealReturn(formData, id), { ok: "suspensa" });
}

export async function reactivateDealAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("dealId"));
  await setCurationManually(id, "APPROVED", admin.id, "Reativada manualmente.");
  revalidatePath("/", "layout");
  back(dealReturn(formData, id), { ok: "reativada" });
}

export async function setCurationAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("dealId"));
  const decision = formData.get("decision") === "APPROVED" ? "APPROVED" : "REJECTED";
  await setCurationManually(id, decision, admin.id, String(formData.get("note") ?? ""));
  revalidatePath("/", "layout");
  back(dealReturn(formData, id), { ok: decision === "APPROVED" ? "aprovada" : "recusada" });
}

export async function reprocessInboundAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const id = idSchema(formData.get("id"));
  const r = await reprocessInbound(id, admin.id);
  revalidatePath("/admin/curadoria");
  back("/admin/curadoria", { ok: "reprocessada", detail: r.outcome === "created" ? "Nova oferta na Central WhatsApp." : r.outcome === "merged" ? "Oferta já estava na Central." : r.outcome === "ignored" ? "Filtrada pelas regras da Central." : "" });
}

const WEIGHT_KEYS = ["link", "dataConfidence", "priceVerified", "availability", "discount", "history", "source", "coupon", "completeness", "uniqueness", "media"] as const;

export async function saveCurationSettingsAction(formData: FormData) {
  const admin = await guard("OWNER");
  const num = (k: string, min: number, max: number) => {
    const n = Number(String(formData.get(k) ?? "").replace(",", "."));
    if (!Number.isFinite(n) || n < min || n > max) back("/admin/curadoria/regras", { erro: "acao", detail: `Valor inválido em ${k} (de ${min} a ${max}).` });
    return n;
  };
  const weights = Object.fromEntries(WEIGHT_KEYS.map((k) => [k, num(`w.${k}`, 0, 10)])) as AllSettings["curation.weights"];
  const approveMin = Math.round(num("approveMin", 0, 100));
  const rejectBelow = Math.round(num("rejectBelow", 0, 100));
  if (rejectBelow >= approveMin) back("/admin/curadoria/regras", { erro: "acao", detail: "O mínimo para recusar precisa ser menor que o mínimo para aprovar." });
  const fallback = String(formData.get("fallback"));
  if (!["BLOCK", "REVIEW", "ORIGINAL"].includes(fallback)) back("/admin/curadoria/regras", { erro: "acao", detail: "Regra de link inválida." });
  const senders = String(formData.get("allowedSenders") ?? "")
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter((x) => /^(\d{8,15}|[\w.-]+@g\.us)$/.test(x))
    .slice(0, 50);
  await setSettings({
    "curation.useAi": formData.get("useAi") === "on",
    "curation.allowUnverifiedDiscount": formData.get("allowUnverifiedDiscount") === "on",
    "curation.approveMin": approveMin,
    "curation.rejectBelow": rejectBelow,
    "curation.weights": weights,
    "affiliate.fallback": fallback as AllSettings["affiliate.fallback"],
    "whatsapp.enabled": formData.get("whatsappEnabled") === "on",
    "whatsapp.acceptFromMe": formData.get("acceptFromMe") === "on",
    "whatsapp.allowedSenders": senders,
    "whatsapp.captureUseAi": formData.get("captureUseAi") === "on",
    "whatsapp.captureMaxAgeMinutes": Math.round(num("captureMaxAgeMinutes", 5, 1440)),
    "whatsapp.aiModel": String(formData.get("whatsappAiModel") ?? "").trim().replace(/[^\w.:-]/g, "").slice(0, 100) || "gpt-5.4-nano",
    "whatsapp.captureStores": STORE_HINTS.map((h) => h.label).filter((l) => formData.getAll("captureStores").includes(l)),
    "whatsapp.groupsOnly": formData.get("groupsOnly") === "on",
    "whatsapp.autoMonitorGroups": formData.get("autoMonitorGroups") === "on",
    "whatsapp.captureMinConfidence": Math.round(num("captureMinConfidence", 0, 100)),
  });
  await syncSchedulers().catch(() => undefined);
  await audit("CURATION", "INFO", "Regras de curadoria, afiliados e WhatsApp atualizadas.", { context: { actor: admin.id } });
  revalidatePath("/admin/curadoria");
  back("/admin/curadoria/regras", { ok: "salvo" });
}

// ---------------------------------------------------------------------------
// Banners
// ---------------------------------------------------------------------------

const PLACEMENTS = ["HOME_CAROUSEL", "HOME_STRIP", "FEED_SIDEBAR", "TOP_BAR"] as const;

export async function saveBannerAction(formData: FormData) {
  const admin = await guard("ADMIN");
  const idRaw = String(formData.get("id") ?? "");
  const id = idRaw ? idSchema(idRaw) : null;
  const ret = (detail: string): never => back("/admin/banners", { erro: "acao", detail, ...(id ? { editar: id } : {}) });

  const title = sanitizeText(String(formData.get("title") ?? ""), 100);
  if (title.length < 2) ret("Informe um título (aparece para leitores de tela e nos relatórios).");
  const placement = PLACEMENTS.find((p) => p === formData.get("placement"));
  if (!placement) ret("Escolha onde o banner aparece.");
  const link = normalizeBannerLink(String(formData.get("linkUrl") ?? ""));
  if (!link) ret("Link inválido: use um caminho do site (ex.: /ofertas?cupom=1) ou um endereço https://.");
  const startsAt = formData.get("startsAt") ? parseLocalDateTime(String(formData.get("startsAt"))) : null;
  const endsAt = formData.get("endsAt") ? parseLocalDateTime(String(formData.get("endsAt"))) : null;
  if (startsAt && endsAt && endsAt <= startsAt) ret("O fim do período precisa ser depois do início.");
  const sortOrder = Math.max(0, Math.min(999, Math.round(Number(formData.get("sortOrder") ?? 0)) || 0));

  const existing = id ? await prisma.banner.findUnique({ where: { id } }) : null;
  if (id && !existing) ret("Banner não encontrado.");
  let imagePath = existing?.imagePath ?? null;
  let imageMobilePath = existing?.imageMobilePath ?? null;
  try {
    const desk = formData.get("image");
    if (desk instanceof File && desk.size > 0) imagePath = await storeBannerImage(desk);
    const mob = formData.get("imageMobile");
    if (mob instanceof File && mob.size > 0) imageMobilePath = await storeBannerImage(mob);
    if (formData.get("removeMobile") === "on") imageMobilePath = null;
  } catch (e) {
    ret(e instanceof BannerImageError ? e.message : "Não foi possível salvar a imagem.");
  }
  if (!imagePath) ret("Envie a imagem do banner.");

  const data = {
    title,
    subtitle: sanitizeText(String(formData.get("subtitle") ?? ""), 160) || null,
    alt: sanitizeText(String(formData.get("alt") ?? ""), 160) || title,
    imagePath: imagePath!,
    imageMobilePath,
    linkUrl: link!,
    placement: placement!,
    active: formData.get("active") === "on",
    sponsored: formData.get("sponsored") === "on",
    sortOrder,
    startsAt,
    endsAt,
  };
  if (existing) await prisma.banner.update({ where: { id: existing.id }, data });
  else await prisma.banner.create({ data });
  await audit("STATUS_CHANGE", "INFO", `Banner ${existing ? "atualizado" : "criado"}: ${title} (${placement}).`, { context: { actor: admin.id } });
  revalidatePath("/", "layout");
  back("/admin/banners", { ok: "banner" });
}

export async function toggleBannerAction(formData: FormData) {
  await guard("ADMIN");
  const id = idSchema(formData.get("id"));
  const b = await prisma.banner.findUniqueOrThrow({ where: { id }, select: { active: true } });
  await prisma.banner.update({ where: { id }, data: { active: !b.active } });
  revalidatePath("/", "layout");
  back("/admin/banners", { ok: "banner" });
}

export async function deleteBannerAction(formData: FormData) {
  const admin = await guard("ADMIN");
  const id = idSchema(formData.get("id"));
  const b = await prisma.banner.delete({ where: { id } });
  await audit("STATUS_CHANGE", "INFO", `Banner excluído: ${b.title}.`, { context: { actor: admin.id } });
  revalidatePath("/", "layout");
  back("/admin/banners", { ok: "banner-excluido" });
}

// ---------------------------------------------------------------------------
// Central de Ofertas WhatsApp
// ---------------------------------------------------------------------------

const CAPTURE_STATUSES = ["PENDING", "IN_REVIEW", "ADDED", "DISCARDED", "DUPLICATE", "REVIEW"] as const;

function centralReturn(formData: FormData): string {
  const r = String(formData.get("returnTo") ?? "");
  return /^\/admin\/whatsapp(\/[a-z-]*)?(\?[\w=&%.:+-]*)?$/.test(r) ? r : "/admin/whatsapp";
}
function withMsg(path: string, params: Record<string, string>): never {
  const u = new URL(path, "http://x");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  redirect(`${u.pathname}${u.search}`);
}
function captureIds(formData: FormData): string[] {
  const ids = formData.getAll("ids").map(String).filter((v) => /^[a-z0-9]{10,40}$/.test(v));
  const one = formData.get("id");
  if (typeof one === "string" && /^[a-z0-9]{10,40}$/.test(one)) ids.push(one);
  return [...new Set(ids)].slice(0, 500);
}

export async function captureStatusAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const ret = centralReturn(formData);
  const status = String(formData.get("status") ?? formData.get("bulk") ?? "");
  const ids = captureIds(formData);
  if (!ids.length) withMsg(ret, { erro: "acao", detail: "Selecione ao menos uma captura." });
  const { setCaptureStatus, assignCaptures } = await import("@/services/whatsapp/capture");
  if (status === "assign_me") {
    const n = await assignCaptures(ids, admin.id, admin.id);
    withMsg(ret, { ok: "salvo", detail: `${n} captura(s) atribuída(s) a você.` });
  }
  if (!(CAPTURE_STATUSES as readonly string[]).includes(status)) withMsg(ret, { erro: "acao", detail: "Status inválido." });
  const dupOf = String(formData.get("duplicateOfId") ?? "");
  const n = await setCaptureStatus(ids, status as (typeof CAPTURE_STATUSES)[number], admin.id, status === "DUPLICATE" && /^[a-z0-9]{10,40}$/.test(dupOf) ? { duplicateOfId: dupOf } : {});
  withMsg(ret, { ok: "salvo", detail: `${n} captura(s) atualizada(s).` });
}

export async function captureEditAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const ret = centralReturn(formData);
  const id = idSchema(formData.get("id"));
  const { captureEditSchema, updateCapture } = await import("@/services/whatsapp/capture");
  const pick = (k: string) => (formData.has(k) ? String(formData.get(k) ?? "") : undefined);
  const parsed = captureEditSchema.safeParse({
    title: pick("title"),
    storeLabel: pick("storeLabel"),
    price: pick("price"),
    originalPrice: pick("originalPrice"),
    couponCode: pick("couponCode"),
    normalizedUrl: pick("normalizedUrl"),
    notes: pick("notes"),
  });
  if (!parsed.success) withMsg(ret, { erro: "acao", detail: "Revise os campos da captura." });
  try {
    await updateCapture(id, parsed.data, admin.id);
  } catch (e) {
    withMsg(ret, { erro: "acao", detail: (e as Error).message });
  }
  withMsg(ret, { ok: "salvo", detail: "Captura corrigida." });
}

export async function captureCreateDealAction(formData: FormData) {
  await guard("EDITOR");
  // Abre o cadastro manual já preenchido com o que a captura tem
  redirect(`/admin/ofertas/nova?captura=${idSchema(formData.get("id"))}`);
}

export async function captureReprocessAction(formData: FormData) {
  const admin = await guard("EDITOR");
  const ret = centralReturn(formData);
  const id = idSchema(formData.get("messageId"));
  const { reprocessGroupMessage } = await import("@/services/whatsapp/capture");
  const r = await reprocessGroupMessage(id, admin.id);
  withMsg(ret, { ok: "salvo", detail: `Mensagem reprocessada: ${r.outcome ?? "sem alteração"}.` });
}

export async function groupMonitorAction(formData: FormData) {
  const admin = await guard("ADMIN");
  const ids = captureIds(formData);
  const monitored = formData.get("monitored") === "1";
  let msg: Record<string, string>;
  try {
    if (ids.length === 0) throw new Error("Marque pelo menos um grupo na lista.");
    const { setGroupsMonitored } = await import("@/services/whatsapp/groups");
    const n = await setGroupsMonitored(ids, monitored, admin.id);
    msg = { ok: "salvo", detail: `${n} grupo(s) ${monitored ? "monitorado(s)" : "fora do monitoramento"}.` };
  } catch (err) {
    console.error("[whatsapp] Falha ao alterar o monitoramento dos grupos:", err);
    msg = { erro: "acao", detail: `Não foi possível alterar os grupos: ${(err as Error).message}`.slice(0, 400) };
  }
  withMsg("/admin/whatsapp/grupos", msg);
}

export async function groupSyncAction() {
  const admin = await guard("ADMIN");
  let msg: Record<string, string>;
  try {
    const { syncGroupsFromEvolution } = await import("@/services/whatsapp/groups");
    const r = await syncGroupsFromEvolution(admin.id);
    msg = r.ok ? { ok: "salvo", detail: r.message } : { erro: "acao", detail: r.message.slice(0, 600) };
  } catch (err) {
    // Mostra o motivo na própria página em vez da tela de erro genérica
    console.error("[whatsapp] Falha ao buscar grupos na Evolution:", err);
    msg = { erro: "acao", detail: `Falha ao buscar grupos: ${(err as Error).message}`.slice(0, 600) };
  }
  withMsg("/admin/whatsapp/grupos", msg);
}

export type AskState = import("@/services/whatsapp/assistant").AssistantAnswer | undefined;

export async function askCentralAction(_prev: AskState, formData: FormData): Promise<AskState> {
  const admin = await guard("EDITOR");
  const { askCentral } = await import("@/services/whatsapp/assistant");
  return askCentral(String(formData.get("question") ?? ""), admin.id);
}

// ---------------------------------------------------------------------------
// Lojas: logo enviado pelo painel
// ---------------------------------------------------------------------------

const STORE_SLUG = /^[a-z0-9-]{2,60}$/;

export async function saveStoreLogoAction(formData: FormData) {
  const admin = await guard("ADMIN");
  const slug = String(formData.get("slug") ?? "");
  if (!STORE_SLUG.test(slug)) back("/admin/lojas", { erro: "acao", detail: "Loja inválida." });
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) back(`/admin/lojas?editar=${slug}`, { erro: "acao", detail: "Escolha, arraste ou cole uma imagem antes de salvar." });
  let logoUrl: string;
  try {
    const { storeImageBytes } = await import("@/services/banners/banners");
    const { mediaUrl } = await import("@/services/images/image-store");
    logoUrl = mediaUrl(await storeImageBytes(new Uint8Array(await (file as File).arrayBuffer())));
  } catch (e) {
    back(`/admin/lojas?editar=${slug}`, { erro: "acao", detail: (e as Error).message || "Não foi possível salvar a imagem." });
  }
  const store = await prisma.store.update({ where: { slug }, data: { logoUrl } }).catch(() => null);
  if (!store) back("/admin/lojas", { erro: "acao", detail: "Loja não encontrada." });
  await audit("MARKETPLACE", "INFO", `Logo da loja ${store.name} atualizado.`, { context: { actor: admin.id } });
  revalidatePath("/", "layout");
  back("/admin/lojas", { ok: "logo" });
}

export async function removeStoreLogoAction(formData: FormData) {
  const admin = await guard("ADMIN");
  const slug = String(formData.get("slug") ?? "");
  if (!STORE_SLUG.test(slug)) back("/admin/lojas", { erro: "acao", detail: "Loja inválida." });
  const store = await prisma.store.update({ where: { slug }, data: { logoUrl: null } }).catch(() => null);
  if (store) await audit("MARKETPLACE", "INFO", `Logo da loja ${store.name} removido.`, { context: { actor: admin.id } });
  revalidatePath("/", "layout");
  back("/admin/lojas", { ok: "logoRemovido" });
}
