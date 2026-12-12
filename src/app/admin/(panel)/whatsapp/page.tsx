import Link from "next/link";
import type { CaptureStatus } from "@prisma/client";
import { ExternalLink, ImageOff, Layers, Ticket } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { CAPTURE_STATUS_LABEL, captureFacets, listCaptures, type CaptureFilters } from "@/services/whatsapp/capture";
import { Flash, PageHeader } from "@/components/admin/ui";
import { CentralTabs } from "@/components/admin/central-tabs";
import { CopyButton } from "@/components/admin/central-client";
import { SelectAll } from "@/components/admin/select-all";
import { SubmitButton } from "@/components/ui/submit-button";
import { EmptyState } from "@/components/ui/primitives";
import { formatBRL } from "@/lib/utils/money";
import { cn, formatDateTime } from "@/lib/utils/format";
import { captureCreateDealAction, captureEditAction, captureReprocessAction, captureStatusAction } from "../actions";

export const metadata = { title: "Central de Ofertas WhatsApp" };
export const dynamic = "force-dynamic";

type SP = Record<string, string | undefined>;
type Props = { searchParams: Promise<SP> };

const STATUS_STYLE: Record<CaptureStatus, string> = {
  PENDING: "bg-brand-50 text-brand-800",
  IN_REVIEW: "bg-accent-100 text-[#7a5600]",
  ADDED: "bg-good-soft text-good",
  DISCARDED: "bg-slate-100 text-ink-soft",
  DUPLICATE: "bg-slate-100 text-ink-soft line-through decoration-1",
  REVIEW: "bg-warn-soft text-warn",
};
const VALIDITY_LABEL = { VALID: "Válida", DOUBTFUL: "Duvidosa", INCOMPLETE: "Incompleta", EXPIRED: "Expirada" } as const;
const VALIDITY_STYLE = { VALID: "text-good", DOUBTFUL: "text-warn", INCOMPLETE: "text-muted", EXPIRED: "text-bad" } as const;
// "Pendente" não é mais usado: tudo o que chega entra em Revisar
const STATUSES: CaptureStatus[] = ["REVIEW", "IN_REVIEW", "ADDED", "DISCARDED", "DUPLICATE"];

function parseFilters(sp: SP): CaptureFilters {
  const st = sp.status as CaptureStatus | "all" | undefined;
  const date = (v?: string, end = false) => {
    if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
    const d = new Date(`${v}T${end ? "23:59:59" : "00:00:00"}-03:00`);
    return Number.isNaN(d.getTime()) ? undefined : d;
  };
  return {
    status: st && (st === "all" || STATUSES.includes(st as CaptureStatus)) ? st : undefined,
    store: sp.loja?.slice(0, 60) || undefined,
    groupId: sp.grupo && /^[a-z0-9]{10,40}$/.test(sp.grupo) ? sp.grupo : undefined,
    from: date(sp.de),
    to: date(sp.ate, true),
    q: sp.q?.trim().slice(0, 100) || undefined,
    coupon: sp.cupom === "1",
    discount: sp.desconto === "1",
    lowConfidence: sp.baixa === "1",
    duplicates: sp.duplicadas === "1",
    page: Math.max(1, Number(sp.pagina) || 1),
  };
}

function qs(sp: SP, over: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...over })) if (v && !["ok", "erro", "detail"].includes(k)) p.set(k, v);
  const s = p.toString();
  return s ? `/admin/whatsapp?${s}` : "/admin/whatsapp";
}

