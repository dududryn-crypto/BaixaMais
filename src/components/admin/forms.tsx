"use client";

import { useActionState } from "react";
import {
  saveCategoryAction,
  type SimpleFormState,
} from "@/app/admin/(panel)/actions";
import { Field, Notice } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";

function useForm(action: (s: SimpleFormState, f: FormData) => Promise<SimpleFormState>) {
  const [state, formAction] = useActionState<SimpleFormState, FormData>(action, undefined);
  const e = state?.errors ?? {};
  const inv = (k: string) => (e[k] ? { "aria-invalid": true as const, "aria-describedby": `${k}-error` } : {});
  return { state, formAction, e, inv };
}

export function CategoryForm({
  defaults,
  parents = [],
}: {
  defaults?: { id: string; name: string; slug: string; description: string | null; imageUrl: string | null; externalCategoryId: string | null; sortOrder: number; active: boolean; parentId: string | null };
  parents?: Array<{ id: string; name: string }>;
}) {
  const { state, formAction, e, inv } = useForm(saveCategoryAction);
  return (
    <form action={formAction} className="space-y-4" noValidate>
      {defaults && <input type="hidden" name="id" value={defaults.id} />}
      {state?.message && <Notice tone="bad">{state.message}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" name="name" error={e.name}>
          <input id="name" name="name" defaultValue={defaults?.name} required maxLength={80} className="field" {...inv("name")} />
        </Field>
        <Field label="Slug (URL)" name="slug" error={e.slug} hint="Deixe vazio para gerar a partir do nome.">
          <input id="slug" name="slug" defaultValue={defaults?.slug} maxLength={80} className="field" {...inv("slug")} />
        </Field>
      </div>
      <Field label="Descrição" name="description" error={e.description}>
        <textarea id="description" name="description" rows={2} defaultValue={defaults?.description ?? ""} maxLength={500} className="field" />
      </Field>
      <Field label="Categoria-pai" name="parentId" error={e.parentId} hint="Deixe vazio para uma categoria principal; escolha um pai para criar uma subcategoria.">
        <select id="parentId" name="parentId" defaultValue={defaults?.parentId ?? ""} className="field">
          <option value="">Nenhuma (categoria principal)</option>
          {parents.filter((p) => p.id !== defaults?.id).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </Field>
      <input type="hidden" name="externalCategoryId" value={defaults?.externalCategoryId ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Ordem" name="sortOrder" error={e.sortOrder}>
          <input id="sortOrder" name="sortOrder" type="number" min={0} max={9999} defaultValue={defaults?.sortOrder ?? 0} className="field" />
        </Field>
        <Field label="Imagem (URL)" name="imageUrl" error={e.imageUrl}>
          <input id="imageUrl" name="imageUrl" type="url" defaultValue={defaults?.imageUrl ?? ""} className="field" {...inv("imageUrl")} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" name="active" defaultChecked={defaults?.active ?? true} className="size-4 accent-brand-500" /> Ativa no site
      </label>
      <div className="flex justify-end">
        <SubmitButton pendingText="Salvando...">{defaults ? "Salvar categoria" : "Criar categoria"}</SubmitButton>
      </div>
    </form>
  );
}
