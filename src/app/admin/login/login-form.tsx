"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "./actions";
import { SubmitButton } from "@/components/ui/submit-button";

export function LoginForm() {
  const [state, action] = useActionState<LoginState, FormData>(loginAction, undefined);
  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-semibold text-brand-100">
          E-mail
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required maxLength={200} className="field border-white/15 bg-white/5 text-white" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-semibold text-brand-100">
          Senha
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={200} className="field border-white/15 bg-white/5 text-white" />
      </div>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {state.error}
        </p>
      )}
      <SubmitButton className="w-full" size="lg" pendingText="Entrando...">
        Entrar
      </SubmitButton>
    </form>
  );
}
