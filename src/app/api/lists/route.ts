import { NextResponse } from "next/server";
import { z } from "zod";
import { guardPublicMutation, ID_RE, readJson } from "@/lib/security/api";
import { readVisitor, SID_COOKIE } from "@/lib/security/visitor";
import { getUserFromRequest } from "@/lib/auth/user-session";
import { addItem, getListState, ListError, moveItem, removeItem, setQuantity, type Owner } from "@/services/lists/lists";

export const dynamic = "force-dynamic";

/**
 * Carrinho e lista de desejos (visitante ou conta).
 * GET: ids salvos + contadores. POST: add | remove | qty | move.
 * Mesma origem obrigatória (CSRF) e limite por IP; o dono vem só dos cookies, nunca do corpo.
 */

async function ownerFor(req: Request) {
  const user = await getUserFromRequest(req).catch(() => null);
  const visitor = readVisitor(req);
  const owner: Owner = user ? { userId: user.id } : { visitorHash: visitor.hash };
  return { owner, visitor, user };
}

export async function GET(req: Request) {
  const { owner, visitor, user } = await ownerFor(req);
  // Visitante sem cookie ainda não tem nada salvo: não cria cookie só por consultar
  const state = user || !visitor.isNew ? await getListState(owner) : await getListState(null);
  return NextResponse.json({ ...state, signedIn: Boolean(user) }, { headers: { "Cache-Control": "no-store" } });
}

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), list: z.enum(["cart", "wishlist"]), dealId: z.string().regex(ID_RE), quantity: z.number().int().min(1).max(20).optional() }),
  z.object({ action: z.literal("remove"), list: z.enum(["cart", "wishlist"]), dealId: z.string().regex(ID_RE) }),
  z.object({ action: z.literal("qty"), dealId: z.string().regex(ID_RE), quantity: z.number().int().min(1).max(20) }),
  z.object({ action: z.literal("move"), from: z.enum(["cart", "wishlist"]), dealId: z.string().regex(ID_RE) }),
]);

const KIND = { cart: "CART", wishlist: "WISHLIST" } as const;

export async function POST(req: Request) {
  const blocked = await guardPublicMutation(req, "lists", 60, 60);
  if (blocked) return blocked;
  let parsed;
  try {
    parsed = body.safeParse(await readJson(req, 500));
  } catch {
    return NextResponse.json({ error: "Requisição inválida." }, { status: 400 });
  }
  if (!parsed.success) return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  const { owner, visitor, user } = await ownerFor(req);
  const b = parsed.data;
  try {
    let result: Record<string, unknown>;
    if (b.action === "add") result = await addItem(owner, KIND[b.list], b.dealId, b.quantity ?? 1);
    else if (b.action === "remove") result = await removeItem(owner, KIND[b.list], b.dealId);
    else if (b.action === "qty") result = await setQuantity(owner, b.dealId, b.quantity);
    else result = await moveItem(owner, KIND[b.from], b.dealId);
    const state = await getListState(owner);
    const res = NextResponse.json({ ok: true, ...result, ...state, signedIn: Boolean(user) });
    if (!user) {
      // Lista de visitante: o cookie anônimo é renovado a cada alteração (180 dias)
      res.cookies.set(SID_COOKIE, visitor.sid, { httpOnly: true, sameSite: "lax", secure: visitor.secure, path: "/", maxAge: 180 * 86400 });
    }
    return res;
  } catch (e) {
    if (e instanceof ListError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[lists]", e);
    return NextResponse.json({ error: "Não foi possível salvar agora. Tente de novo." }, { status: 500 });
  }
}
