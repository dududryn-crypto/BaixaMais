"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-start justify-center gap-4 px-6">
      <h1 className="text-3xl font-extrabold">Não foi possível carregar esta página</h1>
      <p className="text-ink-soft">Ocorreu um erro no servidor. Tente novamente em instantes.</p>
      <button onClick={reset} className="rounded-lg bg-brand-500 px-4 py-2 font-semibold text-white hover:bg-brand-500">
        Tentar de novo
      </button>
    </main>
  );
}
