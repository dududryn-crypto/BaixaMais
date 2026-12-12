import { LogoMark } from "@/components/ui/logo";

/** Tela exibida quando o PostgreSQL não está acessível — em vez de um erro genérico. */
export function DatabaseUnavailable({ reason, hint }: { reason: string; hint: string }) {
  const dev = process.env.NODE_ENV !== "production";
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-5 px-6">
      <LogoMark size={40} />
      <h1 className="text-3xl font-extrabold">Site temporariamente indisponível</h1>
      {dev ? (
        <div className="space-y-3 text-ink-soft">
          <p>
            O banco de dados (PostgreSQL) não respondeu: <strong>{reason}</strong>
          </p>
          <p>{hint}</p>
          <p className="text-sm text-muted">Esta explicação só aparece em desenvolvimento.</p>
        </div>
      ) : (
        <p className="text-ink-soft">Estamos com uma instabilidade. Tente novamente em alguns minutos.</p>
      )}
    </main>
  );
}
