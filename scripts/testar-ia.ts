/**
 * Testa a conexão com a OpenAI (chave, modelo e Structured Outputs) com uma chamada mínima.
 * Custo: poucas dezenas de tokens. Uso: npm run ia:testar
 */
import "../src/lib/load-env";
import { OpenAIProvider } from "../src/services/ai/ai-provider";

async function main() {
  const model = process.env.OPENAI_MODEL;
  if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY não definida no .env.");
  if (!model) throw new Error("OPENAI_MODEL não definido no .env.");
  const p = new OpenAIProvider();
  const t0 = Date.now();
  const r = await p.complete({
    model,
    system: "Responda apenas no formato pedido.",
    messages: [{ role: "user", content: 'Classifique o produto "Headset gamer USB" em uma palavra.' }],
    maxTokens: 1000,
    jsonSchema: {
      name: "teste",
      schema: { type: "object", additionalProperties: false, required: ["categoria"], properties: { categoria: { type: "string" } } },
    },
  });
  console.log(`OK em ${Date.now() - t0} ms | modelo: ${r.model} | tokens: ${r.usage.inputTokens} entrada, ${r.usage.outputTokens} saída`);
  console.log(`Resposta: ${r.text}`);
}

main().catch((e) => {
  console.error(`Falhou: ${(e as Error).message}`);
  process.exitCode = 1;
});
