import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Sparkles, RefreshCw } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { PageHeader, Panel, StatusBadge, AvailabilityBadge, Flash } from "@/components/admin/ui";
import { DealForm } from "@/components/admin/deal-form";
import { Notice, Badge } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { PriceHistoryChart, PriceMeter } from "@/components/products/price-history";
import { analyzePriceHistory } from "@/services/ai/price-analyzer";
import { validateForPublish } from "@/services/ai/deal-validator";
import { affiliateCheck } from "@/services/products/deals";
import { OFFER_STATE_LABEL, offerState, type QualityFactor } from "@/services/curation/rules";
import { readMeta } from "@/services/curation/curate";
import { toLocalInput } from "@/lib/validation/schemas";
import { formatDateTime, formatNumber, formatPercent } from "@/lib/utils/format";
import { formatBRL } from "@/lib/utils/money";
import { ctr } from "@/services/analytics/reports";
import { aiStatus } from "@/services/ai/ai-runtime";
import { latestAnalysis } from "@/services/ai/product-analyzer";
import { displayUrl } from "@/services/images/image-store";
import { AVAILABILITY_LABEL } from "@/services/monitoring/monitor";
import {
  confirmPriceAction,
  dealStatusAction,
  deleteDealAction,
  prepareEditorialAction,
  curateDealAction,
  reactivateDealAction,
  setCurationAction,
  suspendDealAction,
} from "../../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; erro?: string; detail?: string }> };

export const metadata = { title: "Editar oferta" };

