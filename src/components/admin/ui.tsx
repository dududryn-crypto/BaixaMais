import type { ReactNode } from "react";
import type { DealAvailability, DealStatus, ScoreRating } from "@prisma/client";
import { Badge, Notice } from "@/components/ui/primitives";
import { RATING_LABEL } from "@/services/ai/deal-scorer";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[1.75rem] font-extrabold leading-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, description, children, actions, className }: { title?: string; description?: string; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-white p-5 sm:p-6 ${className ?? ""}`}>
      {(title || actions) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-lg font-bold">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="tabular mt-2 font-display text-3xl font-extrabold leading-none">{value}</p>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const STATUS: Record<DealStatus, { label: string; tone: "neutral" | "good" | "warn" | "info" | "bad" }> = {
  DRAFT: { label: "Rascunho", tone: "neutral" },
  SCHEDULED: { label: "Agendada", tone: "info" },
  PUBLISHED: { label: "Publicada", tone: "good" },
  PAUSED: { label: "Pausada", tone: "warn" },
  UNPUBLISHED: { label: "Despublicada", tone: "bad" },
};
export function StatusBadge({ status }: { status: DealStatus }) {
  return <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;
}

const AVAIL: Record<DealAvailability, { label: string; tone: "neutral" | "good" | "warn" | "info" | "bad" | "spark" }> = {
  ACTIVE: { label: "Disponível", tone: "good" },
  PRICE_CHANGED: { label: "Preço alterado", tone: "spark" },
  OUT_OF_STOCK: { label: "Sem estoque", tone: "bad" },
  UNAVAILABLE: { label: "Indisponível", tone: "bad" },
  EXPIRED: { label: "Encerrada", tone: "bad" },
  PAUSED: { label: "Pausada na loja", tone: "warn" },
  CHECK_PENDING: { label: "Verificando", tone: "info" },
  UNKNOWN: { label: "Não conferida", tone: "neutral" },
  ERROR: { label: "A conferir", tone: "bad" },
};
export function AvailabilityBadge({ value }: { value: DealAvailability }) {
  return <Badge tone={AVAIL[value].tone}>{AVAIL[value].label}</Badge>;
}

export function RatingBadge({ rating, score }: { rating: ScoreRating | null; score: number | null }) {
  if (!rating) return <Badge>Não analisado</Badge>;
  const tone = ({ EXCELLENT: "good", GOOD: "good", MODERATE: "spark", LOW: "neutral", INSUFFICIENT_DATA: "info" } as const)[rating];
  return (
    <Badge tone={tone}>
      {score !== null && <span className="tabular">{score}</span>} {RATING_LABEL[rating]}
    </Badge>
  );
}

const OK_MESSAGES: Record<string, string> = {
  salvo: "Alterações salvas.",
  logo: "Logo da loja salvo. Já aparece no site.",
  logoRemovido: "Logo removido. A loja volta a aparecer com o selo colorido.",
  criada: "Oferta criada como rascunho.",
  publicada: "Oferta publicada.",
  agendada: "Oferta agendada.",
  despublicada: "Oferta despublicada.",
  pausada: "Oferta pausada.",
  retomada: "Oferta retomada.",
  destacada: "Destaque atualizado.",
  excluida: "Oferta excluída.",
  editorial: "Texto preparado pela IA. Revise antes de publicar.",
  curadoria: "Curadoria executada.",
  suspensa: "Oferta suspensa e retirada do site.",
  reativada: "Oferta reativada.",
  aprovada: "Oferta aprovada pela curadoria.",
  recusada: "Oferta recusada pela curadoria.",
  reprocessada: "Mensagem reprocessada.",
  banner: "Banner salvo.",
  "banner-excluido": "Banner excluído.",
};
const ERR_MESSAGES: Record<string, string> = {
  permissao: "Seu perfil não tem permissão para esta ação.",
  limite: "Muitas ações em pouco tempo. Aguarde um minuto.",
};

export function Flash({ ok, erro, detail }: { ok?: string; erro?: string; detail?: string }) {
  if (ok && OK_MESSAGES[ok]) return <div className="mb-6"><Notice tone="good">{OK_MESSAGES[ok]}{detail ? ` ${detail}` : ""}</Notice></div>;
  if (erro) return <div className="mb-6"><Notice tone="bad">{ERR_MESSAGES[erro] ?? detail ?? "Não foi possível concluir a ação."}{ERR_MESSAGES[erro] && detail ? ` ${detail}` : ""}</Notice></div>;
  return null;
}
