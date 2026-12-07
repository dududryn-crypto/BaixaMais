import { NextResponse, after } from "next/server";
import { env } from "@/lib/env";
import { clientKey } from "@/lib/security/request";
import { rateLimit } from "@/lib/security/rate-limit";
import { getSettings } from "@/services/settings/settings";
import { audit } from "@/services/audit/audit";
import { parseEvolutionPayload, tokenMatches } from "@/services/whatsapp/evolution";
import { storeInbound } from "@/services/whatsapp/inbound";
import { processGroupMessage } from "@/services/whatsapp/capture";
import { upsertGroupNames } from "@/services/whatsapp/groups";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Webhook da Evolution API (evento MESSAGES_UPSERT).
 * Segurança: token secreto obrigatório (header x-faisca-token ou ?token=), limite de
 * requisições, tamanho máximo, remetentes autorizados no painel e idempotência por id.
 * Responde rápido; o processamento roda depois da resposta (e os workers retomam pendências).
 */
export async function POST(req: Request) {
  const e = env();
  if (!e.EVOLUTION_WEBHOOK_TOKEN) return NextResponse.json({ error: "Webhook não configurado." }, { status: 503 });
  const url = new URL(req.url);
  const token = req.headers.get("x-faisca-token") ?? url.searchParams.get("token");
  if (!tokenMatches(token, e.EVOLUTION_WEBHOOK_TOKEN)) {
    const rl = await rateLimit(`evo-bad:${await clientKey()}`, 10, 600);
    if (!rl.allowed) return NextResponse.json({ error: "Bloqueado temporariamente." }, { status: 429 });
    return NextResponse.json({ error: "Token inválido." }, { status: 401 });
  }
  const rl = await rateLimit(`evo:${await clientKey()}`, 120, 60);
  if (!rl.allowed) return NextResponse.json({ error: "Muitas requisições." }, { status: 429 });

  const s = await getSettings();
  if (!s["whatsapp.enabled"]) return NextResponse.json({ ok: true, ignored: "desativado" });

  const text = await req.text();
  // Até ~8 MB: imagens chegam em base64 quando a opção "webhook base64" está ligada na Evolution
  if (text.length > 8_500_000) return NextResponse.json({ error: "Payload grande demais." }, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }
  const parsed = parseEvolutionPayload(raw);
  if (!parsed.ok) {
    await audit("WHATSAPP", "WARN", `Webhook recusado: ${parsed.reason}`);
    return NextResponse.json({ error: parsed.reason }, { status: 400 });
  }
  if (parsed.groups.length) {
    const { getSettings } = await import("@/services/settings/settings");
    await upsertGroupNames(
      parsed.groups,
      typeof (raw as { instance?: unknown }).instance === "string" ? String((raw as { instance: string }).instance).slice(0, 120) : null,
      (await getSettings())["whatsapp.autoMonitorGroups"],
    );
  }
  const { groupStored, ignored } = await storeInbound(parsed.messages);
  if (groupStored.length) {
    after(async () => {
      for (const id of groupStored) await processGroupMessage(id).catch((err) => audit("WHATSAPP", "ERROR", `Central: processamento falhou: ${(err as Error).message}`, { context: { inboundId: id } }));
    });
  }
  return NextResponse.json({ ok: true, received: groupStored.length, ignored, groups: parsed.groups.length });
}