export default async function EditDealPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const deal = await prisma.deal.findUnique({
    where: { id },
    include: {
      product: {
        include: {
          images: { orderBy: { position: "asc" } },
          category: { select: { name: true } },
          subcategory: { select: { name: true } },
        },
      },
      store: true,
      tags: { include: { tag: true } },
      statusHistory: { orderBy: { createdAt: "desc" }, take: 15 },
      affiliateLinks: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  if (!deal) notFound();
  const [allCategories, history, ai, analysis, logs] = await Promise.all([
    prisma.category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, parentId: true } }),
    prisma.priceHistory.findMany({ where: { productId: deal.productId }, orderBy: { recordedAt: "asc" }, take: 500 }),
    aiStatus().catch(() => null),
    latestAnalysis(deal.id),
    prisma.auditLog.findMany({ where: { dealId: deal.id }, orderBy: { createdAt: "desc" }, take: 12 }),
  ]);
  const categories = allCategories.filter((c) => !c.parentId);
  const subcategories = allCategories
    .filter((c) => c.parentId)
    .map((c) => ({ id: c.id, name: c.name, parentId: c.parentId, parentName: categories.find((p) => p.id === c.parentId)?.name ?? "" }));
  const recentHistory = [...history].reverse().slice(0, 30);
  const affiliate = deal.affiliateLink ? affiliateCheck(deal.product.platform, deal.affiliateLink) : null;
  const reviews = await prisma.curationReview.findMany({ where: { dealId: deal.id }, orderBy: { createdAt: "desc" }, take: 5 });
  const curState = offerState(deal);
  const lastReview = reviews[0];
  const check = validateForPublish({
    title: deal.title,
    promotionalPrice: deal.promotionalPrice.toString(),
    originalPrice: deal.originalPrice?.toString() ?? null,
    affiliateLink: deal.affiliateLink,
    affiliateLinkValid: Boolean(affiliate?.valid),
    originalLink: deal.originalLink,
    // Ao publicar, a equipe confirma que o produto está à venda
    availability: "ACTIVE",
    priceConfirmedAt: deal.priceConfirmedAt,
    isDemo: deal.isDemo,
  });
  const points = history.map((h) => ({ price: h.price.toString(), recordedAt: h.recordedAt, promotional: h.promotionalPrice !== null }));
  const stats = analyzePriceHistory(points.map((p) => ({ ...p, isPromotional: p.promotional })), deal.promotionalPrice.toString());
  const highlights = Array.isArray(deal.highlights) ? (deal.highlights as unknown[]).filter((h): h is string => typeof h === "string") : [];
  const isLiveStatus = deal.status === "PUBLISHED" || deal.status === "SCHEDULED";

  const actionBtn = (action: string, label: string, variant: "primary" | "secondary" | "danger" = "secondary") => (
    <form action={dealStatusAction}>
      <input type="hidden" name="id" value={deal.id} />
      <input type="hidden" name="action" value={action} />
      <SubmitButton variant={variant} size="sm">{label}</SubmitButton>
    </form>
  );

  return (
    <>
      <Flash ok={sp.ok} erro={sp.erro} detail={sp.detail} />
      <PageHeader
        title={deal.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status={deal.status} /> <AvailabilityBadge value={deal.availability} />
            {deal.isDemo && <Badge tone="flame">Demonstração</Badge>}
            {deal.aiGenerated && <Badge tone="info">Texto com IA</Badge>}
            <span>ID {deal.product.externalProductId}</span>
          </span>
        }
        actions={
          (deal.status === "PUBLISHED" || deal.status === "PAUSED") && deal.publishedAt ? (
            <Link href={`/ofertas/${deal.slug}`} target="_blank" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700">
              Ver no site <ExternalLink className="size-4" />
            </Link>
          ) : undefined
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {!check.ok && (
            <Notice tone="warn" title="Para publicar, resolva:">
              <ul className="list-disc pl-5">{check.errors.map((e) => <li key={e}>{e}</li>)}</ul>
            </Notice>
          )}
          {affiliate?.warning && <Notice tone="warn">{affiliate.warning}</Notice>}
          <Panel title="Dados da oferta">
            <DealForm
              categories={categories}
              subcategories={subcategories}
              defaults={{
                id: deal.id,
                title: deal.title,
                description: deal.description ?? "",
                summary: deal.summary ?? "",
                highlights: highlights.join("\n"),
                tags: deal.tags.map((t) => t.tag.name).join(", "),
                promotionalPrice: deal.promotionalPrice.toString().replace(".", ","),
                originalPrice: deal.originalPrice?.toString().replace(".", ",") ?? "",
                affiliateLink: deal.affiliateLink ?? "",
                originalLink: deal.originalLink,
                // cópias locais (/media/...) não aparecem aqui; o campo serve para trocar por outra URL
                imageUrl: deal.product.imageUrl?.startsWith("http") ? deal.product.imageUrl : "",
                currentImage: deal.product.imageUrl,
                categoryId: deal.product.categoryId ?? "",
                subcategoryId: deal.product.subcategoryId ?? "",
                featured: deal.featured,
                couponCode: deal.couponCode ?? "",
                couponDescription: deal.couponDescription ?? "",
                expiresAt: toLocalInput(deal.expiresAt),
                publishedAt: deal.status === "SCHEDULED" ? toLocalInput(deal.publishedAt) : undefined,
              }}
            />
          </Panel>
          <Panel title="Imagens" description={`${deal.product.images.length} na galeria. A primeira é a imagem de destaque.`}>
            {deal.product.images.length === 0 ? (
              <p className="text-sm text-muted">Sem galeria. Envie a imagem da oferta no formulário acima.</p>
            ) : (
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                {deal.product.images.map((img) => (
                  <li key={img.id} className={`relative overflow-hidden rounded-lg border bg-white p-1 ${img.isPrimary ? "border-brand-500" : "border-line"}`}>
                    <img src={displayUrl(img)} alt="" className="aspect-square w-full object-contain" referrerPolicy="no-referrer" loading="lazy" />
                    <span className="mt-1 block text-center text-[0.7rem] text-muted">
                      {img.isPrimary ? "Destaque" : `#${img.position + 1}`} · {img.status === "OK" ? "salva" : img.status === "FAILED" ? "remota (falhou)" : "remota"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title="Análise da IA"
            description={analysis ? `Modelo ${analysis.model} em ${formatDateTime(analysis.createdAt)}. Revise e edite os campos acima antes de publicar.` : "Ainda não analisado."}
          >
            {analysis ? (
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Categoria</dt><dd className="font-semibold">{deal.product.category?.name ?? "—"}{deal.product.subcategory ? ` › ${deal.product.subcategory.name}` : ""}</dd></div>
                <div><dt className="text-muted">Tipo de produto</dt><dd className="font-semibold">{analysis.analysis.productType ?? "—"}</dd></div>
                <div><dt className="text-muted">Classificação</dt><dd>{analysis.analysis.classification} · confiança {analysis.analysis.confidence}</dd></div>
                <div><dt className="text-muted">Tags</dt><dd className="flex flex-wrap gap-1">{deal.tags.map((t) => <Badge key={t.tagId}>{t.tag.name}</Badge>)}</dd></div>
                <div className="sm:col-span-2"><dt className="text-muted">Palavras-chave</dt><dd>{analysis.analysis.keywords.join(", ") || "—"}</dd></div>
                {analysis.analysis.features.length > 0 && (
                  <div className="sm:col-span-2"><dt className="text-muted">Características</dt><dd><ul className="list-disc pl-5">{analysis.analysis.features.map((f) => <li key={f}>{f}</li>)}</ul></dd></div>
                )}
                {analysis.analysis.filterSuggestions.length > 0 && (
                  <div className="sm:col-span-2"><dt className="text-muted">Sugestões de filtros</dt><dd className="flex flex-wrap gap-1">{analysis.analysis.filterSuggestions.map((f) => <Badge key={`${f.name}-${f.value}`} tone="info">{f.name}: {f.value}</Badge>)}</dd></div>
                )}
                {analysis.analysis.inconsistencies.length > 0 && (
                  <div className="sm:col-span-2"><Notice tone="warn" title="Inconsistências nos dados"><ul className="list-disc pl-5">{analysis.analysis.inconsistencies.map((i) => <li key={i}>{i}</li>)}</ul></Notice></div>
                )}
                {(analysis.analysis.warnings.length > 0 || analysis.analysis.removedClaims.length > 0) && (
                  <div className="sm:col-span-2 text-xs text-muted">
                    {analysis.analysis.warnings.join(" ")} {analysis.analysis.removedClaims.length > 0 && `Removido do texto da IA: ${analysis.analysis.removedClaims.join(", ")}.`}
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-sm text-muted">{ai?.enabled && ai.configured ? "Use “Escrever textos com IA”." : "Configure OPENAI_API_KEY e OPENAI_MODEL no .env para ativar a análise."}</p>
            )}
          </Panel>

          <Panel title="Histórico de preço" description="Cada mudança de preço que você salva entra aqui.">
            <div className="space-y-4">
              <PriceMeter stats={stats} />
              <PriceHistoryChart points={points} />
              <dl className="tabular grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                <div><dt className="text-muted">Atual</dt><dd className="font-semibold">{formatBRL(stats.current)}</dd></div>
                <div><dt className="text-muted">Menor</dt><dd className="font-semibold">{formatBRL(stats.min)}</dd></div>
                <div><dt className="text-muted">Maior</dt><dd className="font-semibold">{formatBRL(stats.max)}</dd></div>
                <div><dt className="text-muted">Média</dt><dd className="font-semibold">{formatBRL(stats.average)}</dd></div>
                <div><dt className="text-muted">Variação</dt><dd className="font-semibold">{formatPercent(stats.changeFromPreviousPercent, 1)}</dd></div>
                <div><dt className="text-muted">Atualizado</dt><dd className="font-semibold">{formatDateTime(stats.lastUpdatedAt)}</dd></div>
              </dl>
              {stats.anomaly.suspected && <Notice tone="warn">{stats.anomaly.reason}</Notice>}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr><th className="pb-2 font-medium">Data</th><th className="pb-2 text-right font-medium">Preço</th><th className="pb-2 text-right font-medium">Anterior</th><th className="pb-2 font-medium">Disponibilidade</th><th className="pb-2 font-medium">Fonte</th><th className="pb-2 font-medium">Leitura</th></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {recentHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="py-1.5">{formatDateTime(h.recordedAt)}</td>
                        <td className="tabular py-1.5 text-right font-semibold">{formatBRL(h.price.toString())}</td>
                        <td className="tabular py-1.5 text-right text-muted">{h.regularPrice ? formatBRL(h.regularPrice.toString()) : "—"}</td>
                        <td className="py-1.5">{h.availability ? AVAILABILITY_LABEL[h.availability] : "—"}</td>
                        <td className="py-1.5">{{ IMPORT: "Automática", MONITOR: "Automática", RADAR: "Automática", MANUAL: "Manual" }[h.source]}</td>
                        <td className="py-1.5">{h.checkStatus === "OK" ? "confirmada" : h.checkStatus === "APPROXIMATE" ? "aproximada" : "manual"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Curadoria" actions={<Badge tone={curState === "active" ? "good" : curState === "pending_review" ? "warn" : curState === "rejected" || curState === "suspended" || curState === "invalid" ? "bad" : "neutral"}>{OFFER_STATE_LABEL[curState]}</Badge>}>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Decisão</dt><dd className="font-semibold">{deal.curationStatus}{deal.curationScore !== null ? ` · ${deal.curationScore}/100` : ""}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Origem</dt><dd>{deal.origin ?? "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Desconto exibido</dt><dd>{deal.showDiscount ? "Sim" : "Não (sem comprovação)"}</dd></div>
              {deal.originalLinkAllowed && <div className="flex justify-between gap-3"><dt className="text-muted">Link de compra</dt><dd>Original da loja</dd></div>}
            </dl>
            {(deal.suspendedReason || readMeta(deal.curationReasons).reasons.length > 0) && (
              <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs text-ink-soft">{deal.suspendedReason ?? readMeta(deal.curationReasons).reasons.join(" ")}</p>
            )}
            {lastReview && Array.isArray(lastReview.factors) && lastReview.factors.length > 0 && (
              <details className="mt-3 text-xs">
                <summary className="cursor-pointer font-semibold">Fatores da pontuação</summary>
                <ul className="mt-2 space-y-1">
                  {(lastReview.factors as unknown as QualityFactor[]).map((f) => (
                    <li key={f.key} className="flex justify-between gap-2"><span className="text-ink-soft" title={f.detail}>{f.label}</span><span className="tabular">{Math.round(f.value * 100)}% × {f.weight}</span></li>
                  ))}
                </ul>
                {lastReview.aiSummary && <p className="mt-2 text-ink-soft">IA ({lastReview.aiVerdict}): {lastReview.aiSummary}</p>}
              </details>
            )}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
              <form action={curateDealAction}><input type="hidden" name="dealId" value={deal.id} /><input type="hidden" name="ai" value="1" /><SubmitButton size="sm" variant="secondary" pendingText="Analisando...">Analisar com IA</SubmitButton></form>
              {deal.curationStatus !== "APPROVED" && <form action={setCurationAction}><input type="hidden" name="dealId" value={deal.id} /><input type="hidden" name="decision" value="APPROVED" /><SubmitButton size="sm" pendingText="...">Aprovar</SubmitButton></form>}
              {deal.curationStatus !== "REJECTED" && <form action={setCurationAction}><input type="hidden" name="dealId" value={deal.id} /><input type="hidden" name="decision" value="REJECTED" /><SubmitButton size="sm" variant="ghost" pendingText="...">Recusar</SubmitButton></form>}
              {deal.curationStatus === "SUSPENDED" ? (
                <form action={reactivateDealAction}><input type="hidden" name="dealId" value={deal.id} /><SubmitButton size="sm" pendingText="Reativando...">Reativar</SubmitButton></form>
              ) : (
                <form action={suspendDealAction} className="flex w-full gap-2"><input type="hidden" name="dealId" value={deal.id} /><label className="sr-only" htmlFor="susp-reason">Motivo</label><input id="susp-reason" name="reason" maxLength={300} placeholder="Motivo da suspensão" className="field h-9 flex-1 text-sm" /><SubmitButton size="sm" variant="danger" pendingText="...">Suspender</SubmitButton></form>
              )}
            </div>
          </Panel>

          <Panel title="Publicação">
            <div className="flex flex-wrap gap-2">
              {deal.status !== "PUBLISHED" && actionBtn(deal.status === "PAUSED" ? "resume" : "publish", deal.status === "PAUSED" ? "Retomar" : "Publicar agora", "primary")}
              {deal.status === "PUBLISHED" && deal.availability !== "ACTIVE" && deal.availability !== "PRICE_CHANGED" && actionBtn("publish", "Colocar de volta no ar", "primary")}
              {isLiveStatus && actionBtn("pause", "Pausar")}
              {deal.status !== "UNPUBLISHED" && deal.status !== "DRAFT" && actionBtn("unpublish", "Despublicar")}
              {actionBtn(deal.featured ? "unfeature" : "feature", deal.featured ? "Tirar destaque" : "Destacar")}
            </div>
            {deal.status !== "PUBLISHED" && (
              <form action={dealStatusAction} className="mt-4 space-y-2 border-t border-line pt-4">
                <input type="hidden" name="id" value={deal.id} />
                <input type="hidden" name="action" value="schedule" />
                <label htmlFor="scheduleAt" className="block text-sm font-semibold">Agendar publicação</label>
                <div className="flex gap-2">
                  <input id="scheduleAt" name="scheduleAt" type="datetime-local" required className="field h-9" />
                  <SubmitButton size="sm" variant="secondary">Agendar</SubmitButton>
                </div>
                <p className="text-xs text-muted">Horário de Brasília.</p>
              </form>
            )}
            {check.warnings.length > 0 && (
              <ul className="mt-4 space-y-1 text-xs text-warn">{check.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            )}
          </Panel>

          <Panel title="Conferência de preço">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3"><dt className="text-muted">Situação</dt><dd><AvailabilityBadge value={deal.availability} /></dd></div>
              <div className="flex justify-between gap-3"><dt className="text-muted">Preço conferido em</dt><dd>{formatDateTime(deal.priceConfirmedAt)}</dd></div>
              {deal.endedAt && (
                <div className="rounded-lg bg-bad-soft px-3 py-2 text-[#7f1d1d]">
                  Encerrada em {formatDateTime(deal.endedAt)}: {deal.endedReason}
                </div>
              )}
              {deal.product.sellerName && <div className="flex justify-between gap-3"><dt className="text-muted">Vendedor</dt><dd>{deal.product.sellerName}</dd></div>}
              <div className="flex justify-between gap-3"><dt className="text-muted">Frete grátis</dt><dd>{deal.freeShipping === null ? "não informado" : deal.freeShipping ? "sim" : "não"}</dd></div>
              {deal.installmentsText && <div className="flex justify-between gap-3"><dt className="text-muted">Parcelamento</dt><dd>{deal.installmentsText}</dd></div>}
            </dl>
            <form action={confirmPriceAction} className="mt-3">
              <input type="hidden" name="id" value={deal.id} />
              <SubmitButton variant="secondary" size="sm" className="w-full">
                <RefreshCw className="size-4" /> Conferi: preço continua valendo
              </SubmitButton>
            </form>
          </Panel>

          <Panel title="Ferramentas">
            <div className="space-y-3">
              <form action={prepareEditorialAction}>
                <input type="hidden" name="id" value={deal.id} />
                <SubmitButton variant="secondary" size="sm" className="w-full" pendingText="Analisando..." confirm="A IA vai reanalisar o produto e reescrever título, descrição, resumo e destaques. Continuar?">
                  <Sparkles className="size-4" /> Escrever textos com IA
                </SubmitButton>
                <p className="mt-1 text-xs text-muted">
                  {ai?.enabled && ai.configured ? `${ai.provider} · ${ai.model}` : "IA sem chave/modelo: configure OPENAI_API_KEY e OPENAI_MODEL."}
                </p>
              </form>
            </div>
          </Panel>

          <Panel title="Logs desta oferta" actions={<Link href={`/admin/logs?oferta=${deal.id}`} className="text-xs font-semibold text-brand-700">Ver todos</Link>}>
            {logs.length === 0 ? (
              <p className="text-sm text-muted">Sem registros.</p>
            ) : (
              <ol className="space-y-2 text-xs">
                {logs.map((l) => (
                  <li key={l.id}>
                    <span className="text-muted">{formatDateTime(l.createdAt)}</span>{" "}
                    <Badge tone={l.level === "ERROR" ? "bad" : l.level === "WARN" ? "warn" : "neutral"}>{l.category}</Badge>{" "}
                    {l.message}
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel title="Desempenho">
            <dl className="tabular grid grid-cols-3 gap-3 text-sm">
              <div><dt className="text-muted">Views</dt><dd className="font-display text-xl font-bold">{formatNumber(deal.viewCount)}</dd></div>
              <div><dt className="text-muted">Cliques</dt><dd className="font-display text-xl font-bold">{formatNumber(deal.clickCount)}</dd></div>
              <div><dt className="text-muted">CTR</dt><dd className="font-display text-xl font-bold">{formatPercent(ctr(deal.clickCount, deal.viewCount), 1)}</dd></div>
            </dl>
          </Panel>

          <Panel title="Links afiliados">
            {deal.affiliateLinks.length === 0 ? (
              <p className="text-sm text-muted">Nenhum link cadastrado.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {deal.affiliateLinks.map((l) => (
                  <li key={l.id} className="flex items-start justify-between gap-2">
                    <span className="break-all text-ink-soft">{l.affiliateUrl}</span>
                    <Badge tone={l.status === "VALID" ? "good" : l.status === "INVALID" ? "bad" : "neutral"}>{l.status === "VALID" ? "Válido" : l.status === "INVALID" ? "Inválido" : "Substituído"}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Histórico de alterações">
            <ol className="space-y-3 text-sm">
              {deal.statusHistory.map((h) => (
                <li key={h.id} className="border-l-2 border-line pl-3">
                  <p className="text-xs text-muted">{formatDateTime(h.createdAt)} | {h.actor === "system" ? "Sistema" : "Admin"}</p>
                  <p>{h.reason}</p>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel title="Excluir">
            <form action={deleteDealAction}>
              <input type="hidden" name="id" value={deal.id} />
              <SubmitButton variant="danger" size="sm" confirm="Excluir esta oferta e seus eventos de acesso? Esta ação não pode ser desfeita.">
                Excluir oferta
              </SubmitButton>
            </form>
          </Panel>
        </div>
      </div>
    </>
  );
}
