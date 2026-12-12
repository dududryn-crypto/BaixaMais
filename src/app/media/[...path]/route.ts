import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { storageDir } from "@/services/images/image-store";

export const dynamic = "force-dynamic";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif" };

/** Serve as imagens armazenadas localmente. Só aceita o formato images/<hh>/<sha256>.<ext>. */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const rel = path.join("/");
  const m = /^images\/([a-f0-9]{2})\/([a-f0-9]{64})\.(jpg|png|webp|gif|avif)$/.exec(rel);
  if (!m || m[2]!.slice(0, 2) !== m[1]) return new Response("Não encontrado", { status: 404 });
  try {
    const data = await readFile(join(storageDir(), "images", m[1]!, `${m[2]}.${m[3]}`));
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": TYPES[m[3]!]!,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Não encontrado", { status: 404 });
  }
}
