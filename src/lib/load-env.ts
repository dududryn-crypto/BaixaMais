/**
 * Carrega .env.local e .env do projeto em processos que NÃO são iniciados pelo Next
 * (worker, monitor e seed). Importe como PRIMEIRO import do arquivo de entrada.
 * Ordem igual à do Next: .env.local tem prioridade; nada sobrescreve variáveis já definidas.
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";

for (const name of [".env.local", ".env"]) {
  const file = resolve(process.cwd(), name);
  if (existsSync(file)) process.loadEnvFile(file);
}
