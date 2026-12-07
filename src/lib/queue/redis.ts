import IORedis, { type Redis } from "ioredis";

const globalForRedis = globalThis as unknown as { redis?: Redis };

export function redisPrefix(): string {
  return process.env.REDIS_PREFIX || "faisca";
}

/**
 * Conexão Redis compartilhada. `maxRetriesPerRequest: null` é exigido pelo BullMQ.
 * `lazyConnect` evita que o build do Next tente conectar.
 */
export function getRedis(): Redis {
  if (!globalForRedis.redis) {
    globalForRedis.redis = new IORedis(process.env.REDIS_URL || "redis://127.0.0.1:6379/7", {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
      // Reconecta com espera crescente (até 30 s) em vez de tentar sem parar
      retryStrategy: (times) => Math.min(times * 1000, 30_000),
    });
    globalForRedis.redis.on("error", (err) => {
      // Loga no máximo 1 vez a cada 10 min (contador global ao processo); o site funciona sem Redis.
      const g = globalThis as unknown as { __redisLastLog?: number };
      if (Date.now() - (g.__redisLastLog ?? 0) > 10 * 60_000) {
        g.__redisLastLog = Date.now();
        console.warn(`[redis] indisponível (${err.message}). Tentando reconectar em segundo plano.`);
      }
    });
  }
  return globalForRedis.redis;
}

let upCache: { at: number; up: boolean } | null = null;

/** Redis responde? Resultado em cache por 10 s para não atrasar cada requisição. */
export async function redisIsUp(timeoutMs = 1500): Promise<boolean> {
  if (upCache && Date.now() - upCache.at < 10_000) return upCache.up;
  const up = await pingRedis(timeoutMs);
  upCache = { at: Date.now(), up };
  return up;
}

async function pingRedis(timeoutMs: number): Promise<boolean> {
  try {
    const r = getRedis();
    if (r.status === "wait") r.connect().catch(() => undefined);
    const res = await Promise.race([
      r.ping(),
      new Promise<string>((_, rej) => setTimeout(() => rej(new Error("timeout")), timeoutMs)),
    ]);
    return res === "PONG";
  } catch {
    return false;
  }
}
