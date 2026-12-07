"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, CornerDownRight, Heart, Loader2, MessageCircle, Pin } from "lucide-react";
import { relativeTime } from "@/lib/feed/types";
import { cn } from "@/lib/utils/format";
import type { PublicComment } from "@/services/community/types";

const AVATAR_TONES = ["bg-brand-100 text-brand-700", "bg-accent-100 text-[#854d0e]", "bg-good-soft text-[#166534]", "bg-sky-100 text-sky-800", "bg-slate-200 text-ink"];

function Avatar({ name, staff }: { name: string; staff?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full font-display text-sm font-bold", staff ? "bg-ink text-accent-400" : AVATAR_TONES[h % AVATAR_TONES.length])}>
      {initials}
    </span>
  );
}

function LikeButton({ comment }: { comment: PublicComment }) {
  const [state, setState] = useState({ likes: comment.likeCount, liked: comment.likedByMe });
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    if (busy) return;
    const prev = state;
    setState({ likes: prev.likes + (prev.liked ? -1 : 1), liked: !prev.liked });
    setBusy(true);
    try {
      const res = await fetch(`/api/comments/${comment.id}/like`, { method: "POST" });
      if (!res.ok) throw new Error();
      const d = await res.json();
      setState({ likes: d.likes, liked: d.liked });
    } catch {
      setState(prev);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={toggle} aria-pressed={state.liked} className={cn("tabular inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-semibold", state.liked ? "text-brand-700" : "text-muted hover:text-ink")}>
      <Heart className={cn("size-3.5", state.liked && "fill-current")} aria-hidden /> {state.likes > 0 ? state.likes : "Curtir"}
    </button>
  );
}

