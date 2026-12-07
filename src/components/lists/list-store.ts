"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Estado do carrinho/lista de desejos no navegador: uma única consulta por página,
 * compartilhada por todos os botões (cards, página da oferta, cabeçalho).
 * A fonte da verdade é sempre o servidor (/api/lists); aqui só espelhamos a resposta.
 */

export type ListName = "cart" | "wishlist";

interface ListsSnapshot {
  loaded: boolean;
  signedIn: boolean;
  cart: ReadonlySet<string>;
  wishlist: ReadonlySet<string>;
  cartUnits: number;
  pending: ReadonlySet<string>;
}

type ServerState = { cart: string[]; wishlist: string[]; cartUnits: number; signedIn: boolean };

let snapshot: ListsSnapshot = { loaded: false, signedIn: false, cart: new Set(), wishlist: new Set(), cartUnits: 0, pending: new Set() };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

function emit(next: Partial<ListsSnapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const l of listeners) l();
}

function apply(s: ServerState) {
  emit({ loaded: true, signedIn: s.signedIn, cart: new Set(s.cart), wishlist: new Set(s.wishlist), cartUnits: s.cartUnits });
}

export function loadLists(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = fetch("/api/lists", { cache: "no-store", credentials: "same-origin" })
    .then((r) => (r.ok ? (r.json() as Promise<ServerState>) : null))
    .then((s) => {
      if (s) apply(s);
      else emit({ loaded: true });
    })
    .catch(() => emit({ loaded: true }));
  return loading;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const serverSnapshot = snapshot;

export function useLists(): ListsSnapshot {
  const s = useSyncExternalStore(subscribe, () => snapshot, () => serverSnapshot);
  useEffect(() => {
    void loadLists();
  }, []);
  return s;
}

// ---------------------------------------------------------------------------
// Avisos rápidos (toast)
// ---------------------------------------------------------------------------

export interface Toast {
  id: number;
  text: string;
  tone: "ok" | "error";
  href?: string;
  hrefLabel?: string;
}
let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
let toastSeq = 0;

export function showToast(t: Omit<Toast, "id">) {
  const id = ++toastSeq;
  toasts = [...toasts.slice(-2), { ...t, id }];
  for (const l of toastListeners) l();
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== id);
    for (const l of toastListeners) l();
  }, 4200);
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (cb) => {
      toastListeners.add(cb);
      return () => toastListeners.delete(cb);
    },
    () => toasts,
    () => [],
  );
}

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------

type Mutation =
  | { action: "add"; list: ListName; dealId: string; quantity?: number }
  | { action: "remove"; list: ListName; dealId: string }
  | { action: "qty"; dealId: string; quantity: number }
  | { action: "move"; from: ListName; dealId: string };

export async function mutateList(m: Mutation): Promise<boolean> {
  const key = `${m.action}:${m.dealId}`;
  if (snapshot.pending.has(key)) return false;
  emit({ pending: new Set([...snapshot.pending, key]) });
  try {
    const res = await fetch("/api/lists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(m),
    });
    const data = (await res.json().catch(() => null)) as (ServerState & { error?: string }) | null;
    if (!res.ok || !data) {
      showToast({ tone: "error", text: data?.error ?? "Não foi possível salvar. Tente de novo." });
      return false;
    }
    apply(data);
    return true;
  } catch {
    showToast({ tone: "error", text: "Sem conexão. Tente de novo." });
    return false;
  } finally {
    const p = new Set(snapshot.pending);
    p.delete(key);
    emit({ pending: p });
  }
}
