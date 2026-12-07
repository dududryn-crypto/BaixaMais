import { createHash } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { BannerPlacement } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { mediaUrl, storageDir } from "@/services/images/image-store";

/**
 * Banners do site (carrossel da home, faixa e lateral do feed), enviados pelo painel.
 * As imagens ficam no mesmo armazenamento local das fotos de produto (STORAGE_DIR/images),
 * com nome pelo hash do conteúdo, e são servidas por /media.
 */

export const PLACEMENT_INFO: Record<BannerPlacement, { label: string; hint: string; size: string }> = {
  HOME_CAROUSEL: { label: "Carrossel da página inicial", hint: "Topo da home, passa sozinho", size: "1600 × 400 px (celular: 800 × 500 px)" },
  HOME_STRIP: { label: "Faixa da página inicial", hint: "Até 3 banners lado a lado abaixo do carrossel", size: "800 × 300 px" },
  FEED_SIDEBAR: { label: "Lateral do feed", hint: "Abaixo dos filtros, em telas grandes", size: "480 × 600 px" },
  TOP_BAR: { label: "Faixa do topo", hint: "Faixa fina acima do cabeçalho, em todas as páginas (mostra a primeira ativa)", size: "1920 × 40 px (celular: 750 × 60 px)" },
};

export const BANNER_MAX_BYTES = 3 * 1024 * 1024;

/** Tipo real do arquivo pelos primeiros bytes (não confia no nome nem no tipo enviado). */
export function detectImageType(buf: Uint8Array): "jpg" | "png" | "webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buf[i] === b)) return "png";
  if (buf.length >= 12 && String.fromCharCode(...buf.slice(0, 4)) === "RIFF" && String.fromCharCode(...buf.slice(8, 12)) === "WEBP") return "webp";
  return null;
}

export class BannerImageError extends Error {}

export async function storeBannerImage(file: File): Promise<string> {
  if (file.size === 0) throw new BannerImageError("Arquivo vazio.");
  if (file.size > BANNER_MAX_BYTES) throw new BannerImageError("A imagem deve ter no máximo 3 MB.");
  return storeImageBytes(new Uint8Array(await file.arrayBuffer()));
}

/** Grava bytes de imagem (JPG/PNG/WebP conferidos pelos bytes) e devolve o caminho relativo. */
export async function storeImageBytes(bytes: Uint8Array): Promise<string> {
  if (bytes.length === 0 || bytes.length > BANNER_MAX_BYTES * 2) throw new BannerImageError("Imagem vazia ou grande demais.");
  const ext = detectImageType(bytes);
  if (!ext) throw new BannerImageError("Formato não aceito. Envie JPG, PNG ou WebP.");
  const sha = createHash("sha256").update(bytes).digest("hex");
  const rel = `images/${sha.slice(0, 2)}/${sha}.${ext}`;
  const abs = join(storageDir(), "images", sha.slice(0, 2), `${sha}.${ext}`);
  try {
    await stat(abs);
  } catch {
    await mkdir(join(storageDir(), "images", sha.slice(0, 2)), { recursive: true });
    await writeFile(abs, bytes);
  }
  return rel;
}

/** Link do banner: caminho interno do site ou https. Nada de javascript:, //host ou http. */
export function normalizeBannerLink(raw: string): string | null {
  const v = raw.trim();
  if (/^\/(?!\/)[\w\-./?=&%#~+]*$/.test(v) && !v.includes("..")) return v;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function isExternalLink(link: string) {
  return /^https:\/\//i.test(link);
}

export type BannerState = "active" | "scheduled" | "expired" | "inactive";
export function bannerState(b: { active: boolean; startsAt: Date | null; endsAt: Date | null }, now = new Date()): BannerState {
  if (!b.active) return "inactive";
  if (b.startsAt && b.startsAt > now) return "scheduled";
  if (b.endsAt && b.endsAt <= now) return "expired";
  return "active";
}

export interface PublicBanner {
  id: string;
  title: string;
  subtitle: string | null;
  alt: string;
  image: string;
  imageMobile: string | null;
  href: string;
  external: boolean;
  sponsored: boolean;
}

/** Banners no ar para uma posição (ativos e dentro do período). */
export async function activeBanners(placement: BannerPlacement, take = 8): Promise<PublicBanner[]> {
  const now = new Date();
  const rows = await prisma.banner
    .findMany({
      where: { placement, active: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      take,
    })
    .catch(() => []);
  return rows.map((b) => ({
    id: b.id,
    title: b.title,
    subtitle: b.subtitle,
    alt: b.alt,
    image: mediaUrl(b.imagePath),
    imageMobile: b.imageMobilePath ? mediaUrl(b.imageMobilePath) : null,
    href: b.linkUrl,
    external: isExternalLink(b.linkUrl),
    sponsored: b.sponsored,
  }));
}
