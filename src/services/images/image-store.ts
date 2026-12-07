import { createHash } from "node:crypto";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { prisma } from "@/lib/db/prisma";
import { IMAGE_HOST_SUFFIXES, safeFetchBytes } from "@/lib/security/url-safety";
import { audit, errorInfo } from "@/services/audit/audit";

/**
 * Armazenamento local das imagens dos produtos.
 * - Arquivos em STORAGE_DIR/images/<2 primeiros do hash>/<sha256>.<ext> (deduplicação por conteúdo).
 * - Servidos pela rota /media/... (o Next não serve arquivos adicionados ao /public depois do build).
 * - Se o download falhar, a URL original é mantida como fallback (status FAILED/REMOTE).
 */
export const MAX_IMAGES = 10;
const MAX_BYTES = 8 * 1024 * 1024;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };

export function storageDir(): string {
  return resolve(process.env.STORAGE_DIR || join(process.cwd(), "storage"));
}

export function mediaUrl(localPath: string): string {
  return `/media/${localPath.replace(/\\/g, "/")}`;
}

/** URL a exibir: cópia local quando existir, senão a original da loja. */
export function displayUrl(img: { localPath: string | null; sourceUrl: string }): string {
  return img.localPath ? mediaUrl(img.localPath) : img.sourceUrl;
}

async function exists(p: string) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function downloadOne(sourceUrl: string): Promise<{ localPath: string; sha256: string; mimeType: string; bytes: number }> {
  const { bytes, contentType } = await safeFetchBytes(sourceUrl, {
    allowedSuffixes: IMAGE_HOST_SUFFIXES,
    maxBytes: MAX_BYTES,
    timeoutMs: 15_000,
    accept: /^image\/(jpeg|png|webp|gif|avif)$/,
  });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const ext = EXT[contentType] ?? "img";
  const rel = join("images", sha256.slice(0, 2), `${sha256}.${ext}`);
  const abs = join(storageDir(), rel);
  if (!(await exists(abs))) {
    await mkdir(join(storageDir(), "images", sha256.slice(0, 2)), { recursive: true });
    await writeFile(abs, bytes);
  }
  return { localPath: rel.replace(/\\/g, "/"), sha256, mimeType: contentType, bytes: bytes.byteLength };
}

/**
 * Sincroniza a galeria do produto com a lista de URLs da loja (ordem = posição; a 1ª é a principal).
 * Não apaga imagens antigas: apenas reordena e marca a principal. Retorna a URL de exibição da principal.
 */
export async function syncProductImages(
  productId: string,
  urls: string[],
  opts: { download?: boolean } = {},
): Promise<{ primaryUrl: string | null; stored: number; failed: number }> {
  const unique = [...new Set(urls.filter((u) => /^https:\/\//.test(u)))].slice(0, MAX_IMAGES);
  if (unique.length === 0) return { primaryUrl: null, stored: 0, failed: 0 };
  const download = opts.download ?? process.env.IMAGES_STORE_LOCALLY !== "false";
  let stored = 0;
  let failed = 0;

  await prisma.productImage.updateMany({ where: { productId }, data: { isPrimary: false } });
  for (const [position, sourceUrl] of unique.entries()) {
    const existing = await prisma.productImage.findUnique({ where: { productId_sourceUrl: { productId, sourceUrl } } });
    let data: { localPath?: string | null; sha256?: string | null; mimeType?: string | null; bytes?: number | null; status: string } = {
      status: existing?.status ?? "REMOTE",
    };
    const fileOk = existing?.localPath ? await exists(join(storageDir(), existing.localPath)) : false;
    if (download && !fileOk) {
      try {
        data = { ...(await downloadOne(sourceUrl)), status: "OK" };
        stored++;
      } catch (e) {
        failed++;
        data = { status: "FAILED" };
        await audit("EXTRACTION", "WARN", `Falha ao armazenar imagem: ${(e as Error).message}`, { productId, context: { sourceUrl, ...errorInfo(e) } });
      }
    } else if (fileOk) {
      data = { status: "OK" };
    }
    await prisma.productImage.upsert({
      where: { productId_sourceUrl: { productId, sourceUrl } },
      create: { productId, sourceUrl, position, isPrimary: position === 0, ...data },
      update: { position, isPrimary: position === 0, ...data },
    });
  }

  const primary = await prisma.productImage.findFirst({ where: { productId, isPrimary: true } });
  const primaryUrl = primary ? displayUrl(primary) : null;
  if (primaryUrl) await prisma.product.update({ where: { id: productId }, data: { imageUrl: primaryUrl } });
  return { primaryUrl, stored, failed };
}
