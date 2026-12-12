import Link from "next/link";
import type { CommentStatus } from "@prisma/client";
import { Check, CornerDownRight, ExternalLink, X } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { PageHeader } from "@/components/admin/ui";
import { EmptyState } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime, cn } from "@/lib/utils/format";
import { moderateCommentAction, staffReplyAction } from "../actions";

export const metadata = { title: "Comentários" };

const TABS: Array<{ value: CommentStatus; label: string }> = [
  { value: "PENDING", label: "Aguardando revisão" },
  { value: "APPROVED", label: "Publicados" },
  { value: "REJECTED", label: "Rejeitados" },
];

type Props = { searchParams: Promise<{ status?: string; pagina?: string }> };

export default async function CommentsAdminPage({ searchParams }: Props) {
  const sp = await searchParams;
  const status = TABS.find((t) => t.value === sp.status)?.value ?? "PENDING";
  const page = Math.max(1, Math.min(200, Number(sp.pagina) || 1));
  const take = 30;
  const [rows, total, counts] = await Promise.all([
    prisma.comment.findMany({
      where: { status },
      orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" },
      take,
      skip: (page - 1) * take,
      include: { deal: { select: { id: true, title: true, slug: true } }, parent: { select: { authorName: true, body: true } } },
    }),
    prisma.comment.count({ where: { status } }),
    prisma.comment.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const countOf = (s: CommentStatus) => counts.find((c) => c.status === s)?._count._all ?? 0;

  return (
    <>
      <PageHeader title="Comentários" description="Revise o que os visitantes escrevem nas ofertas. Comentários com links nunca são publicados sem revisão." />
      <div className="mb-5 flex flex-wrap gap-1 rounded-xl border border-line bg-white p-1 text-sm">
        {TABS.map((t) => (
          <Link key={t.value} href={`/admin/comentarios?status=${t.value}`} className={cn("rounded-lg px-3 py-1.5 font-medium", status === t.value ? "bg-ink text-white" : "text-ink-soft hover:bg-paper")}>
            {t.label} <span className="tabular opacity-70">{countOf(t.value)}</span>
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <EmptyState title={status === "PENDING" ? "Nada para revisar" : "Nenhum comentário aqui"}>
          {status === "PENDING" ? "Novos comentários de visitantes aparecem nesta fila." : undefined}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => (
            <li key={c.id} className="rounded-xl border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold">{c.authorName}</span>
                  {c.isStaff && <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-accent-400">Equipe</span>}
                  <span className="tabular text-xs text-muted">{formatDateTime(c.createdAt)}</span>
                </div>
                <Link href={`/ofertas/${c.deal.slug}#comentarios`} target="_blank" className="inline-flex max-w-full items-center gap-1 truncate text-xs font-semibold text-brand-700 hover:underline">
                  <span className="truncate">{c.deal.title}</span> <ExternalLink className="size-3 shrink-0" aria-hidden />
                </Link>
              </div>
              {c.parent && (
                <p className="mt-2 flex gap-1.5 border-l-2 border-line pl-2 text-xs text-muted">
                  <CornerDownRight className="size-3.5 shrink-0" aria-hidden /> em resposta a {c.parent.authorName}: “{c.parent.body.slice(0, 120)}”
                </p>
              )}
              <p className="mt-2 whitespace-pre-line break-words text-sm text-ink-soft">{c.body}</p>

              <div className="mt-3 flex flex-wrap items-start gap-2 border-t border-line-soft pt-3">
                {status !== "APPROVED" && (
                  <form action={moderateCommentAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="decision" value="APPROVED" />
                    <SubmitButton size="sm" pendingText="Aprovando...">
                      <Check className="size-4" aria-hidden /> Aprovar
                    </SubmitButton>
                  </form>
                )}
                {status !== "REJECTED" && (
                  <form action={moderateCommentAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="decision" value="REJECTED" />
                    <SubmitButton size="sm" variant="secondary" pendingText="Rejeitando...">
                      <X className="size-4" aria-hidden /> {status === "APPROVED" ? "Remover do site" : "Rejeitar"}
                    </SubmitButton>
                  </form>
                )}
                {status === "APPROVED" && !c.parentId && (
                  <form action={staffReplyAction} className="flex min-w-[16rem] flex-1 gap-2">
                    <input type="hidden" name="dealId" value={c.dealId} />
                    <input type="hidden" name="parentId" value={c.id} />
                    <label className="sr-only" htmlFor={`r-${c.id}`}>Responder como equipe</label>
                    <input id={`r-${c.id}`} name="body" required minLength={2} maxLength={1000} placeholder="Responder como equipe" className="field h-9 flex-1 text-sm" />
                    <SubmitButton size="sm" variant="secondary" pendingText="Enviando...">Responder</SubmitButton>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {total > take && (
        <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Paginação">
          {page > 1 ? <Link href={`/admin/comentarios?status=${status}&pagina=${page - 1}`} className="font-semibold text-brand-700">Anteriores</Link> : <span />}
          <span className="tabular text-muted">Página {page} de {Math.ceil(total / take)}</span>
          {page * take < total ? <Link href={`/admin/comentarios?status=${status}&pagina=${page + 1}`} className="font-semibold text-brand-700">Próximos</Link> : <span />}
        </nav>
      )}
    </>
  );
}
