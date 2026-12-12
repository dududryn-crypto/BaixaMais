import { getRedis, redisIsUp, redisPrefix } from "@/lib/queue/redis";

export type RateLimitResult = { allowed: boolean; remaining: number; retryAfterSeconds: number };

export interface RateLimitStore {
  hit(key: string, windowSeconds: number): Promise<{ count: number; ttl: number }>;
  reset(key: string): Promise<void>;
}

/** Store em memória — usado em testes e como fallback se o Redis estiver indisponível. */
export class MemoryRateLimitStore implements RateLimitStore {
  private buckets = new Map<string, { count: number; expiresAt: number }>();
  constructor(private now: () => number = () => Date.now()) {}

  async hit(key: string, windowSeconds: number) {
    const t = this.now();
    const b = this.buckets.get(key);
    if (!b || b.expiresAt <= t) {
      this.buckets.set(key, { count: 1, expiresAt: t + windowSeconds * 1000 });
      if (this.buckets.size > 50_000) this.gc(t);
      return { count: 1, ttl: windowSeconds };
    }
    b.count++;
    return { count: b.count, ttl: Math.ceil((b.expiresAt - t) / 1000) };
  }

  async reset(key: string) {
    this.buckets.delete(key);
  }

  private gc(t: number) {
    for (const [k, v] of this.buckets) if (v.expiresAt <= t) this.buckets.delete(k);
  }
}

class RedisRateLimitStore implements RateLimitStore {
  async hit(key: string, windowSeconds: number) {
    const r = getRedis();
    const k = `${redisPrefix()}:rl:${key}`;
    const res = await r.multi().incr(k).expire(k, windowSeconds, "NX").ttl(k).exec();
    const count = Number(res?.[0]?.[1] ?? 1);
    const ttl = Number(res?.[2]?.[1] ?? windowSeconds);
    return { count, ttl: ttl > 0 ? ttl : windowSeconds };
  }
  async reset(key: string) {
    await getRedis().del(`${redisPrefix()}:rl:${key}`);
  }
}

const memory = new MemoryRateLimitStore();
const redisStore = new RedisRateLimitStore();

async function pickStore(): Promise<RateLimitStore> {
  if (process.env.NODE_ENV === "test") return memory;
  return (await redisIsUp(500)) ? redisStore : memory;
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  store?: RateLimitStore,
): Promise<RateLimitResult> {
  const s = store ?? (await pickStore());
  const { count, ttl } = await s.hit(key, windowSeconds);
  return { allowed: count <= limit, remaining: Math.max(0, limit - count), retryAfterSeconds: count > limit ? ttl : 0 };
}

export async function resetRateLimit(key: string, store?: RateLimitStore) {
  const s = store ?? (await pickStore());
  await s.reset(key);
}

/** Limites padronizados para endpoints sensíveis. */
export const LIMITS = {
  loginPerIp: { limit: 10, window: 15 * 60 },
  loginPerEmail: { limit: 5, window: 15 * 60 },
  tracking: { limit: 120, window: 60 },
  adminMutation: { limit: 120, window: 60 },
  import: { limit: 30, window: 60 },
} as const;