function CommentForm({
  dealId,
  parentId,
  onDone,
  compact = false,
}: {
  dealId: string;
  parentId?: string;
  onDone: (result: { status: string; comment?: PublicComment }) => void;
  compact?: boolean;
}) {
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    try {
      setName(localStorage.getItem("faisca:apelido") ?? "");
    } catch {
      /* armazenamento indisponível */
    }
  }, []);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const website = (new FormData(e.currentTarget).get("website") as string) ?? "";
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/deals/${dealId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authorName: name, body, parentId: parentId ?? null, website }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Não foi possível enviar.");
      try {
        localStorage.setItem("faisca:apelido", name.trim());
      } catch {
        /* ignora */
      }
      const optimistic: PublicComment = { id: data.id ?? `tmp${Date.now()}`, authorName: name.trim(), body: body.trim(), isStaff: false, likeCount: 0, createdAt: new Date().toISOString(), likedByMe: false, replies: [] };
      setBody("");
      onDone({ status: data.status, comment: data.status === "APPROVED" ? optimistic : undefined });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      {/* campo-isca contra robôs: escondido de pessoas */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Não preencha <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label className="sr-only" htmlFor={`c-body-${parentId ?? "root"}`}>
        {parentId ? "Sua resposta" : "Seu comentário"}
      </label>
      <textarea
        id={`c-body-${parentId ?? "root"}`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        required
        minLength={3}
        maxLength={1000}
        rows={compact ? 2 : 3}
        placeholder={parentId ? "Escreva uma resposta" : "O preço está bom? Já comprou? Conte para a comunidade."}
        className="field min-h-0 resize-y rounded-lg py-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`c-name-${parentId ?? "root"}`}>
          Apelido
        </label>
        <input
          id={`c-name-${parentId ?? "root"}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={2}
          maxLength={40}
          placeholder="Seu apelido"
          className="field h-9 min-w-0 flex-1 rounded-lg text-sm"
        />
        <button type="submit" disabled={sending} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-soft disabled:opacity-60">
          {sending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {parentId ? "Responder" : "Comentar"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-bad">
          {error}
        </p>
      )}
    </form>
  );
}

function CommentItem({ c, dealId, canReply, onReply }: { c: PublicComment; dealId: string; canReply: boolean; onReply?: (r: { status: string; comment?: PublicComment }) => void }) {
  const [replying, setReplying] = useState(false);
  return (
    <div className="flex gap-2.5">
      <Avatar name={c.authorName} staff={c.isStaff} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className="font-semibold text-ink">{c.authorName}</span>
          {c.isStaff && (
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-700">
              <BadgeCheck className="size-3.5" aria-hidden /> Equipe
            </span>
          )}
          <time suppressHydrationWarning className="text-xs text-muted" dateTime={c.createdAt} title={new Date(c.createdAt).toLocaleString("pt-BR")}>
            {relativeTime(c.createdAt)}
          </time>
        </div>
        <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-relaxed text-ink-soft">{c.body}</p>
        <div className="mt-1 flex items-center gap-1">
          {!c.id.startsWith("tmp") && <LikeButton comment={c} />}
          {canReply && (
            <button type="button" onClick={() => setReplying((r) => !r)} className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-xs font-semibold text-muted hover:text-ink" aria-expanded={replying}>
              <CornerDownRight className="size-3.5" aria-hidden /> Responder
            </button>
          )}
        </div>
        {replying && onReply && (
          <div className="mt-2">
            <CommentForm
              dealId={dealId}
              parentId={c.id}
              compact
              onDone={(r) => {
                setReplying(false);
                onReply(r);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Painel de comentários com respostas, curtidas e moderação. */
export function CommentsPanel({
  dealId,
  initial,
  enabled,
  moderated,
  likes,
  dislikes,
  pinned,
}: {
  dealId: string;
  initial: PublicComment[];
  enabled: boolean;
  moderated: boolean;
  /** Com likes/dislikes o painel ganha as abas "Comentários" e "Avaliações" */
  likes?: number;
  dislikes?: number;
  /** Recado fixado da equipe (ex.: convite do grupo do WhatsApp) */
  pinned?: { text: string; url: string; label: string } | null;
}) {
  const [list, setList] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<"comentarios" | "avaliacoes">("comentarios");
  const total = list.reduce((n, c) => n + 1 + c.replies.length, 0);
  const withTabs = likes !== undefined && dislikes !== undefined;
  const votes = (likes ?? 0) + (dislikes ?? 0);
  const positive = votes ? Math.round(((likes ?? 0) / votes) * 100) : null;

  const handle = (parentId: string | null) => (r: { status: string; comment?: PublicComment }) => {
    if (r.comment) {
      const added = r.comment;
      setList((l) => (parentId ? l.map((c) => (c.id === parentId ? { ...c, replies: [...c.replies, added] } : c)) : [added, ...l]));
      setNotice(null);
    } else {
      setNotice("Recebemos seu comentário. Ele aparece aqui depois de revisado pela equipe.");
    }
  };

  const tabBtn = (key: "comentarios" | "avaliacoes", label: string, n: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === key}
      onClick={() => setTab(key)}
      className={cn(
        "-mb-px flex-1 border-b-[3px] px-3 py-3 text-[0.95rem] font-bold transition-colors",
        tab === key ? "border-brand-500 text-brand-600" : "border-transparent text-ink-soft hover:text-ink",
      )}
    >
      {label} <span className="tabular">({n})</span>
    </button>
  );

  const comments = (
    <div className="space-y-4">
      {pinned && (
        <div className="rounded-xl bg-slate-50 p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
            <Pin className="size-3.5 text-brand-500" aria-hidden /> Recado fixado da equipe
          </p>
          <div className="mt-2 rounded-xl bg-[#FEF3C7] px-4 py-3 text-center text-[0.95rem] text-ink">
            {pinned.text}{" "}
            <a href={pinned.url} target="_blank" rel="noopener" className="font-semibold text-brand-600 hover:underline">
              {pinned.label}
            </a>
          </div>
        </div>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-good-soft px-3 py-2 text-sm text-[#166534]">
          {notice}
        </p>
      )}
      {list.length === 0 ? (
        !pinned && <p className="py-6 text-center text-sm text-muted">Ninguém comentou ainda. Seja a primeira pessoa a opinar sobre esta oferta.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => (
            <li key={c.id} className="rounded-xl bg-slate-50 p-3.5">
              <CommentItem c={c} dealId={dealId} canReply={enabled && !c.id.startsWith("tmp")} onReply={handle(c.id)} />
              {c.replies.length > 0 && (
                <ul className="ml-[2.9rem] mt-3 space-y-3 border-l border-line-soft pl-3">
                  {c.replies.map((r) => (
                    <li key={r.id}>
                      <CommentItem c={r} dealId={dealId} canReply={false} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="border-t border-line-soft pt-4">
        {enabled ? (
          <>
            <CommentForm dealId={dealId} onDone={handle(null)} />
            {moderated && !notice && <p className="mt-2 text-xs text-muted">Comentários passam por revisão antes de aparecer. Links não são publicados automaticamente.</p>}
          </>
        ) : (
          <p className="text-sm text-muted">Os comentários estão fechados no momento.</p>
        )}
      </div>
    </div>
  );

  if (!withTabs) {
    return (
      <section id="comentarios" aria-labelledby="comentarios-titulo" className="scroll-mt-32 rounded-xl border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
          <h2 id="comentarios-titulo" className="flex items-center gap-2 text-base font-extrabold">
            <MessageCircle className="size-4 text-brand-600" aria-hidden /> Comentários <span className="tabular text-sm font-semibold text-muted">{total}</span>
          </h2>
        </div>
        <div className="p-4">{comments}</div>
      </section>
    );
  }

  return (
    <section id="comentarios" aria-label="Comentários e avaliações" className="flex h-full scroll-mt-32 flex-col">
      <div role="tablist" className="flex border-b border-line">
        {tabBtn("comentarios", "Comentários", total)}
        {tabBtn("avaliacoes", "Avaliações", votes)}
      </div>
      <div className="flex-1 pt-4">
        {tab === "comentarios" ? (
          comments
        ) : (
          <div className="space-y-4">
            {votes === 0 ? (
              <p className="rounded-xl bg-slate-50 py-8 text-center text-sm text-muted">Ninguém avaliou ainda. Use 👍 ou 👎 ao lado do preço para dar sua opinião.</p>
            ) : (
              <div className="rounded-xl bg-slate-50 p-5">
                <p className="font-display text-3xl font-extrabold text-ink">
                  {positive}% <span className="text-base font-semibold text-muted">aprovam esta oferta</span>
                </p>
                <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#ef5f5f]/30">
                  <div className="h-full rounded-full bg-[#3fb28f]" style={{ width: `${positive}%` }} />
                </div>
                <div className="tabular mt-3 flex justify-between text-sm text-ink-soft">
                  <span>👍 {likes} {likes === 1 ? "gostou" : "gostaram"}</span>
                  <span>👎 {dislikes} {dislikes === 1 ? "não gostou" : "não gostaram"}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
