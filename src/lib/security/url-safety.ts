import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Proteções contra SSRF para qualquer acesso de rede disparado por dados externos
 * (ex.: download de imagens cujas URLs vieram da API da loja).
 *  - somente https;
 *  - somente hosts explicitamente permitidos;
 *  - resolve o DNS e bloqueia IPs privados, loopback, link-local, CGNAT, multicast etc.;
 *  - redirecionamentos são seguidos manualmente e revalidados a cada salto;
 *  - limite de tamanho e timeout.
 */

export function isPrivateAddress(ip: string): boolean {
  let addr = ip.toLowerCase();
  if (addr.startsWith("::ffff:")) addr = addr.slice(7); // IPv4 mapeado em IPv6
  if (isIP(addr) === 4) {
    const [a, b] = addr.split(".").map(Number) as [number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (isIP(addr) === 6) {
    return (
      addr === "::" ||
      addr === "::1" ||
      addr.startsWith("fc") ||
      addr.startsWith("fd") ||
      addr.startsWith("fe8") ||
      addr.startsWith("fe9") ||
      addr.startsWith("fea") ||
      addr.startsWith("feb") ||
      addr.startsWith("ff")
    );
  }
  return true; // formato desconhecido: bloqueia
}

/** Hosts das CDNs oficiais de imagens do Mercado Livre. */
export const IMAGE_HOST_SUFFIXES = ["mlstatic.com"];

export function isAllowedHost(hostname: string, suffixes: string[]): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  return suffixes.some((s) => h === s || h.endsWith(`.${s}`));
}

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

export type Resolver = (host: string) => Promise<Array<{ address: string }>>;
const defaultResolver: Resolver = (host) => lookup(host, { all: true });

export async function assertSafeUrl(raw: string, allowedSuffixes: string[], resolver: Resolver = defaultResolver): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("URL inválida.");
  }
  if (url.protocol !== "https:") throw new UnsafeUrlError("Somente https é permitido.");
  if (url.username || url.password) throw new UnsafeUrlError("URL com credenciais não é permitida.");
  if (url.port && url.port !== "443") throw new UnsafeUrlError("Porta não permitida.");
  if (isIP(url.hostname.replace(/^\[|\]$/g, ""))) throw new UnsafeUrlError("Endereço IP direto não é permitido.");
  if (!isAllowedHost(url.hostname, allowedSuffixes)) throw new UnsafeUrlError(`Host não permitido: ${url.hostname}`);
  const addrs = await resolver(url.hostname);
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new UnsafeUrlError("O host resolve para um endereço interno ou privado.");
  }
  return url;
}

export interface SafeFetchOptions {
  allowedSuffixes: string[];
  maxBytes: number;
  timeoutMs: number;
  maxRedirects?: number;
  accept?: RegExp;
  resolver?: Resolver;
  fetchImpl?: typeof fetch;
}

export async function safeFetchBytes(raw: string, opts: SafeFetchOptions): Promise<{ bytes: Buffer; contentType: string; finalUrl: string }> {
  const f = opts.fetchImpl ?? fetch;
  let current = raw;
  for (let hop = 0; hop <= (opts.maxRedirects ?? 3); hop++) {
    const url = await assertSafeUrl(current, opts.allowedSuffixes, opts.resolver);
    const res = await f(url, { redirect: "manual", signal: AbortSignal.timeout(opts.timeoutMs), headers: { Accept: "image/*" } });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new UnsafeUrlError("Redirecionamento sem destino.");
      current = new URL(loc, url).toString(); // revalidado no próximo laço
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} ao baixar ${url.hostname}`);
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (opts.accept && !opts.accept.test(contentType)) throw new UnsafeUrlError(`Tipo de conteúdo não permitido: ${contentType || "desconhecido"}`);
    const declared = Number(res.headers.get("content-length") ?? "0");
    if (declared > opts.maxBytes) throw new UnsafeUrlError("Arquivo maior que o limite permitido.");
    if (!res.body) throw new Error("Resposta sem corpo.");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > opts.maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new UnsafeUrlError("Arquivo maior que o limite permitido.");
      }
      chunks.push(value);
    }
    return { bytes: Buffer.concat(chunks), contentType, finalUrl: url.toString() };
  }
  throw new UnsafeUrlError("Redirecionamentos demais.");
}
