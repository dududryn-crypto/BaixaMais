import { env } from "@/lib/env";

/**
 * Descobre o NOME da instância na Evolution API.
 * Em EVOLUTION_INSTANCE pode estar o nome, o id ou o token da instância: consultamos
 * /instance/fetchInstances com a chave do .env e usamos o nome certo. Se houver uma só
 * instância (ou uma só conectada), usamos ela. Resultado guardado por 10 minutos.
 */
type Found = { name: string; id?: string; token?: string; status?: string };
let cache: { at: number; key: string; value: string } | null = null;

function pick(o: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === "string" && v) return v;
  }
  return undefined;
}

export function parseInstances(json: unknown): Found[] {
  const list = Array.isArray(json) ? json : json && typeof json === "object" && Array.isArray((json as { response?: unknown }).response) ? (json as { response: unknown[] }).response : [];
  const out: Found[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    // v1: { instance: { instanceName, instanceId, status, apikey } } — v2: { name, id, token, connectionStatus }
    const o = ((item as { instance?: unknown }).instance && typeof (item as { instance?: unknown }).instance === "object" ? (item as { instance: Record<string, unknown> }).instance : item) as Record<string, unknown>;
    const name = pick(o, "name", "instanceName");
    if (!name) continue;
    out.push({ name, id: pick(o, "id", "instanceId"), token: pick(o, "token", "apikey"), status: pick(o, "connectionStatus", "status", "state") });
  }
  return out;
}

export function chooseInstance(list: Found[], configured: string): string | null {
  const c = configured.trim().toLowerCase();
  const exact = list.find((i) => i.name.toLowerCase() === c) ?? list.find((i) => i.id?.toLowerCase() === c || i.token?.toLowerCase() === c);
  if (exact) return exact.name;
  if (list.length === 1) return list[0]!.name;
  const open = list.filter((i) => i.status === "open" || i.status === "connected");
  if (open.length === 1) return open[0]!.name;
  return null;
}

export async function resolveEvolutionInstance(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const e = env();
  if (!e.EVOLUTION_API_URL || !e.EVOLUTION_API_KEY) return e.EVOLUTION_INSTANCE ?? null;
  const configured = e.EVOLUTION_INSTANCE ?? "";
  const key = `${e.EVOLUTION_API_URL}|${configured}`;
  if (cache && cache.key === key && Date.now() - cache.at < 10 * 60_000) return cache.value;
  try {
    const res = await fetchImpl(`${e.EVOLUTION_API_URL.replace(/\/$/, "")}/instance/fetchInstances`, {
      headers: { apikey: e.EVOLUTION_API_KEY },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      const name = chooseInstance(parseInstances(await res.json().catch(() => null)), configured);
      if (name) {
        if (name !== configured) console.info(`[whatsapp] Instância da Evolution identificada automaticamente: "${name}".`);
        cache = { at: Date.now(), key, value: name };
        return name;
      }
    }
  } catch {
    /* sem rede: tenta com o valor do .env */
  }
  return configured || null;
}
