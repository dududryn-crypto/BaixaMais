/**
 * Executado uma vez quando o servidor Next inicia (dev e produção).
 * - Valida o .env e, se algo obrigatório faltar, encerra com instruções claras.
 * - Verifica PostgreSQL (obrigatório) e Redis (opcional para o site) e apenas AVISA:
 *   o servidor sobe mesmo assim, e as páginas mostram uma mensagem clara se o banco faltar.
 * Não executa nada durante o `next build`.
 */
export async function register() {
  // Padrão recomendado pelo Next: a condição literal permite remover este import do bundle Edge
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNode } = await import("./instrumentation-node");
    await registerNode();
  }
}

/**
 * Todo erro de servidor (página, ação ou API) é gravado em logs/erros-servidor.log,
 * com a rota e a mensagem — sem cookies nem cabeçalhos. Facilita o suporte.
 */
export async function onRequestError(err: unknown, request: { path: string; method: string }, context: { routePath?: string; routeType?: string }) {
  // Precisa ser um bloco `if` (e não `return` antecipado): só assim o webpack tira o import do bundle Edge
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { logRequestError } = await import("./instrumentation-node");
    await logRequestError(err, request, context);
  }
}
