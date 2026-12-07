"use client";

import { useActionState } from "react";
import { saveSettingsAction, type SimpleFormState } from "@/app/admin/(panel)/actions";
import { Field, Notice } from "@/components/ui/primitives";
import { SubmitButton } from "@/components/ui/submit-button";
import type { AllSettings } from "@/services/settings/settings";

function Toggle({ name, label, defaultChecked, hint }: { name: string; label: string; defaultChecked: boolean; hint?: string }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-line p-3">
      <input type="hidden" name={`${name}__present`} value="1" />
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-brand-500" />
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

function Num({ name, label, value, error, hint, step }: { name: string; label: string; value: number | null; error?: string; hint?: string; step?: string }) {
  return (
    <Field label={label} name={name} error={error} hint={hint}>
      <input id={name} name={name} type="number" step={step ?? "1"} defaultValue={value ?? ""} className="field" aria-invalid={error ? true : undefined} />
    </Field>
  );
}

export function SettingsForm({ s }: { s: AllSettings }) {
  const [state, action] = useActionState<SimpleFormState, FormData>(saveSettingsAction, undefined);
  const e = state?.errors ?? {};
  return (
    <form action={action} className="space-y-8" noValidate>
      {state?.message && <Notice tone={state.ok ? "good" : "bad"}>{state.message}</Notice>}

      <fieldset className="space-y-4">
        <legend className="mb-3 font-display text-lg font-bold">Inteligência artificial</legend>
        <Toggle name="ai.enabled" label="Ativar IA" defaultChecked={s["ai.enabled"]} hint="Lê as mensagens do WhatsApp e, quando você pede, escreve títulos, descrições e tags. Sem chave configurada, nada é chamado." />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Provedor" name="ai.provider">
            <select id="ai.provider" name="ai.provider" defaultValue={s["ai.provider"]} className="field">
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic (Claude)</option>
            </select>
          </Field>
          <Field label="Modelo" name="ai.model" error={e["ai.model"]} hint="Vazio = OPENAI_MODEL (OpenAI) ou AI_MODEL (Anthropic) do .env.">
            <input id="ai.model" name="ai.model" defaultValue={s["ai.model"]} className="field" />
          </Field>
          <Num name="ai.monthlyBudgetUsd" label="Limite mensal (US$)" value={s["ai.monthlyBudgetUsd"]} error={e["ai.monthlyBudgetUsd"]} step="0.01" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Num name="ai.inputCostPerMTokUsd" label="Custo por 1M tokens de entrada (US$)" value={s["ai.inputCostPerMTokUsd"]} error={e["ai.inputCostPerMTokUsd"]} step="0.0001" hint="Conforme a tabela de preços vigente do provedor. Sem isso, o custo fica “não estimado” e o limite mensal não é aplicado." />
          <Num name="ai.outputCostPerMTokUsd" label="Custo por 1M tokens de saída (US$)" value={s["ai.outputCostPerMTokUsd"]} error={e["ai.outputCostPerMTokUsd"]} step="0.0001" />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 font-display text-lg font-bold">Comunidade</legend>
        <Toggle name="community.enabled" label="Permitir comentários dos visitantes" defaultChecked={s["community.enabled"]} hint="Reações (gostei/não gostei) continuam ativas. Comentários já aprovados seguem visíveis." />
        <div className="max-w-md">
          <label htmlFor="community.moderation" className="mb-1.5 block text-sm font-semibold">Moderação</label>
          <select id="community.moderation" name="community.moderation" defaultValue={s["community.moderation"]} className="field">
            <option value="PRE">Revisar antes de publicar (recomendado)</option>
            <option value="POST">Publicar na hora e revisar depois</option>
          </select>
          <p className="mt-1 text-xs text-muted">Comentários com links sempre esperam revisão. Gerencie em Comentários.</p>
        </div>
        <div className="max-w-xl">
          <label htmlFor="community.whatsappGroupUrl" className="mb-1.5 block text-sm font-semibold">Link do grupo do WhatsApp</label>
          <input id="community.whatsappGroupUrl" name="community.whatsappGroupUrl" type="url" defaultValue={s["community.whatsappGroupUrl"]} placeholder="https://chat.whatsapp.com/..." className="field" />
          {e["community.whatsappGroupUrl"] && <p className="mt-1 text-xs font-semibold text-bad">{e["community.whatsappGroupUrl"]}</p>}
          <p className="mt-1 text-xs text-muted">Aparece no botão &quot;Entrar no grupo&quot; das ofertas e na bolinha do WhatsApp. Deixe vazio para esconder os dois.</p>
        </div>
        <Toggle name="community.whatsappBubble" label="Mostrar a bolinha do WhatsApp no canto da tela" defaultChecked={s["community.whatsappBubble"]} hint="Botão redondo fixo no canto inferior direito de todas as páginas do site." />
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-3 font-display text-lg font-bold">Contas, carrinho e lista de desejos</legend>
        <Toggle name="accounts.signupEnabled" label="Permitir que visitantes criem conta" defaultChecked={s["accounts.signupEnabled"]} hint="Sem conta, o carrinho e a lista de desejos ficam salvos só neste navegador. Contas já criadas continuam entrando normalmente." />
        <div className="max-w-xs">
          <Num name="lists.minDropPct" label="Queda mínima para avisar (%)" value={s["lists.minDropPct"]} error={e["lists.minDropPct"]} />
          <p className="mt-1 text-xs text-muted">O aviso sai quando você edita a oferta e baixa o preço.</p>
        </div>
      </fieldset>

      <div className="flex justify-end border-t border-line pt-5">
        <SubmitButton pendingText="Salvando...">Salvar configurações</SubmitButton>
      </div>
    </form>
  );
}
