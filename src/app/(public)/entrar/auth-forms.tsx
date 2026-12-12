"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/ui/submit-button";
import { signupAction, userLoginAction, type AuthState } from "../conta/actions";

const label = "mb-1.5 block text-sm font-semibold text-ink";

export function UserLoginForm({ next }: { next: string }) {
  const [state, action] = useActionState<AuthState, FormData>(userLoginAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="email" className={label}>E-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={200} defaultValue={state?.fields?.email} className="field h-11" />
      </div>
      <div>
        <label htmlFor="password" className={label}>Senha</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={200} className="field h-11" />
      </div>
      {state?.error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <SubmitButton className="h-11 w-full rounded-full" size="lg" pendingText="Entrando...">Entrar</SubmitButton>
    </form>
  );
}

export function SignupForm({ next }: { next: string }) {
  const [state, action] = useActionState<AuthState, FormData>(signupAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="name" className={label}>Nome</label>
        <input id="name" name="name" autoComplete="given-name" required maxLength={80} defaultValue={state?.fields?.name} className="field h-11" />
      </div>
      <div>
        <label htmlFor="email" className={label}>E-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={200} defaultValue={state?.fields?.email} className="field h-11" />
      </div>
      <div>
        <label htmlFor="password" className={label}>Senha</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={200} className="field h-11" aria-describedby="pw-hint" />
        <p id="pw-hint" className="mt-1 text-xs text-muted">Mínimo de 8 caracteres, com letras e números.</p>
      </div>
      <label className="flex items-start gap-2.5 text-sm text-ink-soft">
        <input type="checkbox" name="terms" className="mt-0.5 size-4 accent-brand-500" required />
        <span>
          Li e aceito os <Link href="/termos" className="font-semibold text-brand-700 hover:underline">termos de uso</Link> e a <Link href="/privacidade" className="font-semibold text-brand-700 hover:underline">política de privacidade</Link>.
        </span>
      </label>
      {state?.error && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <SubmitButton className="h-11 w-full rounded-full" size="lg" pendingText="Criando conta...">Criar conta</SubmitButton>
    </form>
  );
}
