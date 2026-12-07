"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { cn } from "@/lib/utils/format";

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];

/**
 * Imagem de destaque: escolher do computador, arrastar ou colar (Ctrl+V em qualquer ponto da página).
 * O arquivo vai no próprio formulário (campo "imageFile") e é gravado no servidor ao salvar.
 */
export function ImagePicker({
  current,
  error,
  name: fieldName = "imageFile",
  label = "Imagem do produto",
  hint = "JPG, PNG ou WebP, até 6 MB.",
}: {
  current?: string | null;
  error?: string;
  name?: string;
  label?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  function takeFile(file: File | null | undefined) {
    if (!file) return;
    if (!ACCEPT.includes(file.type)) return setProblem("Formato não aceito. Use JPG, PNG ou WebP.");
    if (file.size > 6 * 1024 * 1024) return setProblem("Imagem maior que 6 MB.");
    const dt = new DataTransfer();
    dt.items.add(file.name ? file : new File([file], `colada.${file.type.split("/")[1]}`, { type: file.type }));
    if (inputRef.current) inputRef.current.files = dt.files;
    setProblem(null);
    setName(file.name || "imagem colada");
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
  }

  // Ctrl+V em qualquer lugar da página (menos dentro de campos de texto com texto colado)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.kind === "file" && i.type.startsWith("image/"));
      if (!item) return;
      e.preventDefault();
      takeFile(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clear() {
    if (inputRef.current) inputRef.current.value = "";
    if (preview) URL.revokeObjectURL(preview);
    setPreview(null);
    setName(null);
  }

  const shown = preview ?? current ?? null;

  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          takeFile(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex flex-col gap-4 rounded-xl border-2 border-dashed p-4 sm:flex-row sm:items-center",
          dragging ? "border-brand-500 bg-brand-50" : error || problem ? "border-bad/60" : "border-line",
        )}
      >
        <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-lg border border-line-soft bg-white">
          {shown ? <img src={shown} alt="Prévia da imagem" className="h-full w-full object-contain" /> : <ImagePlus className="size-8 text-muted" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold text-ink">Cole com Ctrl+V, arraste a imagem aqui ou escolha do computador.</p>
          <p className="mt-0.5 text-xs text-muted">{hint}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => inputRef.current?.click()} className="inline-flex h-9 items-center rounded-lg bg-brand-500 px-3.5 text-sm font-semibold text-white hover:bg-brand-600">
              Escolher do computador
            </button>
            {name && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs">
                <span className="max-w-[14rem] truncate">{name}</span>
                <button type="button" onClick={clear} aria-label="Remover imagem escolhida" className="text-muted hover:text-ink">
                  <X className="size-3.5" aria-hidden />
                </button>
              </span>
            )}
          </div>
          {(problem || error) && <p className="mt-2 text-xs font-semibold text-bad">{problem ?? error}</p>}
        </div>
        <input ref={inputRef} type="file" name={fieldName} accept={ACCEPT.join(",")} className="sr-only" tabIndex={-1} onChange={(e) => takeFile(e.target.files?.[0])} />
      </div>
    </div>
  );
}
