"use client";

import { useActionState, useState } from "react";
import { saveDealAction, type DealFormState } from "@/app/admin/(panel)/actions";
import { Field, Notice } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import { ImagePicker } from "./image-picker";

export interface DealFormDefaults {
  id?: string;
  title?: string;
  description?: string;
  summary?: string;
  highlights?: string;
  tags?: string;
  promotionalPrice?: string;
  originalPrice?: string;
  affiliateLink?: string;
  originalLink?: string;
  imageUrl?: string;
  categoryId?: string;
  subcategoryId?: string;
  featured?: boolean;
  couponCode?: string;
  couponDescription?: string;
  expiresAt?: string;
  publishedAt?: string;
  /** Imagem atual (inclusive enviada pelo computador), só para mostrar a prévia */
  currentImage?: string | null;
  /** Captura da Central de Ofertas WhatsApp que originou o cadastro (vínculo automático) */
  captureId?: string;
}

export function DealForm({
  defaults,
  categories,
  subcategories = [],
  affiliateHint,
}: {
  defaults: DealFormDefaults;
  categories: Array<{ id: string; name: string }>;
  subcategories?: Array<{ id: string; name: string; parentName: string; parentId?: string | null }>;
  affiliateHint?: string;
}) {
  const [state, action] = useActionState<DealFormState, FormData>(saveDealAction, undefined);
  const e = state?.errors ?? {};
  // Categoria e subcategoria ligadas: escolher a subcategoria preenche a categoria; a lista de subcategorias segue a categoria
  const [catId, setCatId] = useState(defaults.categoryId ?? "");
  const [subId, setSubId] = useState(defaults.subcategoryId ?? "");
  const subOptions = catId ? subcategories.filter((c) => !c.parentId || c.parentId === catId) : subcategories;
  const err = (k: string) => (e[k] ? { "aria-invalid": true as const, "aria-describedby": `${k}-error` } : {});

  return (
    <form action={action} className="space-y-6" noValidate>
      {defaults.id && <input type="hidden" name="id" value={defaults.id} />}
      {defaults.captureId && <input type="hidden" name="captureId" value={defaults.captureId} />}
      {state?.message && <Notice tone="bad">{state.message}</Notice>}

      <Field label="Título" name="title" error={e.title} hint="Nome comercial curto. Não coloque preço no título.">
        <input id="title" name="title" defaultValue={defaults.title} maxLength={160} required className="field" {...err("title")} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Preço atual (R$)" name="promotionalPrice" error={e.promotionalPrice}>
          <input id="promotionalPrice" name="promotionalPrice" inputMode="decimal" defaultValue={defaults.promotionalPrice} placeholder="1.299,90" className="field tabular" {...err("promotionalPrice")} />
        </Field>
        <Field label="Preço anterior (R$)" name="originalPrice" error={e.originalPrice} hint="Só preencha se a loja informa um preço “de”.">
          <input id="originalPrice" name="originalPrice" inputMode="decimal" defaultValue={defaults.originalPrice} placeholder="opcional" className="field tabular" {...err("originalPrice")} />
        </Field>
      </div>

      <Field
        label="Link afiliado"
        name="affiliateLink"
        error={e.affiliateLink}
        hint={affiliateHint ?? "Cole o seu link de afiliado (qualquer formato)."}
      >
        <input id="affiliateLink" name="affiliateLink" type="url" defaultValue={defaults.affiliateLink} placeholder="https://mercadolivre.com/sec/..." className="field" {...err("affiliateLink")} />
      </Field>

      <Field label="Link original do produto" name="originalLink" error={e.originalLink}>
        <input id="originalLink" name="originalLink" type="url" defaultValue={defaults.originalLink} required className="field" {...err("originalLink")} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Categoria" name="categoryId" error={e.categoryId}>
          <select
            id="categoryId"
            name="categoryId"
            value={catId}
            onChange={(ev) => {
              const v = ev.target.value;
              setCatId(v);
              const cur = subcategories.find((c) => c.id === subId);
              if (cur?.parentId && cur.parentId !== v) setSubId("");
            }}
            className="field"
          >
            <option value="">Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Subcategoria" name="subcategoryId" error={e.subcategoryId}>
          <select
            id="subcategoryId"
            name="subcategoryId"
            value={subId}
            onChange={(ev) => {
              const v = ev.target.value;
              setSubId(v);
              const parent = subcategories.find((c) => c.id === v)?.parentId;
              if (parent) setCatId(parent);
            }}
            className="field"
          >
            <option value="">Sem subcategoria</option>
            {subOptions.map((c) => (
              <option key={c.id} value={c.id}>{c.parentName} › {c.name}</option>
            ))}
          </select>
        </Field>
      </div>

      <ImagePicker current={defaults.currentImage ?? defaults.imageUrl} error={e.imageFile} />
      <details className="-mt-3 text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-muted hover:text-ink">Prefiro colar o link de uma imagem</summary>
        <div className="mt-2">
          <Field label="Link da imagem (opcional)" name="imageUrl" error={e.imageUrl} hint="Só se não enviar uma imagem acima.">
            <input id="imageUrl" name="imageUrl" type="url" defaultValue={defaults.imageUrl} className="field" {...err("imageUrl")} />
          </Field>
        </div>
      </details>

      <Field label="Resumo da oportunidade" name="summary" error={e.summary} hint="1 ou 2 frases. Não afirme “menor preço” sem histórico que comprove.">
        <textarea id="summary" name="summary" rows={2} maxLength={400} defaultValue={defaults.summary} className="field" />
      </Field>

      <Field label="Descrição" name="description" error={e.description}>
        <textarea id="description" name="description" rows={7} defaultValue={defaults.description} className="field" />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Destaques do produto" name="highlights" hint="Um por linha.">
          <textarea id="highlights" name="highlights" rows={4} defaultValue={defaults.highlights} className="field" />
        </Field>
        <Field label="Tags" name="tags" hint="Separadas por vírgula.">
          <textarea id="tags" name="tags" rows={4} defaultValue={defaults.tags} className="field" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-[14rem_1fr]">
        <Field label="Cupom" name="couponCode" error={e.couponCode} hint="Opcional. Mostra o selo “Cupom” e o botão de copiar.">
          <input id="couponCode" name="couponCode" defaultValue={defaults.couponCode} maxLength={40} autoComplete="off" className="field font-mono uppercase" {...err("couponCode")} />
        </Field>
        <Field label="Regras do cupom" name="couponDescription" error={e.couponDescription} hint="Ex.: válido para a primeira compra, mínimo de R$ 100.">
          <input id="couponDescription" name="couponDescription" defaultValue={defaults.couponDescription} maxLength={200} className="field" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Expira em" name="expiresAt" error={e.expiresAt} hint="Opcional. A oferta sai do ar nesse horário.">
          <input id="expiresAt" name="expiresAt" type="datetime-local" defaultValue={defaults.expiresAt} className="field" />
        </Field>
        {defaults.publishedAt !== undefined && (
          <Field label="Publicação agendada para" name="publishedAt" hint="Só vale para ofertas agendadas.">
            <input id="publishedAt" name="publishedAt" type="datetime-local" defaultValue={defaults.publishedAt} className="field" />
          </Field>
        )}
        <label className="flex items-center gap-2 self-end pb-2.5 text-sm font-semibold">
          <input type="checkbox" name="featured" defaultChecked={defaults.featured} className="size-4 accent-brand-500" />
          Destacar na home
        </label>
      </div>

      <div className="flex justify-end border-t border-line pt-5">
        <SubmitButton pendingText="Salvando...">{defaults.id ? "Salvar alterações" : "Criar rascunho"}</SubmitButton>
      </div>
    </form>
  );
}