export default async function CentralPage({ searchParams }: Props) {
  const admin = await requireAdmin("EDITOR");
  const sp = await searchParams;
  const f = parseFilters(sp);
  const [data, facets] = await Promise.all([listCaptures(f), captureFacets()]);
  const returnTo = qs(sp, {});
  const quick: Array<{ label: string; over: Record<string, string | undefined> }> = [
    { label: "Revisar", over: { status: "REVIEW", pagina: undefined } },
    { label: "Em análise", over: { status: "IN_REVIEW", pagina: undefined } },
    { label: "Adicionadas", over: { status: "ADDED", pagina: undefined } },
    { label: "Descartadas", over: { status: "DISCARDED", pagina: undefined } },
    { label: "Duplicadas", over: { status: undefined, duplicadas: "1", pagina: undefined } },
    { label: "Com cupom ou senha", over: { cupom: "1", pagina: undefined } },
    { label: "Baixa confiança", over: { baixa: "1", pagina: undefined } },
  ];

  return (
    <>
      <PageHeader
        title="Central de Ofertas WhatsApp"
        description="Ofertas lidas dos grupos monitorados. A IA ajuda a ler cada mensagem, mas preço, cupom, loja e link só entram quando aparecem na própria mensagem."
      />
      <CentralTabs active="/admin/whatsapp" />
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />

      {/* Filtros */}
      <form method="get" className="mb-3 grid gap-2 rounded-2xl border border-line bg-white p-4 md:grid-cols-[2fr_1fr_1fr_1fr_auto_auto_auto]">
        <input name="q" defaultValue={f.q} placeholder="Buscar produto, loja, link, cupom ou grupo" className="field" aria-label="Buscar" />
        <select name="status" defaultValue={f.status ?? ""} className="field" aria-label="Status">
          <option value="">Todos os status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{CAPTURE_STATUS_LABEL[s]}</option>)}
        </select>
        <select name="loja" defaultValue={f.store ?? ""} className="field" aria-label="Loja">
          <option value="">Todas as lojas</option>
          {facets.stores.map((s) => <option key={s.label} value={s.label}>{s.label} ({s.count})</option>)}
          <option value="__none">Loja não identificada</option>
        </select>
        <select name="grupo" defaultValue={f.groupId ?? ""} className="field" aria-label="Grupo">
          <option value="">Todos os grupos</option>
          {facets.groups.map((g) => <option key={g.id} value={g.id}>{g.name ?? g.jid}</option>)}
        </select>
        <input type="date" name="de" defaultValue={sp.de} className="field" aria-label="Recebidas a partir de" />
        <input type="date" name="ate" defaultValue={sp.ate} className="field" aria-label="Recebidas até" />
        <button className="h-10 rounded-lg bg-brand-900 px-4 text-sm font-semibold text-white hover:bg-brand-800">Filtrar</button>
      </form>
      <div className="mb-5 flex flex-wrap gap-1.5">
        {quick.map((q) => (
          <Link key={q.label} href={qs(sp, q.over)} className="rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-ink-soft hover:border-brand-200 hover:text-brand-800">
            {q.label}
          </Link>
        ))}
        <Link href="/admin/whatsapp" className="rounded-full px-3 py-1 text-xs font-semibold text-muted hover:text-ink">Limpar filtros</Link>
      </div>

      {/* Ações em lote (os checkboxes da lista usam form="bulk") */}
      <form id="bulk" action={captureStatusAction} className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white/95 px-3 py-2 backdrop-blur">
        <input type="hidden" name="returnTo" value={returnTo} />
        <SelectAll formId="central-list" />
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        <span className="text-xs text-muted">Selecionadas:</span>
        {(["IN_REVIEW", "ADDED", "DISCARDED", "DUPLICATE", "REVIEW"] as CaptureStatus[]).map((s) => (
          <SubmitButton key={s} name="bulk" value={s} variant="secondary" size="sm">{CAPTURE_STATUS_LABEL[s]}</SubmitButton>
        ))}
        <SubmitButton name="bulk" value="assign_me" variant="ghost" size="sm">Atribuir a mim</SubmitButton>
        <span className="ml-auto text-xs text-muted tabular">{data.total} captura(s)</span>
      </form>

      {data.rows.length === 0 ? (
        <EmptyState title="Nenhuma captura com esses filtros">
          As ofertas aparecem aqui quando os grupos monitorados enviam mensagens. Escolha os grupos em <Link href="/admin/whatsapp/grupos" className="font-semibold text-brand-700 underline">Grupos monitorados</Link>.
        </EmptyState>
      ) : (
        <ul id="central-list" className="divide-y divide-line-soft overflow-hidden rounded-2xl border border-line bg-white">
          {data.rows.map((c) => {
            const link = c.normalizedUrl ?? c.resolvedUrl ?? c.originalUrl;
            const groups = [...new Map(c.sources.map((s) => [s.groupId ?? s.groupJid, s.group?.name ?? s.groupJid])).values()];
            const reasons = Array.isArray(c.reasons) ? (c.reasons as unknown[]).filter((r): r is string => typeof r === "string") : [];
            const features = Array.isArray(c.features) ? (c.features as unknown[]).filter((r): r is string => typeof r === "string") : [];
            return (
              <li key={c.id} className="flex gap-3 px-3 py-3 sm:px-4">
                <input type="checkbox" name="ids" value={c.id} form="bulk" className="mt-5 size-4 shrink-0 accent-brand-500" aria-label={`Selecionar ${c.title ?? "captura"}`} />
                <details className="group min-w-0 flex-1">
                  <summary className="grid cursor-pointer list-none grid-cols-[3.5rem_1fr] gap-3 md:grid-cols-[3.5rem_minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)_7.5rem] md:items-center [&::-webkit-details-marker]:hidden">
                    <span className="grid size-14 place-items-center overflow-hidden rounded-lg border border-line-soft bg-paper">
                      {c.imageUrl ? <img src={c.imageUrl} alt="" className="size-full object-cover" loading="lazy" /> : <ImageOff className="size-5 text-muted" aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-semibold text-ink group-open:text-brand-800">{c.title ?? "Produto não identificado"}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                        <span className={c.storeLabel ? "font-semibold text-ink-soft" : "italic"}>{c.storeLabel ?? "Loja não identificada"}</span>
                        {c.category && (
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 font-semibold text-brand-800">
                            {c.category.name}
                            {c.subcategory ? ` › ${c.subcategory.name}` : ""}
                          </span>
                        )}
                        <span>{formatDateTime(c.lastSeenAt)}</span>
                        {c.sourcesCount > 1 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-1.5 font-semibold text-brand-800" title="Mesma oferta em outras mensagens/grupos">
                            <Layers className="size-3" aria-hidden /> {c.sourcesCount}×
                          </span>
                        )}
                        {c.couponCode && (
                          <span className="inline-flex items-center gap-1 font-semibold text-[#7a5600]"><Ticket className="size-3" aria-hidden /> {c.couponCode}</span>
                        )}
                      </span>
                    </span>
                    <span className="col-start-2 md:col-start-auto">
                      <span className="tabular block text-sm font-bold text-brand-900">{c.price ? formatBRL(c.price.toString()) : "Sem preço"}</span>
                      {c.originalPrice && <span className="tabular text-xs text-muted line-through">{formatBRL(c.originalPrice.toString())}</span>}
                      {c.discountPct ? <span className="ml-1 text-xs font-semibold text-good">-{c.discountPct}%</span> : null}
                    </span>
                    <span className="col-start-2 truncate text-xs text-ink-soft md:col-start-auto" title={groups.join(", ")}>
                      {groups[0] ?? "—"}
                      {groups.length > 1 && <span className="text-muted"> +{groups.length - 1}</span>}
                    </span>
                    <span className="col-start-2 flex flex-wrap items-center gap-1.5 md:col-start-auto md:flex-col md:items-end">
                      <span className={cn("rounded-full px-2 py-0.5 text-[0.7rem] font-bold", STATUS_STYLE[c.status])}>{CAPTURE_STATUS_LABEL[c.status]}</span>
                      <span className="text-[0.7rem] text-muted">
                        <span className={VALIDITY_STYLE[c.validity]}>{VALIDITY_LABEL[c.validity]}</span> · IA {c.aiUsed ? `${c.confidence}%` : `regras ${c.confidence}%`}
                      </span>
                    </span>
                  </summary>

                  {/* Detalhes (sem sair da lista) */}
                  <div className="mt-4 grid gap-5 rounded-xl bg-paper p-4 lg:grid-cols-[1.2fr_1fr]">
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        {!c.dealId && (
                          <form action={captureCreateDealAction}>
                            <input type="hidden" name="id" value={c.id} />
                            <input type="hidden" name="returnTo" value={returnTo} />
                            <SubmitButton size="sm" pendingText="Abrindo...">Cadastrar oferta</SubmitButton>
                          </form>
                        )}
                        {(["IN_REVIEW", "DISCARDED", "DUPLICATE", "REVIEW"] as CaptureStatus[]).map((s) => (
                          <form key={s} action={captureStatusAction}>
                            <input type="hidden" name="id" value={c.id} />
                            <input type="hidden" name="status" value={s} />
                            <input type="hidden" name="returnTo" value={returnTo} />
                            {s === "DUPLICATE" && c.duplicateOfId && <input type="hidden" name="duplicateOfId" value={c.duplicateOfId} />}
                            <SubmitButton size="sm" variant={s === "DISCARDED" ? "danger" : "secondary"}>{s === "IN_REVIEW" ? "Analisar (assumir)" : CAPTURE_STATUS_LABEL[s]}</SubmitButton>
                          </form>
                        ))}
                        {c.dealId && (
                          <Link href={`/admin/ofertas/${c.dealId}`} className="inline-flex h-8 items-center rounded-lg border border-good/30 bg-good-soft px-2.5 text-xs font-semibold text-good">Abrir oferta vinculada</Link>
                        )}
                        {!c.dealId && c.existingDealId && (
                          <Link href={`/admin/ofertas/${c.existingDealId}`} className="inline-flex h-8 items-center rounded-lg border border-warn/30 bg-warn-soft px-2.5 text-xs font-semibold text-warn">Já existe no BaixaMais</Link>
                        )}
                      </div>

                      {link && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <a href={link} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 font-semibold text-ink-soft hover:border-brand-200 hover:text-brand-700">
                            <ExternalLink className="size-3.5" aria-hidden /> Abrir link
                          </a>
                          <CopyButton text={link} />
                          <span className="min-w-0 truncate text-muted" title={link}>{link}</span>
                        </div>
                      )}

                      <form action={captureEditAction} className="grid gap-3 sm:grid-cols-2">
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="returnTo" value={returnTo} />
                        <label className="text-xs font-semibold sm:col-span-2">Título<input name="title" defaultValue={c.title ?? ""} maxLength={160} className="field mt-1" /></label>
                        <label className="text-xs font-semibold">Loja<input name="storeLabel" defaultValue={c.storeLabel ?? ""} maxLength={60} placeholder="Loja não identificada" className="field mt-1" /></label>
                        <label className="text-xs font-semibold">Cupom<input name="couponCode" defaultValue={c.couponCode ?? ""} maxLength={40} className="field mt-1 font-mono uppercase" /></label>
                        <label className="text-xs font-semibold">Preço (R$)<input name="price" inputMode="decimal" defaultValue={c.price ? Number(c.price).toFixed(2).replace(".", ",") : ""} className="field mt-1 tabular" /></label>
                        <label className="text-xs font-semibold">Preço anterior (R$)<input name="originalPrice" inputMode="decimal" defaultValue={c.originalPrice ? Number(c.originalPrice).toFixed(2).replace(".", ",") : ""} className="field mt-1 tabular" /></label>
                        <label className="text-xs font-semibold sm:col-span-2">Link do produto<input name="normalizedUrl" type="url" defaultValue={link ?? ""} className="field mt-1" /></label>
                        <label className="text-xs font-semibold sm:col-span-2">Observações da equipe<textarea name="notes" defaultValue={c.notes ?? ""} rows={2} maxLength={2000} className="field mt-1" /></label>
                        <div className="sm:col-span-2"><SubmitButton size="sm" variant="secondary">Salvar correções</SubmitButton></div>
                      </form>
                    </div>

                    <div className="space-y-4 text-sm">
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                        {c.brand && (<><dt className="text-muted">Marca</dt><dd>{c.brand}</dd></>)}
                        {c.model && (<><dt className="text-muted">Modelo</dt><dd>{c.model}</dd></>)}
                        {c.variants && (<><dt className="text-muted">Variações</dt><dd>{c.variants}</dd></>)}
                        {c.shippingInfo && (<><dt className="text-muted">Entrega</dt><dd>{c.shippingInfo}</dd></>)}
                        <dt className="text-muted">Responsável</dt><dd>{c.assignedTo?.name ?? "—"}{c.assignedTo?.id === admin.id ? " (você)" : ""}</dd>
                        <dt className="text-muted">Processada</dt><dd>{c.processedAt ? formatDateTime(c.processedAt) : "—"}</dd>
                        {c.duplicateOfId && (<><dt className="text-muted">Duplicidade</dt><dd>Parecida com outra captura</dd></>)}
                      </dl>
                      {features.length > 0 && (
                        <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-soft">{features.map((x) => <li key={x}>{x}</li>)}</ul>
                      )}
                      {reasons.length > 0 && (
                        <div className="rounded-lg border border-line bg-white p-3 text-xs text-ink-soft">
                          <p className="mb-1 font-semibold text-ink">Observações da análise</p>
                          <ul className="space-y-0.5">{reasons.map((r) => <li key={r}>• {r}</li>)}</ul>
                        </div>
                      )}
                      <div>
                        <p className="mb-1.5 text-xs font-semibold">Mensagens originais ({c.sourcesCount})</p>
                        <ul className="space-y-2">
                          {c.sources.map((s) => (
                            <li key={s.id} className="rounded-lg border border-line bg-white p-3 text-xs">
                              <p className="mb-1 flex flex-wrap justify-between gap-2 text-muted">
                                <span className="font-semibold text-ink-soft">{s.group?.name ?? s.groupJid}</span>
                                <span>{s.senderName ? `${s.senderName} · ` : ""}{formatDateTime(s.receivedAt)}</span>
                              </p>
                              <p className="whitespace-pre-line break-words text-ink">{s.text}</p>
                              {s.inboundMessageId && (
                                <form action={captureReprocessAction} className="mt-2">
                                  <input type="hidden" name="messageId" value={s.inboundMessageId} />
                                  <input type="hidden" name="returnTo" value={returnTo} />
                                  <SubmitButton size="sm" variant="ghost">Reprocessar mensagem</SubmitButton>
                                </form>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      {data.pages > 1 && (
        <nav aria-label="Páginas" className="mt-4 flex items-center justify-center gap-2 text-sm">
          {data.page > 1 && <Link href={qs(sp, { pagina: String(data.page - 1) })} className="rounded-lg border border-line bg-white px-3 py-1.5 font-semibold">Anterior</Link>}
          <span className="tabular text-muted">Página {data.page} de {data.pages}</span>
          {data.page < data.pages && <Link href={qs(sp, { pagina: String(data.page + 1) })} className="rounded-lg border border-line bg-white px-3 py-1.5 font-semibold">Próxima</Link>}
        </nav>
      )}
    </>
  );
}
